import mongoose, { type PipelineStage } from "mongoose";
import CustomerModel from "../models/customer.models.js";
import CustomerPaymentModel, {
  type ICustomerPayment,
} from "../models/customerPayment.model.js";
import CustomerSaleModel, {
  type ICustomerSale,
} from "../models/customerSale.model.js";
import LocationModel from "../models/location.model.js";
import ProductModel from "../models/product.model.js";
import StockLevelModel from "../models/stockLevel.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import {
  AmbiguousPriceTierError,
  selectPriceTier,
  UnsupportedPriceTierError,
} from "../utils/priceTier.js";

type CreateCustomerData = {
  name: string;
  phone: string;
  email?: string;
  address?: string;
};

type UpdateCustomerData = {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;
};

export type PaginationOptions = {
  page: number;
  limit: number;
};

export type CustomerListOptions = PaginationOptions & {
  includeInactive: boolean;
  productId?: string;
};

export type CreateCustomerSaleData = {
  locationId: string;
  items: Array<{ productId: string; quantity: number }>;
  amountPaidKobo: number;
  note?: string;
};

export type RecordCustomerPaymentData = {
  amountKobo: number;
  note?: string;
};

export class CustomerServiceError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "CustomerServiceError";
  }
}

const isValidObjectId = (value: string): boolean =>
  mongoose.Types.ObjectId.isValid(value);

const getCustomerBalance = async (
  businessId: mongoose.Types.ObjectId,
  customerId: mongoose.Types.ObjectId,
): Promise<number> => {
  const [balance] = await CustomerSaleModel.aggregate<{
    amountOwedKobo: number;
  }>([
    { $match: { businessId, customerId } },
    {
      $group: {
        _id: null,
        amountOwedKobo: {
          $sum: {
            $subtract: [
              "$totalAmountKobo",
              { $ifNull: ["$amountPaidKobo", 0] },
            ],
          },
        },
      },
    },
  ]);

  return balance?.amountOwedKobo ?? 0;
};

const getPriceTierCustomerCounts = async (
  businessId: mongoose.Types.ObjectId,
  productId?: mongoose.Types.ObjectId,
) => {
  const pipeline: PipelineStage[] = [
    { $match: { businessId } },
    { $unwind: "$items" },
  ];

  if (productId) {
    pipeline.push({ $match: { "items.productId": productId } });
  }

  pipeline.push(
    {
      $group: {
        _id: {
          customerId: "$customerId",
          productId: "$items.productId",
          tierName: "$items.tierName",
          minimumQuantity: "$items.minimumQuantity",
        },
      },
    },
    {
      $group: {
        _id: {
          productId: "$_id.productId",
          tierName: "$_id.tierName",
          minimumQuantity: "$_id.minimumQuantity",
        },
        customerCount: { $sum: 1 },
      },
    },
    {
      $project: {
        _id: 0,
        productId: "$_id.productId",
        tierName: "$_id.tierName",
        minimumQuantity: "$_id.minimumQuantity",
        customerCount: 1,
      },
    },
    { $sort: { productId: 1, minimumQuantity: 1 } },
  );

  const counts = await CustomerSaleModel.aggregate<{
    productId: mongoose.Types.ObjectId;
    tierName: string;
    minimumQuantity: number;
    customerCount: number;
  }>(pipeline);

  return counts.map((tier) => ({
    ...tier,
    productId: tier.productId.toString(),
  }));
};

export const createCustomerService = async (
  businessId: string,
  data: CreateCustomerData,
) => {
  const customer = await CustomerModel.create({
    ...data,
    businessId: new mongoose.Types.ObjectId(businessId),
  });

  return customer;
};

export const getAllCustomersService = async (
  businessId: string,
  options: CustomerListOptions,
) => {
  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerFilter: Record<string, unknown> = {
    businessId: businessObjectId,
  };
  if (!options.includeInactive) customerFilter.isActive = true;

  let productObjectId: mongoose.Types.ObjectId | undefined;
  if (options.productId) {
    productObjectId = new mongoose.Types.ObjectId(options.productId);
    const productExists = await ProductModel.exists({
      _id: productObjectId,
      businessId: businessObjectId,
    });
    if (!productExists) {
      throw new CustomerServiceError(404, "Product not found");
    }
  }

  const skip = (options.page - 1) * options.limit;
  const [
    customers,
    matchingCustomers,
    totalCustomers,
    activeCustomers,
    totalMoneyOwed,
    priceTierCustomerCounts,
  ] = await Promise.all([
    CustomerModel.find(customerFilter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(options.limit)
      .lean(),
    CustomerModel.countDocuments(customerFilter),
    CustomerModel.countDocuments({ businessId: businessObjectId }),
    CustomerModel.countDocuments({
      businessId: businessObjectId,
      isActive: true,
    }),
    CustomerSaleModel.aggregate<{ totalMoneyOwedKobo: number }>([
      { $match: { businessId: businessObjectId } },
      {
        $group: {
          _id: null,
          totalMoneyOwedKobo: {
            $sum: {
              $subtract: [
                "$totalAmountKobo",
                { $ifNull: ["$amountPaidKobo", 0] },
              ],
            },
          },
        },
      },
    ]),
    getPriceTierCustomerCounts(businessObjectId, productObjectId),
  ]);

  const customerIds = customers.map((customer) => customer._id);
  const customerBalances = customerIds.length
    ? await CustomerSaleModel.aggregate<{
        _id: mongoose.Types.ObjectId;
        amountOwedKobo: number;
      }>([
        {
          $match: {
            businessId: businessObjectId,
            customerId: { $in: customerIds },
          },
        },
        {
          $group: {
            _id: "$customerId",
            amountOwedKobo: {
              $sum: {
                $subtract: [
                  "$totalAmountKobo",
                  { $ifNull: ["$amountPaidKobo", 0] },
                ],
              },
            },
          },
        },
      ])
    : [];
  const balancesByCustomerId = new Map(
    customerBalances.map((balance) => [
      balance._id.toString(),
      balance.amountOwedKobo,
    ]),
  );
  const tierHistoryRows =
    productObjectId && customerIds.length
      ? await CustomerSaleModel.aggregate<{
          _id: {
            customerId: mongoose.Types.ObjectId;
            tierName: string;
            minimumQuantity: number;
          };
          saleCount: number;
          totalUnits: number;
        }>([
          {
            $match: {
              businessId: businessObjectId,
              customerId: { $in: customerIds },
            },
          },
          { $unwind: "$items" },
          { $match: { "items.productId": productObjectId } },
          {
            $group: {
              _id: {
                customerId: "$customerId",
                tierName: "$items.tierName",
                minimumQuantity: "$items.minimumQuantity",
              },
              saleCount: { $sum: 1 },
              totalUnits: { $sum: "$items.quantity" },
            },
          },
          { $sort: { "_id.minimumQuantity": 1 } },
        ])
      : [];
  const tierHistoryByCustomerId = new Map<
    string,
    Array<{
      tierName: string;
      minimumQuantity: number;
      saleCount: number;
      totalUnits: number;
    }>
  >();
  for (const row of tierHistoryRows) {
    const customerKey = row._id.customerId.toString();
    const history = tierHistoryByCustomerId.get(customerKey) ?? [];
    history.push({
      tierName: row._id.tierName,
      minimumQuantity: row._id.minimumQuantity,
      saleCount: row.saleCount,
      totalUnits: row.totalUnits,
    });
    tierHistoryByCustomerId.set(customerKey, history);
  }

  return {
    customers: customers.map((customer) => ({
      ...customer,
      moneyOwedKobo: balancesByCustomerId.get(customer._id.toString()) ?? 0,
      ...(productObjectId
        ? {
            productTierHistory:
              tierHistoryByCustomerId.get(customer._id.toString()) ?? [],
          }
        : {}),
    })),
    pagination: {
      page: options.page,
      limit: options.limit,
      total: matchingCustomers,
      totalPages: Math.ceil(matchingCustomers / options.limit),
    },
    summary: {
      totalCustomers,
      activeCustomers,
      inactiveCustomers: totalCustomers - activeCustomers,
      totalMoneyOwedKobo: totalMoneyOwed[0]?.totalMoneyOwedKobo ?? 0,
      priceTierCustomerCounts,
    },
  };
};

export const getCustomerByIdService = async (
  businessId: string,
  customerId: string,
) => {
  if (!isValidObjectId(customerId) || !isValidObjectId(businessId)) {
    return null;
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const customer = await CustomerModel.findOne({
    _id: customerObjectId,
    businessId: businessObjectId,
  }).lean();

  if (!customer) return null;

  return {
    ...customer,
    moneyOwedKobo: await getCustomerBalance(businessObjectId, customerObjectId),
  };
};

export const updateCustomerService = async (
  businessId: string,
  customerId: string,
  data: UpdateCustomerData,
) => {
  if (!isValidObjectId(customerId) || !isValidObjectId(businessId)) {
    return null;
  }

  return CustomerModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(customerId),
      businessId: new mongoose.Types.ObjectId(businessId),
    },
    { $set: data },
    {
      new: true,
      runValidators: true,
    },
  );
};

