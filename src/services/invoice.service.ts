import mongoose from "mongoose";
import { createHash, randomInt, randomUUID } from "crypto";
import CustomerPaymentModel from "../models/customer-payment.model.js";

import BusinessModel from "../models/business.model.js";
import { env } from "../config/keys.js";
import InvoiceModel from "../models/invoice.model.js";
import ProductModel from "../models/product.model.js";
import PriceProfileModel from "../models/price-profile.model.js";

import LocationModel from "../models/location.model.js";
import StockLevelModel from "../models/stockLevel.model.js";
import StockMovementModel from "../models/stockMovement.model.js";

const CHECKOUT_TOKEN_EXPIRY_DAYS = 7;
const CHECKOUT_TOKEN_LENGTH = 7;
const CHECKOUT_TOKEN_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const MAX_TOKEN_GENERATION_ATTEMPTS = 5;

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

interface InvoiceShareItem {
  productName: string;
  quantity: number;
}

interface InvoiceItemInput {
  productId: string;
  quantity: number;
}

interface InvoiceItemSnapshot {
  productId: mongoose.Types.ObjectId;
  productName: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}

export interface CreateInvoiceInput {
  locationId: string;
  priceProfileId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  items: InvoiceItemInput[];
}

export interface InvoiceListOptions {
  page?: number;
  limit?: number;
  search?: string;
  filter?: "all" | "waiting" | "part_paid" | "paid" | "owing";
  status?: "draft" | "open";
}

type InvoiceShareAction = "resent" | "reminder_sent";

export class InvoiceError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "InvoiceError";
  }
}

/**
 * Combines duplicate products into one invoice item.
 */
const mergeInvoiceItems = (items: InvoiceItemInput[]) => {
  if (!Array.isArray(items)) {
    throw new InvoiceError(400, "Invoice products must be provided.");
  }

  const merged = new Map<string, number>();

  for (const item of items) {
    if (!item || !mongoose.Types.ObjectId.isValid(item.productId)) {
      throw new InvoiceError(400, "Invalid product ID.");
    }

    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      throw new InvoiceError(
        400,
        "Product quantities must be positive whole numbers.",
      );
    }

    const currentQuantity = merged.get(item.productId) ?? 0;
    const newQuantity = currentQuantity + item.quantity;

    if (!Number.isSafeInteger(newQuantity)) {
      throw new InvoiceError(400, "Product quantity is too large.");
    }

    merged.set(item.productId, newQuantity);
  }

  if (merged.size === 0) {
    throw new InvoiceError(
      400,
      "An invoice must contain at least one product.",
    );
  }

  return Array.from(merged, ([productId, quantity]) => ({
    productId,
    quantity,
  }));
};

/**
 * Validates the location, pricing profile and customer information.
 *
 * Customer ownership verification will be connected when we complete
 * the existing Customer module.
 */
const validateInvoiceDetails = async (
  businessId: mongoose.Types.ObjectId,
  data: CreateInvoiceInput,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(data.locationId) ||
    !mongoose.Types.ObjectId.isValid(data.priceProfileId) ||
    !mongoose.Types.ObjectId.isValid(data.customerId)
  ) {
    throw new InvoiceError(
      400,
      "Invalid customer, location or pricing profile.",
    );
  }

  const locationId = new mongoose.Types.ObjectId(data.locationId);
  const priceProfileId = new mongoose.Types.ObjectId(data.priceProfileId);

  const [location, priceProfile] = await Promise.all([
    LocationModel.findOne({
      _id: locationId,
      businessId,
      isActive: true,
    }),

    PriceProfileModel.findOne({
      _id: priceProfileId,
      businessId,
    }),
  ]);

  if (!location) {
    throw new InvoiceError(
      404,
      "The selected location was not found or is inactive.",
    );
  }

  if (!priceProfile) {
    throw new InvoiceError(404, "The selected pricing profile was not found.");
  }

  return {
    location,
    locationId,
    priceProfileId,
    priceProfile,
  };
};

/**
 * Gets the correct selling price for a product.
 *
 * Saved product prices are checked first.
 * Onboarding retail prices are used only as a fallback.
 */
