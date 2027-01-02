import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  deleteBusinessLogoService,
  uploadBusinessLogoService,
} from "../services/businessLogo.service.js";

export const uploadBusinessLogoController = tryCatchFn(async (req, res) => {
  const result = await uploadBusinessLogoService(
    req.user!._id,
    req.user!.businessId,
    req.file,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: {
      logoUrl: result.logoUrl,
      ...(result.cleanupWarning
        ? { cleanupWarning: result.cleanupWarning }
        : {}),
    },
  });
});

export const deleteBusinessLogoController = tryCatchFn(async (req, res) => {
  const result = await deleteBusinessLogoService(
    req.user!._id,
    req.user!.businessId,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: {},
  });
});
