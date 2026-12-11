import { z } from "zod";
import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import { LOCATION_TYPES } from "../models/location.model.js";
import { createLocationService } from "../services/location.service.js";
import {
  getLocationDetailService,
  listLocationsService,
} from "../services/locationRead.service.js";

const OBJECT_ID = /^[a-f\d]{24}$/i;

// Express 5 makes req.query read-only, so the query is checked here, not in validate()
const listQuerySchema = z.object({
  type: z.enum(LOCATION_TYPES).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

const detailQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

// Same shape as the validate() middleware: details: [{ field, message }]
const toDetails = (error: z.ZodError) =>
  error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

export const createLocationController = tryCatchFn(async (req, res) => {
  const result = await createLocationService(req.user!.businessId, req.body);

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 201, {
    success: true,
    message: result.message,
    body: {
      location: result.location,
    },
  });
});

export const listLocationsController = tryCatchFn(async (req, res) => {
  const query = listQuerySchema.safeParse(req.query);

  if (!query.success) {
    return sendErrorResponse(
      res,
      400,
      "Validation failed",
      toDetails(query.error),
    );
  }

  const locations = await listLocationsService(
    req.user!.businessId,
    query.data,
  );

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Your locations",
    body: { locations },
  });
});

export const getLocationDetailController = tryCatchFn(async (req, res) => {
  const locationId = String(req.params.locationId);

  if (!OBJECT_ID.test(locationId)) {
    return sendErrorResponse(res, 404, "Location not found");
  }

  const query = detailQuerySchema.safeParse(req.query);

  if (!query.success) {
    return sendErrorResponse(
      res,
      400,
      "Validation failed",
      toDetails(query.error),
    );
  }

  const result = await getLocationDetailService(
    req.user!.businessId,
    locationId,
    query.data,
  );

  if (!result.success) {
    return sendErrorResponse(res, result.status, result.message);
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Location details",
    body: result.data,
  });
});
