import mongoose from "mongoose";
import ProductModel, { type IProduct } from "../models/product.model.js";
import PriceProfileModel, {
  type PricingProfileCode,
} from "../models/price-profile.model.js";
import LocationModel from "../models/location.model.js";
import StockLevelModel from "../models/stockLevel.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import session from "express-session";

// One price row: which customer profile, from how many units, at what price (kobo)
type ProductPriceInput = {
  priceProfileId: string;
  minQuantity?: number;
  priceKobo: number;
};

// Data required when creating a product.
type CreateProductData = {
  name: string;
  description?: string;
  category?: string;
  sku?: string;
  unit: string;
  prices: ProductPriceInput[];
  openingStock?: { locationId: string; quantity: number }[];
};

// Plain product data returned by product queries.
type ProductRecord = Pick<
  IProduct,
  | "_id"
  | "businessId"
  | "name"
  | "description"
  | "category"
  | "sku"
  | "unit"
  | "prices"
  | "image"
  | "createdAt"
  | "updatedAt"
>;

// Possible errors returned by a service.
type ServiceError = {
  success: false;
  status: number;
  message: string;
};

// Result returned when creating a product.
type CreateProductResult =
  | {
      success: true;
      product: ProductRecord;
      message: string;
      stock: { locationId: string; quantity: number }[];
    }
  | ServiceError;

// Price row saved on the product.
// maxQuantity and discountPercentage are kept only because the model still has them:
// maxQuantity is always null and discountPercentage always 0. The frontend should ignore both.
type PreparedProductPrice = {
  priceProfileId: mongoose.Types.ObjectId;
  minQuantity: number;
  maxQuantity: null;
  discountPercentage: number;
  priceKobo: number;
};

// Describes the selected fields returned by the price profile query.
type ValidPriceProfile = {
  _id: mongoose.Types.ObjectId;
  code: PricingProfileCode;
};

// Validates a business ID and converts it into a MongoDB ObjectId.
const getBusinessObjectId = (
  businessId: string,
): mongoose.Types.ObjectId | null => {
  if (!mongoose.Types.ObjectId.isValid(businessId)) {
    return null;
  }

  return new mongoose.Types.ObjectId(businessId);
};

// Validate and prepare a product's prices.
// Rules: the customer's profile sets the price, quantity breaks sit inside each profile,
// Retail must have a price from 1 unit, and a bigger quantity may not cost more.
const validateProductPrices = async (
  prices: CreateProductData["prices"],
  businessId: mongoose.Types.ObjectId,
): Promise<
  | {
      success: true;
      prices: PreparedProductPrice[];
    }
  | ServiceError
