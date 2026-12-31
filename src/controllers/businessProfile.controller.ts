import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  getBusinessProfileService,
  updateBusinessProfileService,
} from "../services/businessProfile.service.js";

export const getBusinessProfileController = tryCatchFn(async (req, res) => {
  const result = await getBusinessProfileService(
    req.user!._id,
    req.user!.businessId,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: { profile: result.profile },
  });
});

export const updateBusinessProfileController = tryCatchFn(async (req, res) => {
  const result = await updateBusinessProfileService(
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
    body: { Profile: result.profile },
  });
});
