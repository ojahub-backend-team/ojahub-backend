import mongoose from "mongoose";

import CustomerModel from "../models/customer.model.js";
import PriceProfileModel from "../models/price-profile.model.js";
import InvoiceModel from "../models/invoice.model.js";

import type { CustomerBuyerType } from "../models/customer.model.js";

export class CustomerServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "CustomerServiceError";
  }
}

export type CustomerListFilter = "all" | "owing" | "bulk" | "semi_wholesale";

interface CreateCustomerInput {
  businessId: string;
  name: string;
  phone: string;
  buyerType: CustomerBuyerType;
  priceProfileId?: string | null;
}

interface UpdateCustomerInput {
  businessId: string;
  customerId: string;
  name?: string;
  phone?: string;
  buyerType?: CustomerBuyerType;
  priceProfileId?: string | null;
}

interface GetCustomersInput {
  businessId: string;
  page?: number;
  limit?: number;
  search?: string;
  filter?: CustomerListFilter;
}

interface GetCustomerDetailsInput {
  businessId: string;
  customerId: string;
  page?: number;
  limit?: number;
}

interface DeleteCustomerInput {
  businessId: string;
  customerId: string;
}

interface PriceProfileSummary {
  priceProfileId: string;
  priceProfileName: string;
  code: string;
  customerCount: number;
}

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const CUSTOMER_BUYER_TYPES: CustomerBuyerType[] = [
  "retail",
  "semi_wholesale",
  "bulk_importer",
];

const isValidObjectId = (value: string): boolean =>
  mongoose.Types.ObjectId.isValid(value);

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const validatePagination = (page?: number, limit?: number) => {
  const safePage = page ?? DEFAULT_PAGE;
  const safeLimit = limit ?? DEFAULT_LIMIT;

  if (!Number.isSafeInteger(safePage) || safePage < 1) {
    throw new CustomerServiceError("Invalid page number.");
  }

  if (
    !Number.isSafeInteger(safeLimit) ||
    safeLimit < 1 ||
    safeLimit > MAX_LIMIT
  ) {
    throw new CustomerServiceError(`Limit must be between 1 and ${MAX_LIMIT}.`);
  }

  return {
    page: safePage,
    limit: safeLimit,
    skip: (safePage - 1) * safeLimit,
  };
};

const validateBuyerType = (buyerType: string): buyerType is CustomerBuyerType =>
  CUSTOMER_BUYER_TYPES.includes(buyerType as CustomerBuyerType);

const resolvePriceProfile = async (
  businessId: string,
  buyerType: CustomerBuyerType,
  priceProfileId?: string | null,
) => {
  if (priceProfileId) {
    if (!isValidObjectId(priceProfileId)) {
      throw new CustomerServiceError("Invalid price profile ID.");
    }

    const profile = await PriceProfileModel.findOne({
      _id: priceProfileId,
      businessId,
    });

    if (!profile) {
      throw new CustomerServiceError(
        "Price profile not found for this business.",
        404,
      );
    }

    if (profile.code !== buyerType) {
      throw new CustomerServiceError(
        "The selected price profile does not match the customer category.",
      );
    }

    return profile._id;
  }

  const matchingProfile = await PriceProfileModel.findOne({
    businessId,
    code: buyerType,
  }).select("_id");

  return matchingProfile?._id ?? null;
};

const handleDuplicatePhoneError = (error: unknown): never => {
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    error.code === 11000
  ) {
    throw new CustomerServiceError(
      "A customer with this phone number already exists in this business.",
      409,
    );
  }

  throw error;
};

/**
 * Gets the summary figures displayed on the Customer page.
 * These figures cover the entire business, not just the current page.
 */
const getCustomerSummary = async (businessId: string) => {
  const businessObjectId = new mongoose.Types.ObjectId(businessId);

  const [totalCustomers, owedResult, profiles] = await Promise.all([
    CustomerModel.countDocuments({ businessId }),

    InvoiceModel.aggregate<{ totalOwedKobo: number }>([
      {
        $match: {
          businessId: businessObjectId,
          status: "open",
          outstandingKobo: { $gt: 0 },
          customerId: { $ne: null },
        },
      },
      {
        $group: {
          _id: null,
          totalOwedKobo: { $sum: "$outstandingKobo" },
        },
      },
    ]),

    PriceProfileModel.find({ businessId }).select("_id name code").lean(),
  ]);

  const customersByPriceProfile: PriceProfileSummary[] = await Promise.all(
    profiles.map(async (profile) => ({
      priceProfileId: profile._id.toString(),
      priceProfileName: profile.name,
      code: profile.code,
      customerCount: await CustomerModel.countDocuments({
        businessId,
        priceProfileId: profile._id,
      }),
    })),
  );

  const unassignedCustomers = await CustomerModel.countDocuments({
    businessId,
    priceProfileId: null,
  });

  if (unassignedCustomers > 0) {
    customersByPriceProfile.push({
      priceProfileId: "",
      priceProfileName: "Unassigned",
      code: "unassigned",
      customerCount: unassignedCustomers,
    });
  }

  return {
    totalCustomers,
    totalOwedKobo: owedResult[0]?.totalOwedKobo ?? 0,
    customersByPriceProfile,
  };
};

