import { Router } from "express";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { adjustStockController } from "../controllers/stock.controller.js";
import {
  getProductStockController,
  listStockController,
} from "../controllers/stockRead.controller.js";
import { adjustStockSchema } from "../validators/stock.validator.js";

const router = Router();

// Login and an active business are required. The gate lets reads through
// and blocks writes once the owner's subscription has ended.
router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/", listStockController);
router.get("/products/:productId", getProductStockController);

router.post("/adjust", validate(adjustStockSchema), adjustStockController);

export default router;