const getProductUnitPrice = (
  product: any,
  priceProfileId: mongoose.Types.ObjectId,
  profileCode: string,
  quantity: number,
): number => {
  const matchingPrices = (product.prices ?? [])
    .filter(
      (price: any) =>
        price.priceProfileId?.toString() === priceProfileId.toString() &&
        price.minQuantity <= quantity &&
        (price.maxQuantity == null || price.maxQuantity >= quantity),
    )
    .sort((a: any, b: any) => b.minQuantity - a.minQuantity);

  if (matchingPrices.length > 0) {
    const priceKobo = matchingPrices[0].priceKobo;

    if (!Number.isSafeInteger(priceKobo) || priceKobo <= 0) {
      throw new InvoiceError(400, `Invalid selling price for ${product.name}.`);
    }

    return priceKobo;
  }

  if (product.source === "onboarding" && profileCode === "retail") {
    const retailTiers = (product.priceTiers ?? [])
      .filter(
        (tier: any) =>
          tier.tierName === "retail" && tier.minimumQuantity <= quantity,
      )
      .sort((a: any, b: any) => b.minimumQuantity - a.minimumQuantity);

    if (retailTiers.length > 0) {
      const priceKobo = retailTiers[0].unitPrice;

      if (!Number.isSafeInteger(priceKobo) || priceKobo <= 0) {
        throw new InvoiceError(
          400,
          `Invalid selling price for ${product.name}.`,
        );
      }

      return priceKobo;
    }
  }

  throw new InvoiceError(
    400,
    `No suitable price has been configured for ${product.name} under the selected pricing profile.`,
  );
};

/**
 * Calculates invoice item snapshots and the total.
 *
 * This function does not deduct stock or save an invoice.
 */
const buildInvoiceItems = async (
  items: InvoiceItemInput[],
  priceProfileId: mongoose.Types.ObjectId,
  profileCode: string,
  businessId: mongoose.Types.ObjectId,
  session: mongoose.ClientSession,
) => {
  const mergedItems = mergeInvoiceItems(items);

  const invoiceItemSnapshots: InvoiceItemSnapshot[] = [];
  let amountKobo = 0;

  for (const item of mergedItems) {
    const productId = new mongoose.Types.ObjectId(item.productId);

    const product = await ProductModel.findOne({
      _id: productId,
      businessId,
      isActive: true,
    }).session(session);

    if (!product) {
      throw new InvoiceError(
        404,
        "One or more products were not found or are inactive.",
      );
    }

    const unitPriceKobo = getProductUnitPrice(
      product,
      priceProfileId,
      profileCode,
      item.quantity,
    );

    const lineTotalKobo = unitPriceKobo * item.quantity;

    if (!Number.isSafeInteger(lineTotalKobo)) {
      throw new InvoiceError(
        400,
        `The total for ${product.name} is too large.`,
      );
    }

    amountKobo += lineTotalKobo;

    if (!Number.isSafeInteger(amountKobo)) {
      throw new InvoiceError(400, "The invoice total is too large.");
    }

    invoiceItemSnapshots.push({
      productId,
      productName: product.name,
      quantity: item.quantity,
      unitPriceKobo,
      lineTotalKobo,
    });
  }

  return {
    invoiceItemSnapshots,
    amountKobo,
  };
};

/**
 * Deducts stock and records stock movements.
 *
 * Only call this when an invoice is confirmed for the first time.
 * Both operations run inside the invoice transaction.
 */
const deductInvoiceStock = async (
  businessId: mongoose.Types.ObjectId,
  traderUserId: mongoose.Types.ObjectId,
  locationId: mongoose.Types.ObjectId,
  items: InvoiceItemSnapshot[],
  session: mongoose.ClientSession,
) => {
  const stockMovements = [];

  for (const item of items) {
    const updatedStock = await StockLevelModel.findOneAndUpdate(
      {
        businessId,
        productId: item.productId,
        locationId,
        quantity: { $gte: item.quantity },
      },
      {
        $inc: {
          quantity: -item.quantity,
        },
      },
      {
        new: true,
        session,
      },
    );

    if (!updatedStock) {
      throw new InvoiceError(
        409,
        `Insufficient stock for ${item.productName} at the selected location.`,
      );
    }

    stockMovements.push({
      businessId,
      productId: item.productId,
      locationId,
      type: "sale" as const,
      quantityChange: -item.quantity,
      balanceAfter: updatedStock.quantity,
      createdBy: traderUserId,
    });
  }

  if (stockMovements.length > 0) {
    await StockMovementModel.insertMany(stockMovements, { session });
  }
};

/**
 * Generates a unique, secure 7-character checkout token.
 *
 * The raw token is returned for the payment link.
 * Only its SHA-256 hash is stored in MongoDB.
 *
 * Checks for an existing hash before returning the token.
 * The database unique index remains the final duplicate protection.
 */
