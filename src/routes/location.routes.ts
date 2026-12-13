import { Router } from "express";
import {
  verifySession,
  requireBusiness,
} from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { locationStep2Schema } from "../validators/onboarding.validator.js";
import {
  createLocationController,
  getLocationDetailController,
  listLocationsController,
} from "../controllers/location.controller.js";
import { setDefaultLocationController } from "../controllers/locationDefault.controller.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";

const router = Router();

// Login and an active business are required.
// The gate lets reads through and blocks writes once the owner's subscription has ended.

router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/", listLocationsController);
router.get("/:locationId", getLocationDetailController);

// Create an additional location
router.post("/", validate(locationStep2Schema), createLocationController);

// Make a location the business's default
router.put("/:locationId/default", setDefaultLocationController);

export default router;
