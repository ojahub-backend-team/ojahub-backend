import { Router } from "express";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  cancelStockTransferController,
  createStockTransferController,
  dispatchStockTransferController,
  receiveStockTransferController,
} from "../controllers/stockTransfer.controller.js";
import {
  getStockTransferDetailController,
  listStockTransfersController,
} from "../controllers/stockTransferRead.controller.js";
import { createStockTransferSchema } from "../validators/stockTransfer.validator.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";

const router = Router();

// Login and an active business are required. The gate lets reads through
// and blocks writes once the owner's subscription has ended.
router.use(verifySession, requireBusiness, requireActiveSubscription);

router.get("/", listStockTransfersController);
router.get("/:transferId", getStockTransferDetailController);

router.post(
  "/",
  validate(createStockTransferSchema),
  createStockTransferController,
);
router.post("/:transferId/dispatch", dispatchStockTransferController);
router.post("/:transferId/receive", receiveStockTransferController);
router.post("/:transferId/cancel", cancelStockTransferController);

export default router;