/**
 * Adds price profile name, last purchase date and outstanding balance
 * to the customers on the current page.
 */
const enrichCustomerList = async (
  customers: Awaited<ReturnType<typeof CustomerModel.find>>,
  businessId: string,
) => {
  if (customers.length === 0) {
    return [];
  }

  const customerIds = customers.map((customer) => customer._id);

  const profileIds = customers
    .map((customer) => customer.priceProfileId)
    .filter((id): id is mongoose.Types.ObjectId => id != null);

  const [profiles, invoiceSummaries] = await Promise.all([
    PriceProfileModel.find({
      _id: { $in: profileIds },
      businessId,
    })
      .select("_id name")
      .lean(),

    InvoiceModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      lastBought: Date;
      totalOwedKobo: number;
    }>([
      {
        $match: {
          businessId: new mongoose.Types.ObjectId(businessId),
          customerId: { $in: customerIds },
          status: "open",
        },
      },
      {
        $group: {
          _id: "$customerId",
          lastBought: { $max: "$createdAt" },
          totalOwedKobo: {
            $sum: {
              $cond: [{ $gt: ["$outstandingKobo", 0] }, "$outstandingKobo", 0],
            },
          },
        },
      },
    ]),
  ]);

  const profileMap = new Map(
    profiles.map((profile) => [profile._id.toString(), profile.name]),
  );

  const invoiceMap = new Map(
    invoiceSummaries.map((summary) => [summary._id.toString(), summary]),
  );

  return customers.map((customer) => {
    const customerId = customer._id.toString();
    const profileId = customer.priceProfileId?.toString();
    const invoiceSummary = invoiceMap.get(customerId);

    return {
      ...customer.toObject(),
      priceProfileName: profileId
        ? (profileMap.get(profileId) ?? "Unassigned")
        : "Unassigned",
      lastBought: invoiceSummary?.lastBought ?? null,
      totalOwedKobo: invoiceSummary?.totalOwedKobo ?? 0,
    };
  });
};

/**
 * Creates a customer under a specific business.
 */
export const createCustomerService = async (input: CreateCustomerInput) => {
  const { businessId, name, phone, buyerType, priceProfileId } = input;

  if (!isValidObjectId(businessId)) {
    throw new CustomerServiceError("Invalid business ID.");
  }

  if (!name?.trim() || name.trim().length < 2) {
    throw new CustomerServiceError(
      "Customer name must contain at least 2 characters.",
    );
  }

  if (!phone?.trim()) {
    throw new CustomerServiceError("Customer phone number is required.");
  }

  if (!validateBuyerType(buyerType)) {
    throw new CustomerServiceError("Invalid customer category.");
  }

  const resolvedPriceProfileId = await resolvePriceProfile(
    businessId,
    buyerType,
    priceProfileId,
  );

  try {
    const customer = await CustomerModel.create({
      businessId,
      name: name.trim(),
      phone: phone.trim(),
      buyerType,
      priceProfileId: resolvedPriceProfileId,
    });

    return customer;
  } catch (error) {
    handleDuplicatePhoneError(error);
  }
};

/**
 * Gets customers with search, filters, pagination,
 * summary cards and Figma list information.
 */
