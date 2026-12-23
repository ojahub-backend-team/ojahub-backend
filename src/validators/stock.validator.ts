import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid ID");
const note = z.string().trim().max(300).optional();
const MAX_UNITS = 10_000_000;

// The "What happened?" choices on the Damaged tab
export const DAMAGE_REASONS = [
  "damaged",
  "stolen",
  "expired",
  "other",
] as const;

const base = { productId: objectId, locationId: objectId, note };

export const adjustStockSchema = z.discriminatedUnion("type", [
  // New stock: how many units arrived
  z.object({
    ...base,
    type: z.literal("new_stock"),
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .positive("Quantity must be greater than zero")
      .max(MAX_UNITS),
  }),
  // Fix count: the number counted on the shelf (the new total). Zero is allowed.
  z.object({
    ...base,
    type: z.literal("count_correction"),
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .min(0, "Quantity cannot be negative")
      .max(MAX_UNITS),
  }),
  // Damaged: how many units were lost, and why
  z.object({
    ...base,
    type: z.literal("damaged"),
    quantity: z
      .number()
      .int("Quantity must be a whole number")
      .positive("Quantity must be greater than zero")
      .max(MAX_UNITS),
    reason: z.enum(DAMAGE_REASONS),
  }),
]);

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
