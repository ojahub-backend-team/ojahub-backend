import { z } from "zod";

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid ID.");

const buyerTypeSchema = z.enum(["retail", "semi_wholesale", "bulk_importer"]);

export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Customer name must contain at least 2 characters.")
    .max(100),

  phone: z.string().trim().min(1, "Customer phone number is required.").max(20),

  buyerType: buyerTypeSchema,

  priceProfileId: objectIdSchema.nullable().optional(),
});

export const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),

    phone: z.string().trim().min(1).max(20).optional(),

    buyerType: buyerTypeSchema.optional(),

    priceProfileId: objectIdSchema.nullable().optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "Provide at least one field to update.",
  );

export const customerIdSchema = z.object({
  customerId: objectIdSchema,
});

export const customerListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),

  limit: z.coerce.number().int().min(1).max(100).default(10),

  search: z.string().trim().optional(),

  filter: z.enum(["all", "owing", "bulk", "semi_wholesale"]).default("all"),
});

export const customerDetailsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),

  limit: z.coerce.number().int().min(1).max(100).default(10),
});