export const getCustomersService = async (input: GetCustomersInput) => {
  const { businessId, search, filter = "all" } = input;

  if (!isValidObjectId(businessId)) {
    throw new CustomerServiceError("Invalid business ID.");
  }

  const { page, limit, skip } = validatePagination(input.page, input.limit);

  const query: Record<string, unknown> = {
    businessId,
  };

  if (search?.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), "i");

    query.$or = [{ name: searchRegex }, { phone: searchRegex }];
  }

  if (filter === "bulk") {
    query.buyerType = "bulk_importer";
  } else if (filter === "semi_wholesale") {
    query.buyerType = "semi_wholesale";
  } else if (filter === "owing") {
    const owingCustomerIds = await InvoiceModel.distinct("customerId", {
      businessId,
      status: "open",
      outstandingKobo: { $gt: 0 },
      customerId: { $ne: null },
    });

    query._id = { $in: owingCustomerIds };
  } else if (filter !== "all") {
    throw new CustomerServiceError("Invalid customer filter.");
  }

  const [customers, total, summary] = await Promise.all([
    CustomerModel.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit),

    CustomerModel.countDocuments(query),

    getCustomerSummary(businessId),
  ]);

  const enrichedCustomers = await enrichCustomerList(customers, businessId);

  return {
    customers: enrichedCustomers,
    summary,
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
 * Gets one customer and their invoice history.
 */
export const getCustomerDetailsService = async (
  input: GetCustomerDetailsInput,
) => {
  const { businessId, customerId } = input;

  if (!isValidObjectId(businessId) || !isValidObjectId(customerId)) {
    throw new CustomerServiceError("Invalid business or customer ID.");
  }

  const { page, limit, skip } = validatePagination(input.page, input.limit);

  const customer = await CustomerModel.findOne({
    _id: customerId,
    businessId,
  });

  if (!customer) {
    throw new CustomerServiceError("Customer not found.", 404);
  }

  const invoiceQuery = {
    businessId,
    customerId: customer._id,
  };

  const [invoices, totalInvoices, outstandingInvoices] = await Promise.all([
    InvoiceModel.find(invoiceQuery)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),

    InvoiceModel.countDocuments(invoiceQuery),

    InvoiceModel.find({
      ...invoiceQuery,
      status: "open",
      outstandingKobo: { $gt: 0 },
    }).select("outstandingKobo"),
  ]);

  const totalOutstandingKobo = outstandingInvoices.reduce(
    (total, invoice) => total + invoice.outstandingKobo,
    0,
  );

  return {
    customer,
    invoices,
    summary: {
      totalInvoices,
      outstandingInvoices: outstandingInvoices.length,
      totalOutstandingKobo,
    },
    pagination: {
      total: totalInvoices,
      page,
      limit,
      totalPages: Math.ceil(totalInvoices / limit),
      hasNextPage: page * limit < totalInvoices,
      hasPreviousPage: page > 1,
    },
  };
};

/**
 * Updates an existing customer.
 */
export const updateCustomerService = async (input: UpdateCustomerInput) => {
  const { businessId, customerId, name, phone, buyerType, priceProfileId } =
    input;

  if (!isValidObjectId(businessId) || !isValidObjectId(customerId)) {
    throw new CustomerServiceError("Invalid business or customer ID.");
  }

  const customer = await CustomerModel.findOne({
    _id: customerId,
    businessId,
  });

  if (!customer) {
    throw new CustomerServiceError("Customer not found.", 404);
  }

  if (name !== undefined) {
    if (!name.trim() || name.trim().length < 2) {
      throw new CustomerServiceError(
        "Customer name must contain at least 2 characters.",
      );
    }

    customer.name = name.trim();
  }

  if (phone !== undefined) {
    if (!phone.trim()) {
      throw new CustomerServiceError("Customer phone number is required.");
    }

    customer.phone = phone.trim();
  }

  if (buyerType !== undefined) {
    if (!validateBuyerType(buyerType)) {
      throw new CustomerServiceError("Invalid customer category.");
    }

    customer.buyerType = buyerType;
  }

  if (buyerType !== undefined || priceProfileId !== undefined) {
    customer.priceProfileId = await resolvePriceProfile(
      businessId,
      customer.buyerType,
      priceProfileId,
    );
  }

  try {
    await customer.save();
    return customer;
  } catch (error) {
    handleDuplicatePhoneError(error);
  }
};

/**
 * Deletes a customer only when no invoices reference them.
 */
export const deleteCustomerService = async (input: DeleteCustomerInput) => {
  const { businessId, customerId } = input;

  if (!isValidObjectId(businessId) || !isValidObjectId(customerId)) {
    throw new CustomerServiceError("Invalid business or customer ID.");
  }

  const customer = await CustomerModel.findOne({
    _id: customerId,
    businessId,
  });

  if (!customer) {
    throw new CustomerServiceError("Customer not found.", 404);
  }

  const hasInvoices = await InvoiceModel.exists({
    businessId,
    customerId: customer._id,
  });

  if (hasInvoices) {
    throw new CustomerServiceError(
      "This customer has invoice records and cannot be deleted.",
      409,
    );
  }

  await customer.deleteOne();

  return {
    message: "Customer deleted successfully.",
  };
};