const generateCheckoutToken = async () => {
  for (let attempt = 0; attempt < MAX_TOKEN_GENERATION_ATTEMPTS; attempt++) {
    const checkoutToken = Array.from(
      { length: CHECKOUT_TOKEN_LENGTH },
      () =>
        CHECKOUT_TOKEN_ALPHABET[randomInt(0, CHECKOUT_TOKEN_ALPHABET.length)],
    ).join("");

    const checkoutTokenHash = createHash("sha256")
      .update(checkoutToken)
      .digest("hex");

    const existingInvoice = await InvoiceModel.exists({
      checkoutTokenHash,
    });

    if (existingInvoice) {
      continue;
    }

    const checkoutTokenExpiresAt = new Date(
      Date.now() + CHECKOUT_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );

    return {
      checkoutToken,
      checkoutTokenHash,
      checkoutTokenExpiresAt,
    };
  }

  throw new InvoiceError(
    503,
    "Unable to generate a unique payment link. Please try again.",
  );
};

/**
 * Generates the WhatsApp invoice message.
 *
 * The amount passed here is the amount currently outstanding.
 * The message follows the invoice-sharing format in Figma.
 */
const generateInvoiceShareMessage = ({
  customerName,
  businessName,
  items,
  outstandingKobo,
  paymentLink,
  isReminder = false,
}: {
  customerName: string;
  businessName: string;
  items: InvoiceShareItem[];
  outstandingKobo: number;
  paymentLink: string;
  isReminder?: boolean;
}) => {
  const productList = items
    .map((item) => `${item.productName} x${item.quantity}`)
    .join(", ");

  const formattedAmount = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(outstandingKobo / 100);

  if (isReminder) {
    return `Hello ${customerName}, this is a reminder from ${businessName} about your outstanding invoice for ${productList}. Outstanding balance: ${formattedAmount}. Please complete your payment here: ${paymentLink}`;
  }

  return `Hello ${customerName}, thank you for your business at ${businessName}. Your invoice for ${productList} is ready. Total due: ${formattedAmount}. View details and pay instantly here: ${paymentLink}`;
};

/**
 * Adds an activity to an invoice.
 */
const addInvoiceActivity = (
  invoice: any,
  activity: {
    type:
      | "created"
      | "draft_saved"
      | "draft_updated"
      | "sent"
      | "resent"
      | "credit_booked"
      | "payment_received"
      | "payment_partially_received"
      | "payment_completed"
      | "reminder_sent";
    description: string;
    performedBy?: mongoose.Types.ObjectId;
    amountKobo?: number;
  },
) => {
  invoice.activities.push({
    ...activity,
    createdAt: new Date(),
  });
};

/**
 * Removes the private checkout-token hash from invoice responses.
 */
const formatInvoiceResponse = (invoice: any) => {
  const invoiceData = invoice.toObject ? invoice.toObject() : { ...invoice };

  delete invoiceData.checkoutTokenHash;

  return invoiceData;
};

/**
 * REVIEW INVOICE
 *
 * Used by the Figma Review Invoice screen.
 *
 * It calculates product prices, invoice totals and available stock.
 * It does not save an invoice, deduct stock or generate a payment link.
 */
