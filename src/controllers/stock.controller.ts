import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import { adjustStockService } from "../services/stockAdjust.service.js";

export const adjustStockController = tryCatchFn(async (req, res) => {
  const result = await adjustStockService(
    req.user!._id,
    req.user!.businessId,
    req.body,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: result.data,
  });
});
