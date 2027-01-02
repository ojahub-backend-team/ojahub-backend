import { Router } from "express";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import uploadImage from "../config/multer.js";
import { updateBusinessProfileSchema } from "../validators/settings.validator.js";
import {
  getBusinessProfileController,
  updateBusinessProfileController,
} from "../controllers/businessProfile.controller.js";
import {
  deleteBusinessLogoController,
  uploadBusinessLogoController,
} from "../controllers/businessLogo.controller.js";

const router = Router();

// Reads always work; edits are blocked when the subscription has ended
router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/business", getBusinessProfileController);
router.put(
  "/business",
  validate(updateBusinessProfileSchema),
  updateBusinessProfileController,
);

// Logo: send the file as multipart/form-data in a field named "logo"
router.post(
  "/business/logo",
  uploadImage.single("logo"),
  uploadBusinessLogoController,
);
router.delete("/business/logo", deleteBusinessLogoController);

export default router;
