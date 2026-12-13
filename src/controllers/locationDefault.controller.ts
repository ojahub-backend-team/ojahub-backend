import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import { setDefaultLocationService } from "../services/locationManage.service.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const setDefaultLocationController = tryCatchFn(async (req, res) => {
  const locationId = String(req.params.locationId);

  if (!OBJECT_ID.test(locationId)) {
    return sendErrorResponse(res, 404, "Location not found");
  }

  const result = await setDefaultLocationService(
    req.user!.businessId,
    locationId,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: { location: result.location },
  });
});
