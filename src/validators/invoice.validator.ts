import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const invoiceItemSchema = z.object({
  productId: objectIdSchema,
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .positive("Quantity must be greater than zero."),
});

const invoiceDetailsSchema = z.object({
  customerId: objectIdSchema,
  customerName: z
    .string()
    .trim()
    .min(1, "Customer name is required.")
    .max(100, "Customer name cannot exceed 100 characters."),
  customerPhone: z
    .string()
    .trim()
    .min(1, "Customer phone number is required.")
    .max(30, "Customer phone number cannot exceed 30 characters."),
  locationId: objectIdSchema,
  priceProfileId: objectIdSchema,
  items: z
    .array(invoiceItemSchema)
    .min(1, "An invoice must contain at least one item."),
});

/**
 * Used when reviewing an invoice before saving or sending.
 */
export const reviewInvoiceSchema = invoiceDetailsSchema;

/**
 * Used when saving a new invoice draft.
 */
export const createInvoiceDraftSchema = invoiceDetailsSchema;

/**
 * Used when validating the ID of an existing draft.
 */
export const updateInvoiceDraftParamsSchema = z.object({
  invoiceId: objectIdSchema,
});

/**
 * Used when editing an existing invoice draft.
 */
export const updateInvoiceDraftSchema = invoiceDetailsSchema;

/**
 * Used when creating and sending an invoice immediately.
 */
export const createInvoiceSchema = invoiceDetailsSchema;

/**
 * Used when sending an existing draft.
 */
export const sendInvoiceDraftSchema = z.object({
  invoiceId: objectIdSchema,
});

/**
 * Used when retrieving, resending, or reminding a customer about an invoice.
 */
export const getInvoiceByIdSchema = z.object({
  invoiceId: objectIdSchema,
});

/**
 * Invoice-list filters.
 */
export const getInvoicesSchema = z.object({
  filter: z.enum(["all", "waiting", "part_paid", "paid", "owing"]).optional(),
  status: z.enum(["draft", "open", "cancelled"]).optional(),
  search: z
    .string()
    .trim()
    .max(100, "Search cannot exceed 100 characters.")
    .optional(),
  page: z
    .string()
    .regex(/^[1-9]\d*$/, "Page must be a positive integer.")
    .optional(),
  limit: z
    .string()
    .regex(/^[1-9]\d*$/, "Limit must be a positive integer.")
    .optional(),
});