export const reviewInvoiceService = async (
  businessId: string,
  data: CreateInvoiceInput,
) => {
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    throw new InvoiceError(400, "Invalid business information.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);

  const business = await BusinessModel.findById(bid).select("name");

  if (!business) {
    throw new InvoiceError(404, "Business not found.");
  }

  const { location, locationId, priceProfileId, priceProfile } =
    await validateInvoiceDetails(bid, data);

  const session = await mongoose.startSession();

  try {
    const review = await session.withTransaction(async () => {
      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        data.items,
        priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      const itemsWithStock = [];

      for (const item of invoiceItemSnapshots) {
        const stock = await StockLevelModel.findOne({
          businessId: bid,
          productId: item.productId,
          locationId,
        }).session(session);

        const availableQuantity = stock?.quantity ?? 0;

        itemsWithStock.push({
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPriceKobo: item.unitPriceKobo,
          lineTotalKobo: item.lineTotalKobo,
          availableQuantity,
          hasSufficientStock: availableQuantity >= item.quantity,
        });
      }

      return {
        items: itemsWithStock,
        amountKobo,
        amountPaidKobo: 0,
        outstandingKobo: amountKobo,
        currency: "NGN" as const,
        paymentStatus: "unpaid" as const,
        hasInsufficientStock: itemsWithStock.some(
          (item) => !item.hasSufficientStock,
        ),
      };
    });

    if (!review) {
      throw new Error("Invoice review did not return a result.");
    }

    return {
      success: true,
      message: "Invoice review calculated successfully.",
      review: {
        business: {
          name: business.name,
        },
        customer: {
          customerId: data.customerId,
          name: data.customerName.trim(),
          phone: data.customerPhone.trim(),
        },
        location: {
          locationId: location._id,
          name: (location as any).name,
        },
        priceProfile: {
          priceProfileId: priceProfile._id,
          name: (priceProfile as any).name,
          code: priceProfile.code,
        },
        items: review.items,
        amountKobo: review.amountKobo,
        amountPaidKobo: review.amountPaidKobo,
        outstandingKobo: review.outstandingKobo,
        currency: review.currency,
        paymentStatus: review.paymentStatus,
        hasInsufficientStock: review.hasInsufficientStock,
      },
    };
  } finally {
    await session.endSession();
  }
};

/**
 * SAVE DRAFT
 *
 * Saves the invoice without deducting stock or generating a checkout link.
 */
export const createInvoiceDraftService = async (
  businessId: string,
  traderUserId: string,
  data: CreateInvoiceInput,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(traderUserId)
  ) {
    throw new InvoiceError(400, "Invalid business or trader information.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const traderId = new mongoose.Types.ObjectId(traderUserId);

  const business = await BusinessModel.findById(bid).select("name");

  if (!business) {
    throw new InvoiceError(404, "Business not found.");
  }

  const { locationId, priceProfileId, priceProfile } =
    await validateInvoiceDetails(bid, data);

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        data.items,
        priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      const newInvoice = new InvoiceModel({
        businessId: bid,
        traderUserId: traderId,
        locationId,
        priceProfileId,
        customerId: new mongoose.Types.ObjectId(data.customerId),
        customerName: data.customerName.trim(),
        customerPhone: data.customerPhone.trim(),
        items: invoiceItemSnapshots,
        amountKobo,
        amountPaidKobo: 0,
        outstandingKobo: amountKobo,
        currency: "NGN",
        invoiceReference: `INV-${randomUUID()}`,
        status: "draft",
        saleType: "standard",
        paymentStatus: "unpaid",
        activities: [],
      });

      addInvoiceActivity(newInvoice, {
        type: "draft_saved",
        description: "Invoice draft saved.",
        performedBy: traderId,
      });

      await newInvoice.save({ session });

      return newInvoice;
    });

    if (!invoice) {
      throw new Error("Invoice draft creation did not return a result.");
    }

    return {
      success: true,
      message: "Invoice draft saved successfully.",
      invoice: formatInvoiceResponse(invoice),
    };
  } finally {
    await session.endSession();
  }
};

/**
 * EDIT DRAFT
 *
 * Only invoices with draft status can be edited.
 * Editing a draft does not deduct stock.
 */
export const updateInvoiceDraftService = async (
  businessId: string,
  invoiceId: string,
  data: CreateInvoiceInput,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(invoiceId)
  ) {
    throw new InvoiceError(400, "Invalid business or invoice ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const iid = new mongoose.Types.ObjectId(invoiceId);

  const { locationId, priceProfileId, priceProfile } =
    await validateInvoiceDetails(bid, data);

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const existingInvoice = await InvoiceModel.findOne({
        _id: iid,
        businessId: bid,
      }).session(session);

      if (!existingInvoice) {
        throw new InvoiceError(404, "Invoice not found.");
      }

      if (existingInvoice.status !== "draft") {
        throw new InvoiceError(409, "Only draft invoices can be edited.");
      }

      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        data.items,
        priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      existingInvoice.locationId = locationId;
      existingInvoice.priceProfileId = priceProfileId;
      existingInvoice.customerId = new mongoose.Types.ObjectId(data.customerId);
      existingInvoice.customerName = data.customerName.trim();
      existingInvoice.customerPhone = data.customerPhone.trim();
      existingInvoice.items = invoiceItemSnapshots;
      existingInvoice.amountKobo = amountKobo;
      existingInvoice.amountPaidKobo = 0;
      existingInvoice.outstandingKobo = amountKobo;
      existingInvoice.saleType = "standard";
      existingInvoice.paymentStatus = "unpaid";

      addInvoiceActivity(existingInvoice, {
        type: "draft_updated",
        description: "Invoice draft updated.",
      });

      await existingInvoice.save({ session });

      return existingInvoice;
    });

    if (!invoice) {
      throw new Error("Invoice update did not return a result.");
    }

    return {
      success: true,
      message: "Invoice draft updated successfully.",
      invoice: formatInvoiceResponse(invoice),
    };
  } finally {
    await session.endSession();
  }
};

/**
 * SEND AN EXISTING DRAFT
 *
 * Recalculates prices, deducts stock once, generates the checkout token
 * and changes the invoice status to open.
 */
