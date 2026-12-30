import { z } from "zod";

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format.");

const amountKoboSchema = z
  .number()
  .int("Amount must be a whole number.")
  .positive("Amount must be greater than zero.")
  .max(Number.MAX_SAFE_INTEGER, "Amount is too large.");

const referenceSchema = z
  .string()
  .trim()
  .min(1, "Payment reference is required.")
  .max(100, "Payment reference is too long.");

export const recordCustomerPaymentSchema = z
  .object({
    invoiceId: objectIdSchema,
    amountKobo: amountKoboSchema,
    method: z.enum(["cash", "pos"], {
      message: "Payment method must be cash or pos.",
    }),
  })
  .strict();

export const initializeCustomerTransferPaymentSchema = z
  .object({
    amountKobo: amountKoboSchema,
    customerEmail: z
      .string()
      .trim()
      .email("A valid email address is required.")
      .max(254, "Email address is too long."),
  })
  .strict();

export const confirmCustomerTransferPaymentSchema = z
  .object({
    reference: referenceSchema,
  })
  .strict();

/**
 * Customer payment history pagination.
 * Query parameters arrive as strings, so they are converted to numbers.
 */
export const customerPaymentHistoryQuerySchema = z
  .object({
    page: z
      .string()
      .optional()
      .default("1")
      .transform(Number)
      .pipe(z.number().int().positive()),

    limit: z
      .string()
      .optional()
      .default("10")
      .transform(Number)
      .pipe(z.number().int().min(1).max(100)),
  })
  .strict();
