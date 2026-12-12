import { z } from "zod";
import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import { STOCK_TRANSFER_STATUSES } from "../models/stockTransfer.model.js";
import {
  getStockTransferDetailService,
  listStockTransfersService,
} from "../services/stockTransferRead.service.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

// Express 5 makes req.query read-only, so the query is checked here, not in validate()
const listQuerySchema = z.object({
  status: z.enum(STOCK_TRANSFER_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// Same shape as the validate() middleware: details: [{ field, message }]
const toDetails = (error: z.ZodError) =>
  error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

export const listStockTransfersController = tryCatchFn(async (req, res) => {
  const query = listQuerySchema.safeParse(req.query);

  if (!query.success) {
    return sendErrorResponse(
      res,
      400,
      "Validation failed",
      toDetails(query.error),
    );
  }

  const data = await listStockTransfersService(
    req.user!.businessId,
    query.data,
  );

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Your stock transfers",
    body: data,
  });
});

export const getStockTransferDetailController = tryCatchFn(async (req, res) => {
  const transferId = String(req.params.transferId);

  if (!OBJECT_ID.test(transferId)) {
    return sendErrorResponse(res, 404, "Stock transfer not found.");
  }

  const result = await getStockTransferDetailService(
    req.user!.businessId,
    transferId,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Stock transfer details",
    body: result.data,
  });
});