export const sendInvoiceService = async (
  businessId: string,
  traderUserId: string,
  invoiceId: string,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(traderUserId) ||
    !mongoose.Types.ObjectId.isValid(invoiceId)
  ) {
    throw new InvoiceError(400, "Invalid business, trader or invoice ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const traderId = new mongoose.Types.ObjectId(traderUserId);
  const iid = new mongoose.Types.ObjectId(invoiceId);

  const business = await BusinessModel.findById(bid).select("name");

  if (!business) {
    throw new InvoiceError(404, "Business not found.");
  }

  const { checkoutToken, checkoutTokenHash, checkoutTokenExpiresAt } =
    await generateCheckoutToken();

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const existingInvoice = await InvoiceModel.findOne({
        _id: iid,
        businessId: bid,
      }).session(session);

      if (!existingInvoice) {
        throw new InvoiceError(404, "Invoice not found.");
      }

      if (existingInvoice.status !== "draft") {
        throw new InvoiceError(409, "Only draft invoices can be sent.");
      }

      const priceProfile = await PriceProfileModel.findOne({
        _id: existingInvoice.priceProfileId,
        businessId: bid,
      }).session(session);

      if (!priceProfile) {
        throw new InvoiceError(
          404,
          "The invoice pricing profile could not be found.",
        );
      }

      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        existingInvoice.items.map((item: any) => ({
          productId: item.productId.toString(),
          quantity: item.quantity,
        })),
        existingInvoice.priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      await deductInvoiceStock(
        bid,
        traderId,
        existingInvoice.locationId,
        invoiceItemSnapshots,
        session,
      );

      existingInvoice.items = invoiceItemSnapshots;
      existingInvoice.amountKobo = amountKobo;
      existingInvoice.amountPaidKobo = 0;
      existingInvoice.outstandingKobo = amountKobo;
      existingInvoice.saleType = "standard";
      existingInvoice.paymentStatus = "unpaid";
      existingInvoice.status = "open";
      existingInvoice.checkoutTokenHash = checkoutTokenHash;
      existingInvoice.checkoutTokenExpiresAt = checkoutTokenExpiresAt;
      existingInvoice.sentAt = new Date();

      addInvoiceActivity(existingInvoice, {
        type: "sent",
        description: "Invoice sent to customer.",
        performedBy: traderId,
      });

      await existingInvoice.save({ session });

      return existingInvoice;
    });

    if (!invoice) {
      throw new Error("Invoice sending did not return a result.");
    }

    const paymentLink = `${env.CLIENT_URL.replace(/\/+$/, "")}/pay/${checkoutToken}`;

    const shareMessage = generateInvoiceShareMessage({
      customerName: invoice.customerName,
      businessName: business.name,
      items: invoice.items as unknown as InvoiceShareItem[],
      outstandingKobo: invoice.outstandingKobo,
      paymentLink,
    });

    return {
      success: true,
      message: "Invoice created and ready to send.",
      invoice: formatInvoiceResponse(invoice),
      checkoutToken,
      checkoutTokenExpiresAt,
      paymentLink,
      shareMessage,
    };
  } finally {
    await session.endSession();
  }
};

/**
 * BOOK ME DOWN
 *
 * Confirms a draft invoice as a credit sale.
 *
 * The customer receives the goods now and pays later.
 *
 * This operation:
 * - Only accepts a draft invoice.
 * - Checks that the invoice belongs to the current business.
 * - Recalculates prices using the saved pricing profile.
 * - Deducts stock inside a MongoDB transaction.
 * - Sets saleType to credit.
 * - Keeps the payment status unpaid.
 * - Keeps the full invoice amount outstanding.
 * - Records a credit_booked activity.
 * - Does not create a customer payment record.
 * - Does not generate a checkout token.
 *
 * A later reminder or resend can generate a payment link
 * for the customer's outstanding balance.
 */
