import type { Request } from "express";
import mongoose from "mongoose";
import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  getPriceProfilesService,
  getPriceProfileByIdService,
  updatePriceProfileService,
} from "../services/price-profile.service.js";
import {
  getPriceProfilesSchema,
  updatePriceProfileSchema,
} from "../validators/price-profile.validator.js";

// Defines the authenticated request fields required by these controllers.
type AuthenticatedRequest = Request & { user: { businessId: string } };

// Retrieves all standard price profiles belonging to the authenticated business.
export const getPriceProfilesController = tryCatchFn(async (req, res) => {
  const businessId = (req as AuthenticatedRequest).user.businessId;
  if (!mongoose.Types.ObjectId.isValid(businessId))
    return sendErrorResponse(res, 400, "Invalid business ID");
  const validation = getPriceProfilesSchema.safeParse(req.query);
  if (!validation.success)
    return sendErrorResponse(
      res,
      400,
      "Invalid price profile query parameters",
      validation.error.flatten().fieldErrors,
    );
  const result = await getPriceProfilesService(
    new mongoose.Types.ObjectId(businessId),
    validation.data,
  );
  if (!result.success)
    return sendErrorResponse(res, result.status, result.message);
  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Price profiles retrieved successfully",
    body: { profiles: result.profiles, pagination: result.pagination },
  });
});

// Retrieves one price profile belonging to the authenticated business.
export const getPriceProfileByIdController = tryCatchFn(async (req, res) => {
  const businessId = (req as AuthenticatedRequest).user.businessId;
  const profileId = Array.isArray(req.params.profileId)
    ? req.params.profileId[0]
    : req.params.profileId;
  if (!mongoose.Types.ObjectId.isValid(businessId))
    return sendErrorResponse(res, 400, "Invalid business ID");
  const result = await getPriceProfileByIdService(
    profileId,
    new mongoose.Types.ObjectId(businessId),
  );
  if (!result.success)
    return sendErrorResponse(res, result.status, result.message);
  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Price profile retrieved successfully",
    body: { profile: result.profile },
  });
});

// Updates editable fields on a price profile owned by the authenticated business.
export const updatePriceProfileController = tryCatchFn(async (req, res) => {
  const businessId = (req as AuthenticatedRequest).user.businessId;
  const profileId = Array.isArray(req.params.profileId)
    ? req.params.profileId[0]
    : req.params.profileId;
  if (!mongoose.Types.ObjectId.isValid(businessId))
    return sendErrorResponse(res, 400, "Invalid business ID");
  const validation = updatePriceProfileSchema.safeParse(req.body);
  if (!validation.success)
    return sendErrorResponse(
      res,
      400,
      "Invalid price profile update data",
      validation.error.flatten().fieldErrors,
    );
  const result = await updatePriceProfileService(
    profileId,
    new mongoose.Types.ObjectId(businessId),
    validation.data,
  );
  if (!result.success)
    return sendErrorResponse(res, result.status, result.message);
  return sendSuccessResponse(res, 200, {
    success: true,
    message: result.message,
    body: { profile: result.profile },
  });
});
