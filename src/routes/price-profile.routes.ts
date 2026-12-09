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
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updatePriceProfileSchema } from "../validators/price-profile.validator.js";

const router = Router();

// Login and an active business are required. The gate lets reads through
// and blocks writes once the owner's subscription has ended.

router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/", getPriceProfilesController);
router.get("/:profileId", getPriceProfileByIdController);
router.put(
  "/:profileId",
  validate(updatePriceProfileSchema),
  updatePriceProfileController,
);

export default router;
