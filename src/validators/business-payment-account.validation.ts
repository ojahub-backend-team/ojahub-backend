import { z } from "zod";

/**
 * Validates the bank details submitted by a business owner.
 *
 * Nigerian bank account numbers contain exactly 10 digits.
 */
export const businessBankAccountSchema = z
  .object({
    accountNumber: z
      .string()
      .trim()
      .regex(/^\d{10}$/, "Account number must contain exactly 10 digits."),

    bankCode: z
      .string()
      .trim()
      .min(1, "Please select a bank.")
      .max(20, "Invalid bank code."),
  })
  .strict();

/**
 * Used when verifying a bank account before registration.
 */
export const verifyBusinessBankAccountSchema = businessBankAccountSchema;

/**
 * Used when registering a business payment account.
 */
export const createBusinessPaymentAccountSchema = businessBankAccountSchema;

/**
 * Used when updating an existing business payment account.
 */
export const updateBusinessPaymentAccountSchema = businessBankAccountSchema;
