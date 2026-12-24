import { z } from "zod";
import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  getProductStockService,
  listStockService,
} from "../services/stockRead.service.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

// Express 5 makes req.query read-only, so the query is checked here, not in validate()
const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  locationId: z.string().regex(OBJECT_ID, "Invalid ID").optional(),
  lowStock: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Same shape as the validate() middleware: details: [{ field, message }]
const toDetails = (error: z.ZodError) =>
  error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

export const listStockController = tryCatchFn(async (req, res) => {
  const query = listQuerySchema.safeParse(req.query);

  if (!query.success) {
    return sendErrorResponse(
      res,
      400,
      "Validation failed",
      toDetails(query.error),
    );
  }

  const result = await listStockService(req.user!.businessId, query.data);

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Your stock",
    body: result.data,
  });
});

export const getProductStockController = tryCatchFn(async (req, res) => {
  const productId = String(req.params.productId);

  if (!OBJECT_ID.test(productId)) {
    return sendErrorResponse(res, 404, "Product not found");
  }

  const result = await getProductStockService(req.user!.businessId, productId);

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Product stock",
    body: result.data,
  });
});