export const bookDownInvoiceService = async (
  businessId: string,
  traderUserId: string,
  invoiceId: string,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(traderUserId) ||
    !mongoose.Types.ObjectId.isValid(invoiceId)
  ) {
    throw new InvoiceError(400, "Invalid business, trader or invoice ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const traderId = new mongoose.Types.ObjectId(traderUserId);
  const iid = new mongoose.Types.ObjectId(invoiceId);

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const existingInvoice = await InvoiceModel.findOne({
        _id: iid,
        businessId: bid,
        traderUserId: traderId,
      }).session(session);

      if (!existingInvoice) {
        throw new InvoiceError(404, "Invoice not found.");
      }

      if (existingInvoice.status !== "draft") {
        throw new InvoiceError(409, "Only draft invoices can be booked down.");
      }

      if (existingInvoice.saleType === "credit") {
        throw new InvoiceError(
          409,
          "This invoice has already been booked down.",
        );
      }

      const priceProfile = await PriceProfileModel.findOne({
        _id: existingInvoice.priceProfileId,
        businessId: bid,
      }).session(session);

      if (!priceProfile) {
        throw new InvoiceError(
          404,
          "The invoice pricing profile could not be found.",
        );
      }

      // Recalculate the invoice using the latest valid product prices.
      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        existingInvoice.items.map((item: any) => ({
          productId: item.productId.toString(),
          quantity: item.quantity,
        })),
        existingInvoice.priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      // Deduct stock only when the credit sale is confirmed.
      // The transaction prevents partial stock deductions.
      await deductInvoiceStock(
        bid,
        traderId,
        existingInvoice.locationId,
        invoiceItemSnapshots,
        session,
      );

      existingInvoice.items = invoiceItemSnapshots;
      existingInvoice.amountKobo = amountKobo;
      existingInvoice.amountPaidKobo = 0;
      existingInvoice.outstandingKobo = amountKobo;
      existingInvoice.saleType = "credit";
      existingInvoice.paymentStatus = "unpaid";
      existingInvoice.status = "open";
      existingInvoice.sentAt = new Date();

      addInvoiceActivity(existingInvoice, {
        type: "credit_booked",
        description: "Invoice booked as a credit sale. Payment is outstanding.",
        performedBy: traderId,
        amountKobo,
      });

      await existingInvoice.save({ session });

      return existingInvoice;
    });

    if (!invoice) {
      throw new Error("Credit sale booking did not return a result.");
    }

    return {
      success: true,
      message: "Credit sale booked successfully. Payment is outstanding.",
      invoice: formatInvoiceResponse(invoice),
    };
  } finally {
    await session.endSession();
  }
};

/**
 * CREATE AND SEND
 *
 * Supports the direct Create and Send action from the Figma.
 */
export const createInvoiceService = async (
  businessId: string,
  traderUserId: string,
  data: CreateInvoiceInput,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(traderUserId)
  ) {
    throw new InvoiceError(400, "Invalid business or trader information.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const traderId = new mongoose.Types.ObjectId(traderUserId);

  const business = await BusinessModel.findById(bid).select("name");

  if (!business) {
    throw new InvoiceError(404, "Business not found.");
  }

  const { locationId, priceProfileId, priceProfile } =
    await validateInvoiceDetails(bid, data);

  const { checkoutToken, checkoutTokenHash, checkoutTokenExpiresAt } =
    await generateCheckoutToken();

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const { invoiceItemSnapshots, amountKobo } = await buildInvoiceItems(
        data.items,
        priceProfileId,
        priceProfile.code,
        bid,
        session,
      );

      await deductInvoiceStock(
        bid,
        traderId,
        locationId,
        invoiceItemSnapshots,
        session,
      );

      const newInvoice = new InvoiceModel({
        businessId: bid,
        traderUserId: traderId,
        locationId,
        priceProfileId,
        customerId: new mongoose.Types.ObjectId(data.customerId),
        customerName: data.customerName.trim(),
        customerPhone: data.customerPhone.trim(),
        items: invoiceItemSnapshots,
        amountKobo,
        amountPaidKobo: 0,
        outstandingKobo: amountKobo,
        currency: "NGN",
        invoiceReference: `INV-${randomUUID()}`,
        checkoutTokenHash,
        checkoutTokenExpiresAt,
        status: "open",
        saleType: "standard",
        paymentStatus: "unpaid",
        sentAt: new Date(),
        activities: [],
      });

      addInvoiceActivity(newInvoice, {
        type: "created",
        description: "Invoice created.",
        performedBy: traderId,
      });

      addInvoiceActivity(newInvoice, {
        type: "sent",
        description: "Invoice sent to customer.",
        performedBy: traderId,
      });

      await newInvoice.save({ session });

      return newInvoice;
    });

    if (!invoice) {
      throw new Error("Invoice creation did not return a result.");
    }

    const paymentLink = `${env.CLIENT_URL.replace(/\/+$/, "")}/pay/${checkoutToken}`;

    const shareMessage = generateInvoiceShareMessage({
      customerName: invoice.customerName,
      businessName: business.name,
      items: invoice.items as unknown as InvoiceShareItem[],
      outstandingKobo: invoice.outstandingKobo,
      paymentLink,
    });

    return {
      success: true,
      message: "Invoice created successfully.",
      invoice: formatInvoiceResponse(invoice),
      checkoutToken,
      checkoutTokenExpiresAt,
      paymentLink,
      shareMessage,
    };
  } finally {
    await session.endSession();
  }
};

