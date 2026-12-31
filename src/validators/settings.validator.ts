import { z } from "zod";
import { PRODUCT_CATEGORIES } from "../models/product.model.js";
import { normalizeNigerianPhone } from "./auth.validator.js";

//0801...., 234801.... and +234801... all becomes +234801...
const businessPhone = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeNigerianPhone(value);
    if (!normalized) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid Nigerian phone number",
      });
      return z.NEVER;
    }
    return normalized;
  });

// Send only the fields that changed. Any other field is refused.
export const updateBusinessProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    phone: businessPhone,
    businessLocation: z.string().trim().min(2).max(200),
    category: z.enum(PRODUCT_CATEGORIES),
  })
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });
