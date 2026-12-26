import mongoose from "mongoose";
import { createHash, randomBytes } from "crypto";
import PDFDocument from "pdfkit";

import { env } from "../config/keys.js";

import CustomerPaymentModel from "../models/customer-payment.model.js";
import InvoiceModel from "../models/invoice.model.js";
import BusinessModel from "../models/business.model.js";
import BusinessPaymentAccountModel from "../models/business-payment-account.js";

import type { CustomerPaymentMethod } from "../models/customer-payment.model.js";

import {
  initializePaystackBankTransfer,
  verifyPaystackTransaction,
  PaystackServiceError,
} from "./paystack.service.js";

export class CustomerPaymentServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "CustomerPaymentServiceError";
  }
}

interface RecordCustomerPaymentInput {
  businessId: string;
  traderUserId: string;
  invoiceId: string;
  amountKobo: number;
  method: CustomerPaymentMethod;
  initiatedBy: string;
}

interface InitializeCustomerTransferInput {
  businessId: string;
  invoiceId: string;
  amountKobo: number;
  customerEmail: string;
}

interface ConfirmCustomerTransferInput {
  reference: string;
}

interface CustomerPaymentHistoryInput {
  businessId: string;
  traderUserId: string;
  invoiceId: string;
  page: number;
  limit: number;
}

interface CustomerPaymentDetailsInput {
  businessId: string;
  traderUserId: string;
  paymentId: string;
}

interface CustomerReceiptItem {
  productName: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}

interface CustomerReceipt {
  paymentId: string;
  customerName: string;
  businessName: string;

  amountKobo: number;
  invoiceTotalKobo: number;
  totalPaidKobo: number;
  outstandingKobo: number;

  currency: "NGN";
  method: CustomerPaymentMethod;

  reference: string;
  invoiceReference: string;

  paidAt: Date;
  receiptIssuedAt: Date;

  items: CustomerReceiptItem[];

  transferAccountName?: string;
  transferAccountNumber?: string;
  transferBankName?: string;
  transferAccountExpiresAt?: Date;

  settlementAccountName?: string;
  settlementBankName?: string;
  settlementAccountLast4?: string;
}

const generatePaymentReference = (): string => {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");

  return `OJA-PAY-${date}-${randomBytes(8).toString("hex").toUpperCase()}`;
};

const generateReceiptToken = (): string => randomBytes(32).toString("hex");

const hashReceiptToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const buildReceiptUrl = (token: string): string => {
  const clientUrl = env.CLIENT_URL.replace(/\/+$/, "");

  return `${clientUrl}/receipt/${token}`;
};

const validateObjectId = (id: string, field: string): void => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new CustomerPaymentServiceError(`Invalid ${field}.`);
  }
};

const validateAmount = (amountKobo: number): void => {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new CustomerPaymentServiceError(
      "Payment amount must be a valid amount greater than zero.",
    );
  }
};

