import { z } from "zod";

const objectIdSchema = z
  .string()
  .regex(/^[\da-f]{24}$/i, "Invalid ID")
  .transform((value) => value.toLowerCase());

const phoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required")
  .transform((value) => value.replace(/[\s().-]/g, ""))
  .pipe(
    z
      .string()
      .regex(/^\+?\d{7,15}$/, "Enter a valid phone number"),
  );

// Validation for creating a customer
export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Customer name is required")
    .max(100),

  phone: phoneSchema,

  email: z
    .string()
    .trim()
    .max(254)
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),

  address: z
    .string()
    .trim()
    .max(500)
    .optional(),
});

// Validation for updating a customer
export const updateCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Customer name cannot be empty")
    .max(100)
    .optional(),

  phone: phoneSchema.optional(),

  email: z
    .string()
    .trim()
    .max(254)
    .email("Invalid email address")
    .optional()
    .or(z.literal("")),

  address: z
    .string()
    .trim()
    .max(500)
    .optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one field to update",
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const customerListQuerySchema = paginationQuerySchema.extend({
  includeInactive: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  productId: objectIdSchema.optional(),
});

const saleItemSchema = z.object({
  productId: objectIdSchema,
  quantity: z.number().int().min(1).max(10_000_000),
});

export const createCustomerSaleSchema = z.object({
  locationId: objectIdSchema,
  items: z
    .array(saleItemSchema)
    .min(1, "Add at least one product")
    .max(50, "A sale can contain at most 50 products")
    .superRefine((items, context) => {
      const productIds = new Set<string>();
      items.forEach((item, index) => {
        if (productIds.has(item.productId)) {
          context.addIssue({
            code: "custom",
            path: [index, "productId"],
            message: "A product can only appear once per sale",
          });
        }
        productIds.add(item.productId);
      });
    }),
  amountPaidKobo: z
    .number()
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER)
    .default(0),
  note: z.string().trim().max(500).optional(),
});

export const recordCustomerPaymentSchema = z.object({
  amountKobo: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  note: z.string().trim().max(500).optional(),
});