/**
 * RESEND INVOICE / REMIND CUSTOMER
 *
 * Both actions reuse the existing invoice.
 *
 * A new checkout token is generated because the original token cannot
 * be recovered from its stored hash. The previous token is invalidated.
 *
 * This function NEVER:
 * - Creates another invoice.
 * - Deducts stock.
 * - Creates another sale.
 *
 * A reminder uses the current outstanding balance.
 */
const shareExistingInvoiceService = async (
  businessId: string,
  traderUserId: string,
  invoiceId: string,
  action: InvoiceShareAction,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(traderUserId) ||
    !mongoose.Types.ObjectId.isValid(invoiceId)
  ) {
    throw new InvoiceError(400, "Invalid business, trader or invoice ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);
  const traderId = new mongoose.Types.ObjectId(traderUserId);
  const iid = new mongoose.Types.ObjectId(invoiceId);

  const business = await BusinessModel.findById(bid).select("name");

  if (!business) {
    throw new InvoiceError(404, "Business not found.");
  }

  const { checkoutToken, checkoutTokenHash, checkoutTokenExpiresAt } =
    await generateCheckoutToken();

  const session = await mongoose.startSession();

  try {
    const invoice = await session.withTransaction(async () => {
      const existingInvoice = await InvoiceModel.findOne({
        _id: iid,
        businessId: bid,
      }).session(session);

      if (!existingInvoice) {
        throw new InvoiceError(404, "Invoice not found.");
      }

      if (existingInvoice.status !== "open") {
        throw new InvoiceError(
          409,
          "Only sent invoices can be shared with customers.",
        );
      }

      if (
        existingInvoice.paymentStatus === "paid" ||
        existingInvoice.outstandingKobo <= 0
      ) {
        throw new InvoiceError(
          409,
          "This invoice has already been fully paid.",
        );
      }

      // Rotate the token for this same invoice.
      // The old token hash is replaced, invalidating the old link.
      existingInvoice.checkoutTokenHash = checkoutTokenHash;
      existingInvoice.checkoutTokenExpiresAt = checkoutTokenExpiresAt;

      addInvoiceActivity(existingInvoice, {
        type: action,
        description:
          action === "resent"
            ? "Invoice resent to customer."
            : "Outstanding payment reminder prepared for customer.",
        performedBy: traderId,
        amountKobo: existingInvoice.outstandingKobo,
      });

      await existingInvoice.save({ session });

      return existingInvoice;
    });

    if (!invoice) {
      throw new Error("Invoice sharing did not return a result.");
    }

    const paymentLink = `${env.CLIENT_URL.replace(/\/+$/, "")}/pay/${checkoutToken}`;

    const shareMessage = generateInvoiceShareMessage({
      customerName: invoice.customerName,
      businessName: business.name,
      items: invoice.items as unknown as InvoiceShareItem[],
      outstandingKobo: invoice.outstandingKobo,
      paymentLink,
      isReminder: action === "reminder_sent",
    });

    return {
      success: true,
      message:
        action === "resent"
          ? "Invoice is ready to be shared again."
          : "Outstanding payment reminder is ready to be shared.",
      invoice: formatInvoiceResponse(invoice),
      checkoutToken,
      checkoutTokenExpiresAt,
      paymentLink,
      shareMessage,
    };
  } finally {
    await session.endSession();
  }
};

/**
 * RESEND INVOICE
 *
 * Returns a fresh secure payment link and WhatsApp message
 * for the existing invoice.
 */
export const resendInvoiceService = async (
  businessId: string,
  traderUserId: string,
  invoiceId: string,
) => {
  return shareExistingInvoiceService(
    businessId,
    traderUserId,
    invoiceId,
    "resent",
  );
};

/**
 * REMIND CUSTOMER
 *
 * Returns a reminder message showing the remaining invoice balance.
 */
export const remindInvoiceCustomerService = async (
  businessId: string,
  traderUserId: string,
  invoiceId: string,
) => {
  return shareExistingInvoiceService(
    businessId,
    traderUserId,
    invoiceId,
    "reminder_sent",
  );
};

/**
 * LIST INVOICES
 *
 * Supports All, Waiting, Part Paid, Paid and Owing tabs.
 */
export const getInvoicesService = async (
  businessId: string,
  options: InvoiceListOptions = {},
) => {
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    throw new InvoiceError(400, "Invalid business ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);

  const page = Math.max(1, Math.floor(Number(options.page) || DEFAULT_PAGE));

  const limit = Math.min(
    MAX_LIMIT,
    Math.max(1, Math.floor(Number(options.limit) || DEFAULT_LIMIT)),
  );

  const filter = options.filter ?? "all";

  const query: Record<string, any> = {
    businessId: bid,
  };

  if (options.status) {
    query.status = options.status;
  } else {
    if (filter === "waiting") {
      query.status = "open";
      query.paymentStatus = "unpaid";
    } else if (filter === "part_paid") {
      query.status = "open";
      query.paymentStatus = "partially_paid";
    } else if (filter === "paid") {
      query.status = "open";
      query.paymentStatus = "paid";
    } else if (filter === "owing") {
      query.status = "open";
      query.outstandingKobo = { $gt: 0 };
    }
  }

  if (options.search?.trim()) {
    const searchRegex = new RegExp(
      options.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );

    query.$or = [
      { invoiceReference: searchRegex },
      { customerName: searchRegex },
      { customerPhone: searchRegex },
    ];
  }

  const skip = (page - 1) * limit;

  const [invoices, total] = await Promise.all([
    InvoiceModel.find(query)
      .select("-checkoutTokenHash")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    InvoiceModel.countDocuments(query),
  ]);

  return {
    success: true,
    invoices,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

/**
 * VIEW INVOICE
 *
 * Returns one invoice belonging to the current business,
 * including its activity timeline.
 */
export const getInvoiceByIdService = async (
  businessId: string,
  invoiceId: string,
) => {
  if (
    !mongoose.Types.ObjectId.isValid(businessId) ||
    !mongoose.Types.ObjectId.isValid(invoiceId)
  ) {
    throw new InvoiceError(400, "Invalid business or invoice ID.");
  }

  const invoice = await InvoiceModel.findOne({
    _id: new mongoose.Types.ObjectId(invoiceId),
    businessId: new mongoose.Types.ObjectId(businessId),
  }).select("-checkoutTokenHash");

  if (!invoice) {
    throw new InvoiceError(404, "Invoice not found.");
  }

  return {
    success: true,
    invoice: formatInvoiceResponse(invoice),
  };
};

/**
 * INVOICE DASHBOARD SUMMARY
 *
 * Supplies the three Figma summary cards:
 * 1. Received Today
 * 2. Verified Transfers
 * 3. Cash and POS
 *
 * All figures are scoped to the current business.
 * Amounts are returned in kobo.
 */
export async function getInvoiceSummaryService(businessId: string): Promise<{
  success: boolean;
  message: string;
  summary: {
    receivedToday: { count: number; amountKobo: number };
    verifiedTransfers: { count: number; amountKobo: number };
    cashAndPos: { count: number; amountKobo: number };
  };
}> {
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    throw new InvoiceError(400, "Invalid business ID.");
  }

  const bid = new mongoose.Types.ObjectId(businessId);

  // Calculate the beginning and end of today in Nigeria time.
  const todayParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const dateParts = Object.fromEntries(
    todayParts.map((part) => [part.type, part.value]),
  );

  const todayStart = new Date(
    `${dateParts.year}-${dateParts.month}-${dateParts.day}T00:00:00+01:00`,
  );

  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);

  const todayFilter = {
    $gte: todayStart,
    $lt: tomorrowStart,
  };

  const [receivedToday, verifiedTransfers, cashAndPos] = await Promise.all([
    // CARD 1: All successful payments received today.
    CustomerPaymentModel.aggregate([
      {
        $match: {
          businessId: bid,
          status: "success",
          paidAt: todayFilter,
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          amountKobo: { $sum: "$amountKobo" },
        },
      },
    ]),

    // CARD 2: Successful Paystack-verified transfers today.
    CustomerPaymentModel.aggregate([
      {
        $match: {
          businessId: bid,
          method: "transfer",
          status: "success",
          paidAt: todayFilter,
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          amountKobo: { $sum: "$amountKobo" },
        },
      },
    ]),

    // CARD 3: Successful cash and POS payments today.
    CustomerPaymentModel.aggregate([
      {
        $match: {
          businessId: bid,
          method: { $in: ["cash", "pos"] },
          status: "success",
          paidAt: todayFilter,
        },
      },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          amountKobo: { $sum: "$amountKobo" },
        },
      },
    ]),
  ]);

  const received = receivedToday[0] ?? {
    count: 0,
    amountKobo: 0,
  };

  const transfers = verifiedTransfers[0] ?? {
    count: 0,
    amountKobo: 0,
  };

  const manualPayments = cashAndPos[0] ?? {
    count: 0,
    amountKobo: 0,
  };

  return {
    success: true,
    message: "Invoice summary retrieved successfully.",
    summary: {
      receivedToday: {
        count: received.count,
        amountKobo: received.amountKobo,
      },
      verifiedTransfers: {
        count: transfers.count,
        amountKobo: transfers.amountKobo,
      },
      cashAndPos: {
        count: manualPayments.count,
        amountKobo: manualPayments.amountKobo,
      },
    },
  };
}