const formatNaira = (amountKobo: number): string =>
  `NGN ${(amountKobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const getInvoicePaymentStatus = (
  amountPaidKobo: number,
  amountKobo: number,
): "unpaid" | "partially_paid" | "paid" => {
  if (amountPaidKobo >= amountKobo) return "paid";
  if (amountPaidKobo > 0) return "partially_paid";
  return "unpaid";
};

const validateCustomerEmail = (email: string): void => {
  if (
    typeof email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  ) {
    throw new CustomerPaymentServiceError(
      "A valid email address is required to initialize this Paystack transaction.",
    );
  }
};

/**
 * Issues a secure receipt token.
 *
 * Only the SHA-256 hash is saved in MongoDB.
 * The original token is returned for the public receipt URL.
 */
const issueReceiptToken = async (
  payment: InstanceType<typeof CustomerPaymentModel>,
  session: mongoose.ClientSession,
): Promise<string> => {
  if (payment.status !== "success") {
    throw new CustomerPaymentServiceError(
      "A receipt can only be issued for a successful payment.",
    );
  }

  if (payment.receiptTokenHash) {
    return "";
  }

  const token = generateReceiptToken();

  payment.receiptTokenHash = hashReceiptToken(token);
  payment.receiptIssuedAt = new Date();

  await payment.save({ session });

  return token;
};

/**
 * Applies a successful payment to its invoice.
 *
 * Must run inside a MongoDB transaction.
 */
const applySuccessfulPayment = async (
  payment: InstanceType<typeof CustomerPaymentModel>,
  invoice: InstanceType<typeof InvoiceModel>,
  session: mongoose.ClientSession,
  confirmedBy?: string,
): Promise<string> => {
  if (payment.status === "success") {
    return issueReceiptToken(payment, session);
  }

  if (invoice.status !== "open") {
    throw new CustomerPaymentServiceError(
      "This invoice is no longer available for payment.",
    );
  }

  if (invoice.outstandingKobo <= 0) {
    throw new CustomerPaymentServiceError(
      "This invoice has already been fully paid.",
    );
  }

  if (payment.amountKobo > invoice.outstandingKobo) {
    throw new CustomerPaymentServiceError(
      "Payment amount exceeds the outstanding invoice balance.",
    );
  }

  invoice.amountPaidKobo += payment.amountKobo;
  invoice.outstandingKobo = invoice.amountKobo - invoice.amountPaidKobo;

  invoice.paymentStatus = getInvoicePaymentStatus(
    invoice.amountPaidKobo,
    invoice.amountKobo,
  );

  payment.status = "success";
  payment.paidAt = payment.paidAt ?? new Date();
  payment.confirmedAt = new Date();

  if (confirmedBy && mongoose.Types.ObjectId.isValid(confirmedBy)) {
    payment.confirmedBy = new mongoose.Types.ObjectId(confirmedBy);
  }

  const completed = invoice.outstandingKobo === 0;

  invoice.activities.push({
    type: completed ? "payment_completed" : "payment_partially_received",
    description: completed
      ? `Full payment of ${formatNaira(payment.amountKobo)} received.`
      : `Part payment of ${formatNaira(payment.amountKobo)} received. Outstanding balance: ${formatNaira(invoice.outstandingKobo)}.`,
    ...(confirmedBy &&
      mongoose.Types.ObjectId.isValid(confirmedBy) && {
        performedBy: new mongoose.Types.ObjectId(confirmedBy),
      }),
    paymentId: payment._id,
    amountKobo: payment.amountKobo,
    createdAt: new Date(),
  });

  await payment.save({ session });
  await invoice.save({ session });

  return issueReceiptToken(payment, session);
};

/**
 * Records manual Cash and POS payments.
 */
export const recordCustomerPaymentService = async (
  input: RecordCustomerPaymentInput,
) => {
  const {
    businessId,
    traderUserId,
    invoiceId,
    amountKobo,
    method,
    initiatedBy,
  } = input;

  validateObjectId(businessId, "business ID");
  validateObjectId(traderUserId, "trader user ID");
  validateObjectId(invoiceId, "invoice ID");
  validateObjectId(initiatedBy, "initiated by");
  validateAmount(amountKobo);

  if (method !== "cash" && method !== "pos") {
    throw new CustomerPaymentServiceError(
      "Only Cash and POS payments can be recorded manually. Use Paystack for online transfers.",
    );
  }

  const session = await mongoose.startSession();

  try {
    let result:
      | {
          payment: unknown;
          invoice: unknown;
          awaitingTransferConfirmation: boolean;
          receiptUrl: string;
        }
      | undefined;

    await session.withTransaction(async () => {
      const invoice = await InvoiceModel.findOne({
        _id: invoiceId,
        businessId,
        traderUserId,
        status: "open",
      }).session(session);

      if (!invoice) {
        throw new CustomerPaymentServiceError(
          "Invoice not found or unavailable.",
          404,
        );
      }

      if (amountKobo > invoice.outstandingKobo) {
        throw new CustomerPaymentServiceError(
          "Payment amount cannot exceed the outstanding balance.",
        );
      }

      const payment = new CustomerPaymentModel({
        businessId,
        invoiceId,
        traderUserId,
        amountKobo,
        currency: "NGN",
        method,
        status: "pending",
        reference: generatePaymentReference(),
        initiatedBy: new mongoose.Types.ObjectId(initiatedBy),
        confirmedBy: new mongoose.Types.ObjectId(initiatedBy),
        paidAt: new Date(),
        confirmedAt: new Date(),
      });

      await payment.save({ session });

      const receiptToken = await applySuccessfulPayment(
        payment,
        invoice,
        session,
        initiatedBy,
      );

      result = {
        payment,
        invoice,
        awaitingTransferConfirmation: false,
        receiptUrl: buildReceiptUrl(receiptToken),
      };
    });

    if (!result) {
      throw new CustomerPaymentServiceError(
        "Payment could not be recorded.",
        500,
      );
    }

    return result;
  } finally {
    await session.endSession();
  }
};

/**
 * Initializes a temporary Paystack bank transfer account.
 *
 * The temporary account is specific to this payment.
 * It is not the trader's settlement bank account.
 */
export const initializeCustomerTransferPaymentService = async (
  input: InitializeCustomerTransferInput,
) => {
  const { businessId, invoiceId, amountKobo, customerEmail } = input;

  validateObjectId(businessId, "business ID");
  validateObjectId(invoiceId, "invoice ID");
  validateAmount(amountKobo);
  validateCustomerEmail(customerEmail);

  const invoice = await InvoiceModel.findOne({
    _id: invoiceId,
    businessId,
    status: "open",
  });

  if (!invoice) {
    throw new CustomerPaymentServiceError(
      "Invoice not found or unavailable.",
      404,
    );
  }

  if (invoice.outstandingKobo <= 0) {
    throw new CustomerPaymentServiceError(
      "This invoice has already been fully paid.",
    );
  }

  if (amountKobo > invoice.outstandingKobo) {
    throw new CustomerPaymentServiceError(
      "Payment amount cannot exceed the outstanding balance.",
    );
  }

  const paymentAccount = await BusinessPaymentAccountModel.findOne({
    businessId: invoice.businessId,
    userId: invoice.traderUserId,
    status: "active",
  });

  if (!paymentAccount || !paymentAccount.subaccountCode) {
    throw new CustomerPaymentServiceError(
      "This business has not configured an active Paystack settlement account.",
    );
  }

  const reference = generatePaymentReference();

  const payment = new CustomerPaymentModel({
    businessId: invoice.businessId,
    invoiceId: invoice._id,
    traderUserId: invoice.traderUserId,
    amountKobo,
    currency: "NGN",
    method: "transfer",
    status: "pending",
    reference,
    subaccountCode: paymentAccount.subaccountCode,

    // Store a safe snapshot of the trader's settlement account.
    settlementAccountName: paymentAccount.accountName,
    settlementBankName: paymentAccount.bankName,
    settlementAccountLast4: paymentAccount.accountNumberLast4,
  });

  await payment.save();

  try {
    // Paystack enforces a minimum of 15 minutes and a maximum of 8 hours.
    // We request a 30-minute temporary account.
    const accountExpiresAt = new Date(
      Date.now() + 30 * 60 * 1000,
    ).toISOString();

    const transfer = await initializePaystackBankTransfer({
      email: customerEmail.trim().toLowerCase(),
      amountKobo,
      reference,
      subaccount: paymentAccount.subaccountCode,
      accountExpiresAt,
      metadata: {
        paymentReference: reference,
        invoiceId: invoice._id.toString(),
        businessId: invoice.businessId.toString(),
        paymentMethod: "transfer",
      },
    });

    if (
      transfer.status !== "pending_bank_transfer" ||
      !transfer.account_name ||
      !transfer.account_number ||
      !transfer.bank?.name
    ) {
      throw new CustomerPaymentServiceError(
        "Paystack did not return valid temporary bank transfer details.",
        502,
      );
    }

    if (transfer.reference !== reference) {
      throw new CustomerPaymentServiceError(
        "The Paystack transfer reference does not match this payment.",
        502,
      );
    }

    payment.status = "pending_confirmation";
    payment.transferAccountName = transfer.account_name;
    payment.transferAccountNumber = transfer.account_number;
    payment.transferBankName = transfer.bank.name;
    payment.transferAccountExpiresAt = new Date(transfer.account_expires_at);
    payment.paymentChannel = "bank_transfer";

    await payment.save();

    return {
      payment: {
        _id: payment._id,
        invoiceId: payment.invoiceId,
        amountKobo: payment.amountKobo,
        currency: payment.currency,
        method: payment.method,
        status: payment.status,
        reference: payment.reference,
      },

      transferInstructions: {
        accountName: payment.transferAccountName,
        accountNumber: payment.transferAccountNumber,
        bankName: payment.transferBankName,
        amountKobo: payment.amountKobo,
        currency: payment.currency,
        expiresAt: payment.transferAccountExpiresAt,
        instruction:
          transfer.display_text ||
          "Please make a transfer to the account specified.",
      },

      reference,
      amountKobo,
      currency: "NGN",
    };
  } catch (error) {
    payment.status = "failed";
    payment.failureReason =
      error instanceof Error
        ? error.message.slice(0, 500)
        : "Paystack bank transfer initialization failed.";

    await payment.save();

    if (error instanceof CustomerPaymentServiceError) {
      throw error;
    }

    if (error instanceof PaystackServiceError) {
      throw new CustomerPaymentServiceError(error.message, 502);
    }

    throw error;
  }
};

/**
 * Confirms a customer transfer payment using Paystack verification.
 *
 * A pending transfer must never update the invoice.
 * Only a successful verified transaction is applied.
 */
export const confirmCustomerTransferPaymentService = async (
  input: ConfirmCustomerTransferInput,
) => {
  const { reference } = input;

  if (
    typeof reference !== "string" ||
    !reference.trim() ||
    reference.length > 100
  ) {
    throw new CustomerPaymentServiceError(
      "A valid payment reference is required.",
    );
  }

  const payment = await CustomerPaymentModel.findOne({
    reference: reference.trim(),
    method: "transfer",
  }).select("+receiptTokenHash");

  if (!payment) {
    throw new CustomerPaymentServiceError("Payment record not found.", 404);
  }

  if (payment.status === "success") {
    return {
      payment,
      alreadyProcessed: true,
    };
  }

  if (payment.status !== "pending_confirmation") {
    throw new CustomerPaymentServiceError(
      "This payment is not awaiting confirmation.",
    );
  }

  let verifiedTransaction;

  try {
    verifiedTransaction = await verifyPaystackTransaction(reference.trim());
  } catch (error) {
    if (error instanceof PaystackServiceError) {
      throw new CustomerPaymentServiceError(error.message, 502);
    }

    throw error;
  }

  if (verifiedTransaction.status !== "success") {
    throw new CustomerPaymentServiceError(
      "Paystack has not confirmed this payment successfully.",
    );
  }

  if (
    verifiedTransaction.reference !== payment.reference ||
    verifiedTransaction.amount !== payment.amountKobo ||
    verifiedTransaction.currency !== "NGN"
  ) {
    throw new CustomerPaymentServiceError(
      "The verified Paystack transaction does not match this payment record.",
    );
  }

  if (
    verifiedTransaction.channel &&
    verifiedTransaction.channel !== "bank_transfer"
  ) {
    throw new CustomerPaymentServiceError(
      "The verified transaction was not completed through bank transfer.",
    );
  }

  // If Paystack supplies a subaccount in the verification response,
  // ensure it matches the business settlement account for this payment.
  if (
    verifiedTransaction.subaccount?.subaccount_code &&
    verifiedTransaction.subaccount.subaccount_code !== payment.subaccountCode
  ) {
    throw new CustomerPaymentServiceError(
      "The verified transaction does not match this business's settlement account.",
    );
  }

  const session = await mongoose.startSession();

  try {
    let result:
      | {
          payment: unknown;
          invoice: unknown;
          alreadyProcessed: boolean;
          receiptUrl?: string;
        }
      | undefined;

    await session.withTransaction(async () => {
      const currentPayment = await CustomerPaymentModel.findOne({
        _id: payment._id,
        status: "pending_confirmation",
      })
        .select("+receiptTokenHash")
        .session(session);

      if (!currentPayment) {
        const existing = await CustomerPaymentModel.findById(payment._id)
          .select("+receiptTokenHash")
          .session(session);

        if (existing?.status === "success") {
          result = {
            payment: existing,
            invoice: null,
            alreadyProcessed: true,
          };
          return;
        }

        throw new CustomerPaymentServiceError(
          "Payment is no longer awaiting confirmation.",
        );
      }

      const invoice = await InvoiceModel.findOne({
        _id: currentPayment.invoiceId,
        businessId: currentPayment.businessId,
        traderUserId: currentPayment.traderUserId,
        status: "open",
      }).session(session);

      if (!invoice) {
        throw new CustomerPaymentServiceError(
          "The invoice associated with this payment could not be found.",
          404,
        );
      }

      currentPayment.paymentChannel =
        verifiedTransaction.channel || "bank_transfer";

      currentPayment.paidAt = verifiedTransaction.paid_at
        ? new Date(verifiedTransaction.paid_at)
        : new Date();

      const receiptToken = await applySuccessfulPayment(
        currentPayment,
        invoice,
        session,
      );

      result = {
        payment: currentPayment,
        invoice,
        alreadyProcessed: false,
        receiptUrl: buildReceiptUrl(receiptToken),
      };
    });

    if (!result) {
      throw new CustomerPaymentServiceError(
        "Payment confirmation could not be completed.",
        500,
      );
    }

    return result;
  } finally {
    await session.endSession();
  }
};

/**
 * Retrieves a public receipt using its secret URL token.
 *
 * Only successful payments with a matching receipt-token hash
 * can be retrieved.
 */
export const getCustomerReceiptService = async (
  token: string,
): Promise<CustomerReceipt> => {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
    throw new CustomerPaymentServiceError("This receipt link is invalid.", 404);
  }

  const tokenHash = hashReceiptToken(token);

  const payment = await CustomerPaymentModel.findOne({
    receiptTokenHash: tokenHash,
    status: "success",
  }).select("+receiptTokenHash");

  if (!payment) {
    throw new CustomerPaymentServiceError(
      "Receipt not found or no longer available.",
      404,
    );
  }

  const [invoice, business] = await Promise.all([
    InvoiceModel.findOne({
      _id: payment.invoiceId,
      businessId: payment.businessId,
    }).select(
      "customerName invoiceReference amountKobo amountPaidKobo outstandingKobo items",
    ),

    BusinessModel.findById(payment.businessId).select("name"),
  ]);

  if (!invoice || !business) {
    throw new CustomerPaymentServiceError(
      "Receipt information could not be found.",
      404,
    );
  }

  const receipt: CustomerReceipt = {
    paymentId: payment._id.toString(),

    customerName: invoice.customerName || "Customer",
    businessName: business.name,

    amountKobo: payment.amountKobo,
    invoiceTotalKobo: invoice.amountKobo,
    totalPaidKobo: invoice.amountPaidKobo,
    outstandingKobo: invoice.outstandingKobo,

    currency: "NGN",
    method: payment.method,

    reference: payment.reference,
    invoiceReference: invoice.invoiceReference,

    paidAt: payment.paidAt ?? payment.confirmedAt ?? payment.createdAt,

    receiptIssuedAt: payment.receiptIssuedAt ?? payment.createdAt,

    items: (invoice.items || []).map(
      (item: {
        productName: string;
        quantity: number;
        unitPriceKobo: number;
        lineTotalKobo: number;
      }) => ({
        productName: item.productName,
        quantity: item.quantity,
        unitPriceKobo: item.unitPriceKobo,
        lineTotalKobo: item.lineTotalKobo,
      }),
    ),

    transferAccountName: payment.transferAccountName,
    transferAccountNumber: payment.transferAccountNumber,
    transferBankName: payment.transferBankName,
    transferAccountExpiresAt: payment.transferAccountExpiresAt,

    settlementAccountName: payment.settlementAccountName,
    settlementBankName: payment.settlementBankName,
    settlementAccountLast4: payment.settlementAccountLast4,
  };

  return receipt;
};

/**
 * Generates a PDF receipt in memory.
 *
 * Returns the PDF buffer and a downloadable filename.
 */
export const generateCustomerReceiptPdfService = async (
  token: string,
): Promise<{ buffer: Buffer; fileName: string }> => {
  const receipt = await getCustomerReceiptService(token);

  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 50,
    });

    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer | Uint8Array) => {
      chunks.push(Buffer.from(chunk));
    });

    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });

    doc.on("error", (error: Error) => {
      reject(error);
    });

    doc
      .fontSize(22)
      .font("Helvetica-Bold")
      .text("PAYMENT RECEIPT", { align: "center" });

    doc.moveDown();

    doc.fontSize(11).font("Helvetica").text(`From: ${receipt.businessName}`);

    doc.text(`Customer: ${receipt.customerName}`);

    doc.text(`Invoice: ${receipt.invoiceReference}`);

    doc.moveDown();

    doc.font("Helvetica-Bold").text("PAYMENT TRANSACTION");

    doc.moveDown(0.5);

    doc
      .font("Helvetica")
      .text(`Amount received: ${formatNaira(receipt.amountKobo)}`);

    doc.text(`Payment method: ${receipt.method.toUpperCase()}`);

    doc.text(`Received date: ${receipt.paidAt.toLocaleString("en-NG")}`);

    if (receipt.method === "transfer") {
      doc.moveDown(0.5);

      doc.font("Helvetica-Bold").text("TRANSFER ACCOUNT PAID INTO");

      doc
        .font("Helvetica")
        .text(
          `Account name: ${receipt.transferAccountName || "Not available"}`,
        );

      doc.text(`Bank: ${receipt.transferBankName || "Not available"}`);

      doc.text(
        `Account number: ${receipt.transferAccountNumber || "Not available"}`,
      );

      if (receipt.transferAccountExpiresAt) {
        doc.text(
          `Account expiry: ${receipt.transferAccountExpiresAt.toLocaleString("en-NG")}`,
        );
      }
    }

    doc.moveDown(0.5);

    doc.font("Helvetica-Bold").text("GOES TO YOUR ACCOUNT");

    doc
      .font("Helvetica")
      .text(
        `Account name: ${receipt.settlementAccountName || "Not available"}`,
      );

    doc.text(`Bank: ${receipt.settlementBankName || "Not available"}`);

    doc.text(
      `Account number: ${
        receipt.settlementAccountLast4
          ? `****${receipt.settlementAccountLast4}`
          : "Not available"
      }`,
    );

    doc.moveDown();

    doc.font("Helvetica-Bold").text("OjaHub PAYMENT REFERENCE");

    doc.font("Helvetica").text(receipt.reference);

    doc.moveDown();

    doc.font("Helvetica-Bold").text("INVOICE DETAILS");

    doc.moveDown(0.5);

    doc
      .font("Helvetica")
      .text(`Invoice reference: ${receipt.invoiceReference}`);

    receipt.items.forEach((item) => {
      doc.text(
        `${item.productName} x ${item.quantity} - ${formatNaira(item.lineTotalKobo)}`,
      );
    });

    doc.moveDown();

    doc.text(`Invoice total: ${formatNaira(receipt.invoiceTotalKobo)}`);

    doc.text(`Total paid: ${formatNaira(receipt.totalPaidKobo)}`);

    doc.text(`Outstanding balance: ${formatNaira(receipt.outstandingKobo)}`);

    doc.moveDown(2);

    doc
      .fontSize(9)
      .text(
        "This receipt confirms that the payment above was successfully received.",
        { align: "center" },
      );

    doc.moveDown(0.5);

    doc.text("Powered by OjaHub", { align: "center" });

    doc.end();
  });

  return {
    buffer,
    fileName: `OjaHub-Receipt-${receipt.reference}.pdf`,
  };
};

/**
 * Creates the messages used for WhatsApp and SMS receipt sharing.
 */
export const getCustomerReceiptShareMessageService = async (token: string) => {
  const receipt = await getCustomerReceiptService(token);
  const receiptUrl = buildReceiptUrl(token);

  const message = [
    `Hello ${receipt.customerName},`,
    "",
    `Thank you for your payment to ${receipt.businessName}.`,
    "",
    "PAYMENT RECEIPT",
    `Customer: ${receipt.customerName}`,
    `Business: ${receipt.businessName}`,
    `Amount paid: ${formatNaira(receipt.amountKobo)}`,
    `Invoice reference: ${receipt.invoiceReference}`,
    `OjaHub payment reference: ${receipt.reference}`,
    "",
    `View your receipt: ${receiptUrl}`,
    "",
    `Thank you for shopping with ${receipt.businessName}.`,
  ].join("\n");

  const smsMessage =
    `Hello ${receipt.customerName}, your payment of ${formatNaira(receipt.amountKobo)} ` +
    `to ${receipt.businessName} was successful. ` +
    `Invoice reference: ${receipt.invoiceReference}. ` +
    `OjaHub payment reference: ${receipt.reference}. ` +
    `Receipt: ${receiptUrl}`;

  return {
    receiptUrl,
    whatsappMessage: message,
    smsMessage,
  };
};

/**
 * Returns paginated payment history for an invoice.
 */
export const getCustomerPaymentHistoryService = async (
  input: CustomerPaymentHistoryInput,
) => {
  const { businessId, traderUserId, invoiceId, page, limit } = input;

  validateObjectId(businessId, "business ID");
  validateObjectId(traderUserId, "trader user ID");
  validateObjectId(invoiceId, "invoice ID");

  if (!Number.isSafeInteger(page) || page < 1) {
    throw new CustomerPaymentServiceError(
      "Page must be a positive whole number.",
    );
  }

  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new CustomerPaymentServiceError("Limit must be between 1 and 100.");
  }

  const invoice = await InvoiceModel.findOne({
    _id: invoiceId,
    businessId,
    traderUserId,
  })
    .select("_id invoiceReference")
    .lean();

  if (!invoice) {
    throw new CustomerPaymentServiceError(
      "Invoice not found or unavailable.",
      404,
    );
  }

  const filter = {
    invoiceId: invoice._id,
    businessId,
    traderUserId,
  };

  const skip = (page - 1) * limit;

  const [payments, total] = await Promise.all([
    CustomerPaymentModel.find(filter)
      .select(
        "invoiceId amountKobo currency method status reference paymentChannel paidAt confirmedAt createdAt",
      )
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    CustomerPaymentModel.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit);

  return {
    invoiceId: invoice._id,
    invoiceReference: invoice.invoiceReference,
    payments,
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
};
/**
 * Retrieves details of one successful, verified customer payment.
 *
 * Only the trader who owns the business can access the payment.
 * Pending, failed and abandoned payments cannot be viewed
 * as verified payments.
 */
/**
 * Retrieves details of one successful customer payment.
 *
 * Only the trader who owns the business can access the payment.
 * Paystack transfer payments are verified.
 * Manually recorded Cash and POS payments are marked as recorded.
 */
export const getCustomerPaymentByIdService = async (
  input: CustomerPaymentDetailsInput,
) => {
  const { businessId, traderUserId, paymentId } = input;

  validateObjectId(businessId, "business ID");
  validateObjectId(traderUserId, "trader user ID");
  validateObjectId(paymentId, "payment ID");

  const payment = await CustomerPaymentModel.findOne({
    _id: paymentId,
    businessId,
    traderUserId,
    status: "success",
  })
    .select(
      "businessId invoiceId traderUserId amountKobo currency method status reference paymentChannel paidAt confirmedAt createdAt",
    )
    .lean();

  if (!payment) {
    throw new CustomerPaymentServiceError(
      "Payment not found or unavailable.",
      404,
    );
  }

  const invoice = await InvoiceModel.findOne({
    _id: payment.invoiceId,
    businessId,
    traderUserId,
  })
    .select(
      "invoiceReference customerName amountKobo amountPaidKobo outstandingKobo paymentStatus status",
    )
    .lean();

  if (!invoice) {
    throw new CustomerPaymentServiceError(
      "The invoice associated with this payment could not be found.",
      404,
    );
  }

  const verificationStatus =
    payment.method === "transfer" ? "verified" : "recorded";

  return {
    payment: {
      id: payment._id,
      amountKobo: payment.amountKobo,
      currency: payment.currency,
      method: payment.method,
      status: payment.status,
      verificationStatus,
      reference: payment.reference,
      paymentChannel: payment.paymentChannel,
      paidAt: payment.paidAt,
      confirmedAt: payment.confirmedAt,
      createdAt: payment.createdAt,
    },

    invoice: {
      id: invoice._id,
      reference: invoice.invoiceReference,
      customerName: invoice.customerName,
      totalKobo: invoice.amountKobo,
      totalPaidKobo: invoice.amountPaidKobo,
      outstandingKobo: invoice.outstandingKobo,
      paymentStatus: invoice.paymentStatus,
      status: invoice.status,
    },
  };
};