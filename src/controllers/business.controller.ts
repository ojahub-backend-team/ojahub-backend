import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  createBusinessService,
  listBusinessService,
  switchBusinessService,
} from "../services/businessManagement.service.js";
import { setBusinessOnAllSessions } from "../utils/sessionBusiness.js";
import { updateSessionBusiness } from "../utils/startSession.js";

export const listBusinessesController = tryCatchFn(async (req, res) => {
  const result = await listBusinessService(req.user!._id);

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Your businesses",
    body: result.data,
  });
});

export const createBusinessController = tryCatchFn(async (req, res) => {
  const result = await createBusinessService(req.user!._id, req.body);

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  //Every device of this user follows the new active business
  await setBusinessOnAllSessions(req.user!._id, result.business._id);
  await updateSessionBusiness(req, result.business._id);

  return sendSuccessResponse(res, 201, {
    success: true,
    message: result.message,
    body: {
      business: result.business,
      onboardingStep: result.onboardingStep,
    },
  });
});

export const switchBusinessController = tryCatchFn(async (req, res) => {
  const result = await switchBusinessService(
    req.user!._id,
    req.body.businessId,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  await setBusinessOnAllSessions(req.user!._id, result.business._id);
  await updateSessionBusiness(req, result.business._id);

  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: {
      business: result.business,
      onboardingStep: result.onboardingStep,
    },
  });
});