> => {
  if (!Array.isArray(prices) || prices.length === 0) {
    return {
      success: false,
      status: 400,
      message: "At least one product price is required",
    };
  }

  const rows: PreparedProductPrice[] = [];

  for (const price of prices) {
    if (!mongoose.Types.ObjectId.isValid(price.priceProfileId)) {
      return {
        success: false,
        status: 400,
        message: "Invalid price profile ID",
      };
    }

    const minQuantity = price.minQuantity ?? 1;

    if (!Number.isInteger(minQuantity) || minQuantity < 1) {
      return {
        success: false,
        status: 400,
        message: "Minimum quantity must be a positive whole number",
      };
    }

    if (!Number.isSafeInteger(price.priceKobo) || price.priceKobo < 0) {
      return {
        success: false,
        status: 400,
        message: "Selling price must be a non-negative whole number in kobo",
      };
    }

    rows.push({
      priceProfileId: new mongoose.Types.ObjectId(price.priceProfileId),
      minQuantity,
      maxQuantity: null,
      discountPercentage: 0,
      priceKobo: price.priceKobo,
    });
  }

  // No two rows for the same profile and the same minimum quantity.
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.priceProfileId.toString()}:${row.minQuantity}`;
    if (seen.has(key)) {
      return {
        success: false,
        status: 400,
        message: "Two prices have the same price profile and minimum quantity",
      };
    }
    seen.add(key);
  }

  // Every profile must exist and belong to this business.
  const profileIds = [
    ...new Set(rows.map((row) => row.priceProfileId.toString())),
  ];

  const validProfiles: ValidPriceProfile[] = await PriceProfileModel.find({
    _id: { $in: profileIds.map((id) => new mongoose.Types.ObjectId(id)) },
    businessId,
  })
    .select("_id code")
    .lean();

  if (validProfiles.length !== profileIds.length) {
    return {
      success: false,
      status: 400,
      message: "One or more price profiles do not belong to this business",
    };
  }

  const profileCodes = new Map<string, PricingProfileCode>(
    validProfiles.map((profile): [string, PricingProfileCode] => [
      profile._id.toString(),
      profile.code,
    ]),
  );

  // Retail must have a price from 1 unit: it is the fallback for every other profile.
  const hasRetailFromOne = rows.some(
    (row) =>
      profileCodes.get(row.priceProfileId.toString()) === "retail" &&
      row.minQuantity === 1,
  );

  if (!hasRetailFromOne) {
    return {
      success: false,
      status: 400,
      message: "A Retail price for 1 unit is required",
    };
  }

  // Inside one profile, a bigger quantity must not cost more than a smaller one.
  const byProfile = new Map<string, PreparedProductPrice[]>();
  for (const row of rows) {
    const key = row.priceProfileId.toString();
    const group = byProfile.get(key) ?? [];
    group.push(row);
    byProfile.set(key, group);
  }

  for (const group of byProfile.values()) {
    group.sort((a, b) => a.minQuantity - b.minQuantity);
    for (let i = 1; i < group.length; i++) {
      if (group[i].priceKobo > group[i - 1].priceKobo) {
        return {
          success: false,
          status: 400,
          message:
            "For the same price profile, a larger quantity cannot cost more than a smaller one",
        };
      }
    }
  }

  rows.sort((a, b) => a.minQuantity - b.minQuantity);

  return {
    success: true,
    prices: rows,
  };
};

// Create a new product for a business, with its opening stock, in one transaction.
export const createProductService = async (
  formData: CreateProductData,
  businessId: string,
  userId: string,
): Promise<CreateProductResult> => {
  const businessObjectId = getBusinessObjectId(businessId);

  if (!businessObjectId || !mongoose.Types.ObjectId.isValid(userId)) {
    return {
      success: false,
      status: 400,
      message: "Invalid business or user ID",
    };
  }

  const { name, description, category, sku, unit, prices, openingStock } =
    formData;

  const priceValidation = await validateProductPrices(prices, businessObjectId);

  if (!priceValidation.success) {
    return priceValidation;
  }

  // Check whether another active product in this business already uses this SKU.
  if (sku) {
    const existingProduct = await ProductModel.findOne({
      businessId: businessObjectId,
      sku,
      isActive: true,
    }).lean();

    if (existingProduct) {
      return {
        success: false,
        status: 409,
        message: "A product with this SKU already exists",
      };
    }
  }

  // Rows with quantity 0 are skipped: they would create empty stock rows.
  const stockRows = (openingStock ?? []).filter((row) => row.quantity > 0);

  if (stockRows.length > 0) {
    const locationIds = stockRows.map(
      (row) => new mongoose.Types.ObjectId(row.locationId),
    );

    if (new Set(locationIds.map(String)).size !== locationIds.length) {
      return {
        success: false,
        status: 400,
        message: "A location can only appear once in the opening stock",
      };
    }

    const foundLocations = await LocationModel.countDocuments({
      _id: { $in: locationIds },
      businessId: businessObjectId,
      isActive: true,
    });

    if (foundLocations !== locationIds.length) {
      return {
        success: false,
        status: 400,
        message: "One or more locations were not found in this business",
      };
    }
  }

  // The product, its stock rows and its opening movements are saved together or not at all.
  const session = await mongoose.startSession();

  try {
    let created: ProductRecord | undefined;

    await session.withTransaction(async () => {
      const [product] = await ProductModel.create(
        [
          {
            businessId: businessObjectId,
            name,
            description,
            category,
            sku,
            unit,
            prices: priceValidation.prices,
            image: null,
          },
        ],
        { session },
      );

      if (stockRows.length > 0) {
        await StockLevelModel.insertMany(
          stockRows.map((row) => ({
            businessId: businessObjectId,
            productId: product._id,
            locationId: new mongoose.Types.ObjectId(row.locationId),
            quantity: row.quantity,
          })),
          { session },
        );

        await StockMovementModel.insertMany(
          stockRows.map((row) => ({
            businessId: businessObjectId,
            productId: product._id,
            locationId: new mongoose.Types.ObjectId(row.locationId),
            type: "opening",
            quantityChange: row.quantity,
            balanceAfter: row.quantity,
            createdBy: new mongoose.Types.ObjectId(userId),
          })),
          { session },
        );
      }

      created = product;
    });

    if (!created) {
      return {
        success: false,
        status: 500,
        message: "Product could not be created",
      };
    }

    return {
      success: true,
      product: created,
      stock: stockRows.map((row) => ({
        locationId: row.locationId,
        quantity: row.quantity,
      })),
      message: "Product created successfully",
    };
  } finally {
    await session.endSession();
  }
};

 

// Options for retrieving products.
type GetProductsOptions = {
  search?: string;
  category?: string;
  page?: number;
  limit?: number;
};

// Result returned when retrieving products.
type GetProductsResult =
  | {
      success: true;
      products: ProductRecord[];
      pagination: {
        totalProducts: number;
        currentPage: number;
        totalPages: number;
        pageSize: number;
      };
    }
  | ServiceError;

// Retrieve all active products belonging to one business.
export const getProductsService = async (
  businessId: string,
  options: GetProductsOptions,
): Promise<GetProductsResult> => {
  const businessObjectId = getBusinessObjectId(businessId);

  if (!businessObjectId) {
    return {
      success: false,
      status: 400,
      message: "Invalid business ID",
    };
  }

  const page = options.page ?? 1;
  const limit = options.limit ?? 10;
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = {
    businessId: businessObjectId,
    isActive: true,
  };

  if (options.category) {
    filter.category = options.category;
  }

  if (options.search?.trim()) {
    const escapedSearch = options.search
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    filter.$or = [
      { name: { $regex: escapedSearch, $options: "i" } },
      { sku: { $regex: escapedSearch, $options: "i" } },
    ];
  }

  const [products, totalProducts] = await Promise.all([
    ProductModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),

    ProductModel.countDocuments(filter),
  ]);

  return {
    success: true,
    products,
    pagination: {
      totalProducts,
      currentPage: page,
      totalPages: Math.ceil(totalProducts / limit),
      pageSize: limit,
    },
  };
};

// Result returned when retrieving one product.
type GetProductByIdResult =
  | {
      success: true;
      product: ProductRecord;
    }
  | ServiceError;

// Retrieve one active product belonging to a specific business.
export const getProductByIdService = async (
  productId: string,
  businessId: string,
): Promise<GetProductByIdResult> => {
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return {
      success: false,
      status: 400,
      message: "Invalid product ID",
    };
  }

  const businessObjectId = getBusinessObjectId(businessId);

  if (!businessObjectId) {
    return {
      success: false,
      status: 400,
      message: "Invalid business ID",
    };
  }

  const product = await ProductModel.findOne({
    _id: new mongoose.Types.ObjectId(productId),
    businessId: businessObjectId,
    isActive: true,
  }).lean();

  if (!product) {
    return {
      success: false,
      status: 404,
      message: "Product not found",
    };
  }

  return {
    success: true,
    product,
  };
};

// Data allowed when updating a product.
type UpdateProductData = Partial<Omit<CreateProductData, "openingStock">>;

// Result returned when updating a product.
type UpdateProductResult =
  | {
      success: true;
      product: ProductRecord;
      message: string;
    }
  | ServiceError;

// Update an active product belonging to a specific business.
export const updateProductService = async (
  productId: string,
  businessId: string,
  formData: UpdateProductData,
): Promise<UpdateProductResult> => {
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return {
      success: false,
      status: 400,
      message: "Invalid product ID",
    };
  }

  const businessObjectId = getBusinessObjectId(businessId);

  if (!businessObjectId) {
    return {
      success: false,
      status: 400,
      message: "Invalid business ID",
    };
  }

  const productObjectId = new mongoose.Types.ObjectId(productId);

  const existingProduct = await ProductModel.findOne({
    _id: productObjectId,
    businessId: businessObjectId,
    isActive: true,
  }).lean();

  if (!existingProduct) {
    return {
      success: false,
      status: 404,
      message: "Product not found",
    };
  }

  // Check for duplicate SKU if the SKU is being changed.
  if (formData.sku) {
    const duplicateSku = await ProductModel.findOne({
      businessId: businessObjectId,
      sku: formData.sku,
      isActive: true,
      _id: { $ne: productObjectId },
    }).lean();

    if (duplicateSku) {
      return {
        success: false,
        status: 409,
        message: "A product with this SKU already exists",
      };
    }
  }

  const updateData: Record<string, unknown> = {
    ...formData,
  };

  // Validate and prepare prices only when they are included.
  if (formData.prices !== undefined) {
    const priceValidation = await validateProductPrices(
      formData.prices,
      businessObjectId,
    );

    if (!priceValidation.success) {
      return priceValidation;
    }

    updateData.prices = priceValidation.prices;
  }

  const updatedProduct = await ProductModel.findOneAndUpdate(
    {
      _id: productObjectId,
      businessId: businessObjectId,
      isActive: true,
    },
    {
      $set: updateData,
    },
    {
      new: true,
      runValidators: true,
    },
  ).lean();

  if (!updatedProduct) {
    return {
      success: false,
      status: 404,
      message: "Product not found",
    };
  }

  return {
    success: true,
    product: updatedProduct,
    message: "Product updated successfully",
  };
};

// Result returned when deleting a product.
type DeleteProductResult =
  | {
      success: true;
      message: string;
      image: {
        url: string;
        publicId: string;
      } | null;
    }
  | ServiceError;

// "Delete" a product: it is marked inactive and hidden, never erased,
// so its stock, movements and transfers keep pointing at a real product.
export const deleteProductService = async (
  productId: string,
  businessId: string,
): Promise<DeleteProductResult> => {
  if (!mongoose.Types.ObjectId.isValid(productId)) {
    return {
      success: false,
      status: 400,
      message: "Invalid product ID",
    };
  }

  const businessObjectId = getBusinessObjectId(businessId);

  if (!businessObjectId) {
    return {
      success: false,
      status: 400,
      message: "Invalid business ID",
    };
  }

  // new: false returns the product as it was before the change,
  // so we still know which image to remove from Cloudinary.
  const previous = await ProductModel.findOneAndUpdate(
    {
      _id: new mongoose.Types.ObjectId(productId),
      businessId: businessObjectId,
      isActive: true,
    },
    { $set: { isActive: false, image: null } },
    { new: false },
  ).lean();

  if (!previous) {
    return {
      success: false,
      status: 404,
      message: "Product not found",
    };
  }

  return {
    success: true,
    message: "Product deleted successfully",
    image: previous.image ?? null,
  };
};
