import { object, z } from "zod";
import { PRODUCT_CATEGORIES } from "../models/product.model.js";

// Validates a MongoDB ID.
const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid price profile ID");

// One price row: the customer profile, the minimum quantity and the price in kobo.
// Any other field (for example maxQuantity or discountPercentage) is ignored.
const productPriceSchema = z.object({
  priceProfileId: objectIdSchema,
  minQuantity: z.number().int().min(1).default(1),
  priceKobo: z.number().int().min(0),
});

// All prices of a product: at least one, and no repeated profile and minimum quantity.
const productPricesSchema = z
  .array(productPriceSchema)
  .min(1, "Add at least one product price")
  .superRefine((prices, ctx) => {
    const keys = prices.map(
      (price) => `${price.priceProfileId.toLowerCase()}:${price.minQuantity}`,
    );
    if (new Set(keys).size !== keys.length) {
      ctx.addIssue({
        code: "custom",
        message: "Two prices have the same price profile and minimum quantity",
      });
    }
  });

// Opening stock: how many units are in each location when the product is created
const openingStockSchema = z
  .array(
    z.object({
      locationId: objectIdSchema,
      quantity: z.number().int().min(0),
    }),
  )
  .max(50)
  .superRefine((rows, ctx) => {
    const ids = rows.map((row) => row.locationId.toLowerCase());
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: "custom",
        message: "A location can only appear once in the opening stock",
      });
    }
  });

// Validates the data required to create a product.
export const createProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(PRODUCT_CATEGORIES),
  sku: z.string().trim().max(50).optional(),
  unit: z.string().trim().min(1).max(50),
  prices: productPricesSchema,
  openingStock: openingStockSchema.optional(),
});

// Validates partial product updates.
export const updateProductSchema = createProductSchema
  .omit({ openingStock: true })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });

// Validates product search and pagination parameters.
export const getProductsSchema = z.object({
  search: z.string().trim().optional(),
  category: z.enum(PRODUCT_CATEGORIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
});
