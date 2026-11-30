import { Router } from "express";
import {
  getPriceProfilesController,
  getPriceProfileByIdController,
  updatePriceProfileController,
} from "../controllers/price-profile.controller.js";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updatePriceProfileSchema } from "../validators/price-profile.validator.js";

// Creates the price profile API router.
const router = Router();

// Requires an authenticated user with a completed business profile.
router.use(verifySession, requireBusiness);

// Retrieves the three standard price profiles for the business.
router.get("/", getPriceProfilesController);

// Retrieves one price profile by ID.
router.get("/:profileId", getPriceProfileByIdController);

// Updates the name, description or default discount of a profile.
router.put(
  "/:profileId",
  validate(updatePriceProfileSchema),
  updatePriceProfileController,
);

export default router;
