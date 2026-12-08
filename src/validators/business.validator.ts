import { z } from "zod";

export const switchBusinessSchema = z.object({
  businessId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid business ID"),
});