export const deactivateCustomerService = async (
  businessId: string,
  customerId: string,
) => setCustomerActiveState(businessId, customerId, false);

export const reactivateCustomerService = async (
  businessId: string,
  customerId: string,
) => setCustomerActiveState(businessId, customerId, true);

const setCustomerActiveState = async (
  businessId: string,
  customerId: string,
  isActive: boolean,
) => {
  if (!isValidObjectId(customerId) || !isValidObjectId(businessId)) {
    return null;
  }

  return CustomerModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(customerId),
      businessId: new mongoose.Types.ObjectId(businessId),
    },
    { $set: { isActive } },
    { new: true, runValidators: true },
  );
};

export const createCustomerSaleService = async (
  businessId: string,
  customerId: string,
  userId: string,
  data: CreateCustomerSaleData,
): Promise<{ sale: ICustomerSale; payment: ICustomerPayment | null }> => {
  if (
    !isValidObjectId(businessId) ||
    !isValidObjectId(customerId) ||
    !isValidObjectId(userId) ||
    !isValidObjectId(data.locationId)
  ) {
    throw new CustomerServiceError(
      400,
      "Invalid business, customer, user, or location ID",
    );
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const locationObjectId = new mongoose.Types.ObjectId(data.locationId);
  const productObjectIds = data.items.map(
    (item) => new mongoose.Types.ObjectId(item.productId),
  );
  const session = await mongoose.startSession();
  let createdSale: ICustomerSale | undefined;
  let initialPayment: ICustomerPayment | null = null;

  try {
    await session.withTransaction(async () => {
      const customer = await CustomerModel.findOne({
        _id: customerObjectId,
        businessId: businessObjectId,
        isActive: true,
      }).session(session);
      const location = await LocationModel.findOne({
        _id: locationObjectId,
        businessId: businessObjectId,
        isActive: true,
      }).session(session);
      const products = await ProductModel.find({
        _id: { $in: productObjectIds },
        businessId: businessObjectId,
        isActive: true,
      }).session(session);

      if (!customer) {
        throw new CustomerServiceError(404, "Active customer not found");
      }
      if (!location) {
        throw new CustomerServiceError(404, "Active location not found");
      }

      const productsById = new Map(
        products.map((product) => [product._id.toString(), product]),
      );
      if (productsById.size !== data.items.length) {
        throw new CustomerServiceError(
          404,
          "One or more active products were not found in this business",
        );
      }

      let totalAmountKobo = 0;
      const saleItems = data.items.map((item) => {
        const product = productsById.get(
          new mongoose.Types.ObjectId(item.productId).toString(),
        );
        if (!product) {
          throw new CustomerServiceError(404, "Product not found");
        }

        let selectedTier: ReturnType<typeof selectPriceTier>;
        try {
          selectedTier = selectPriceTier(product.priceTiers, item.quantity);
        } catch (error: unknown) {
          if (error instanceof AmbiguousPriceTierError) {
            throw new CustomerServiceError(
              409,
              `Product ${product.name} has ambiguous price tiers`,
            );
          }
          if (error instanceof UnsupportedPriceTierError) {
            throw new CustomerServiceError(
              409,
              `Product ${product.name} has an unsupported price tier`,
            );
          }
          throw error;
        }
        if (!selectedTier) {
          throw new CustomerServiceError(
            409,
            `No price tier applies to ${product.name} at this quantity`,
          );
        }

        const lineTotalKobo = item.quantity * selectedTier.unitPrice;
        if (!Number.isSafeInteger(lineTotalKobo)) {
          throw new CustomerServiceError(400, "Sale amount is too large");
        }
        totalAmountKobo += lineTotalKobo;
        if (!Number.isSafeInteger(totalAmountKobo)) {
          throw new CustomerServiceError(400, "Sale total is too large");
        }

        return {
          productId: product._id,
          productName: product.name,
          unit: product.unit,
          quantity: item.quantity,
          tierName: selectedTier.tierName,
          minimumQuantity: selectedTier.minimumQuantity,
          unitPriceKobo: selectedTier.unitPrice,
          lineTotalKobo,
        };
      });

      if (data.amountPaidKobo > totalAmountKobo) {
        throw new CustomerServiceError(
          400,
          "Initial payment cannot exceed the sale total",
        );
      }

      const sale = new CustomerSaleModel({
        businessId: businessObjectId,
        customerId: customerObjectId,
        locationId: locationObjectId,
        items: saleItems,
        totalAmountKobo,
        amountPaidKobo: data.amountPaidKobo,
        createdBy: userObjectId,
      });
      await sale.save({ session });

      for (const item of saleItems) {
        const stock = await StockLevelModel.findOneAndUpdate(
          {
            businessId: businessObjectId,
            productId: item.productId,
            locationId: locationObjectId,
            quantity: { $gte: item.quantity },
          },
          { $inc: { quantity: -item.quantity } },
          { new: true, session, runValidators: true },
        );

        if (!stock) {
          throw new CustomerServiceError(
            409,
            `Insufficient stock for ${item.productName} at this location`,
          );
        }

        await StockMovementModel.create(
          [
            {
              businessId: businessObjectId,
              productId: item.productId,
              locationId: locationObjectId,
              saleId: sale._id,
              type: "sale",
              quantityChange: -item.quantity,
              balanceAfter: stock.quantity,
              createdBy: userObjectId,
            },
          ],
          { session },
        );
      }

      if (data.amountPaidKobo > 0) {
        const [payment] = await CustomerPaymentModel.create(
          [
            {
              businessId: businessObjectId,
              customerId: customerObjectId,
              saleId: sale._id,
              amountKobo: data.amountPaidKobo,
              receivedBy: userObjectId,
              note: data.note,
            },
          ],
          { session },
        );
        initialPayment = payment;
      }

      createdSale = sale;
    });
  } finally {
    await session.endSession();
  }

  if (!createdSale) {
    throw new Error("Sale transaction completed without creating a sale");
  }
  return { sale: createdSale, payment: initialPayment };
};

export const recordCustomerPaymentService = async (
  businessId: string,
  customerId: string,
  saleId: string,
  userId: string,
  data: RecordCustomerPaymentData,
): Promise<{ sale: ICustomerSale; payment: ICustomerPayment } | null> => {
  if (
    !isValidObjectId(businessId) ||
    !isValidObjectId(customerId) ||
    !isValidObjectId(saleId) ||
    !isValidObjectId(userId)
  ) {
    return null;
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const saleObjectId = new mongoose.Types.ObjectId(saleId);
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const session = await mongoose.startSession();
  let result: { sale: ICustomerSale; payment: ICustomerPayment } | null = null;

  try {
    await session.withTransaction(async () => {
      const sale = await CustomerSaleModel.findOne({
        _id: saleObjectId,
        businessId: businessObjectId,
        customerId: customerObjectId,
      }).session(session);

      if (!sale) return;

      if (data.amountKobo > sale.totalAmountKobo - sale.amountPaidKobo) {
        throw new CustomerServiceError(
          409,
          "Payment cannot exceed the outstanding balance",
        );
      }

      sale.amountPaidKobo += data.amountKobo;
      await sale.save({ session });
      const [payment] = await CustomerPaymentModel.create(
        [
          {
            businessId: businessObjectId,
            customerId: customerObjectId,
            saleId: saleObjectId,
            amountKobo: data.amountKobo,
            receivedBy: userObjectId,
            note: data.note,
          },
        ],
        { session },
      );
      result = { sale, payment };
    });
  } finally {
    await session.endSession();
  }

  return result;
};

export const getCustomerSalesService = async (
  businessId: string,
  customerId: string,
  options: PaginationOptions,
) => {
  if (!isValidObjectId(businessId) || !isValidObjectId(customerId)) {
    return null;
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const customerExists = await CustomerModel.exists({
    _id: customerObjectId,
    businessId: businessObjectId,
  });
  if (!customerExists) return null;

  const filter = { businessId: businessObjectId, customerId: customerObjectId };
  const [sales, total] = await Promise.all([
    CustomerSaleModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean(),
    CustomerSaleModel.countDocuments(filter),
  ]);
  const saleIds = sales.map((sale) => sale._id);
  const paymentCounts = saleIds.length
    ? await CustomerPaymentModel.aggregate<{
        _id: mongoose.Types.ObjectId;
        paymentCount: number;
        latestPaymentAt: Date;
      }>([
        {
          $match: {
            businessId: businessObjectId,
            saleId: { $in: saleIds },
          },
        },
        {
          $group: {
            _id: "$saleId",
            paymentCount: { $sum: 1 },
            latestPaymentAt: { $max: "$createdAt" },
          },
        },
      ])
    : [];
  const paymentCountsBySaleId = new Map(
    paymentCounts.map((summary) => [
      summary._id.toString(),
      { paymentCount: summary.paymentCount, latestPaymentAt: summary.latestPaymentAt },
    ]),
  );

  return {
    sales: sales.map((sale) => ({
      ...sale,
      paymentSummary: paymentCountsBySaleId.get(sale._id.toString()) ?? {
        paymentCount: 0,
        latestPaymentAt: null,
      },
    })),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
};

export const getCustomerSalePaymentsService = async (
  businessId: string,
  customerId: string,
  saleId: string,
  options: PaginationOptions,
) => {
  if (
    !isValidObjectId(businessId) ||
    !isValidObjectId(customerId) ||
    !isValidObjectId(saleId)
  ) {
    return null;
  }

  const businessObjectId = new mongoose.Types.ObjectId(businessId);
  const customerObjectId = new mongoose.Types.ObjectId(customerId);
  const saleObjectId = new mongoose.Types.ObjectId(saleId);
  const saleExists = await CustomerSaleModel.exists({
    _id: saleObjectId,
    businessId: businessObjectId,
    customerId: customerObjectId,
  });
  if (!saleExists) return null;

  const filter = {
    businessId: businessObjectId,
    customerId: customerObjectId,
    saleId: saleObjectId,
  };
  const [payments, total] = await Promise.all([
    CustomerPaymentModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
      .lean(),
    CustomerPaymentModel.countDocuments(filter),
  ]);

  return {
    payments,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit),
    },
  };
};
