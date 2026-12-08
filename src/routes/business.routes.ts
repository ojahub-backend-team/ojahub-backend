import { Router } from "express";
import { verifySession } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { businessStep1Schema } from "../validators/auth.validator.js";
import { switchBusinessSchema } from "../validators/business.validator.js";
import {
  createBusinessController,
  listBusinessesController,
  switchBusinessController,
} from "../controllers/business.controller.js";

const router = Router();

//These work with or without an active business, so no requiredBusiness here
router.get("/", verifySession, listBusinessesController);

(router.post(
  "/",
  verifySession,
  validate(businessStep1Schema),
  createBusinessController,
),
  router.put(
    "/active",
    verifySession,
    validate(switchBusinessSchema),
    switchBusinessController,
  ));

export default router;
