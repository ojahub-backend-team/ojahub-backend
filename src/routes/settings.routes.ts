import { Router } from "express";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updateBusinessProfileSchema } from "../validators/settings.validator.js";
import {
  getBusinessProfileController,
  updateBusinessProfileController,
} from "../controllers/businessProfile.controller.js";

const router = Router();

// Reads always work; edits are blocked when the subscription has ended
router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/business", getBusinessProfileController);
router.put(
  "/business",
  validate(updateBusinessProfileSchema),
  updateBusinessProfileController,
);

export default router;
