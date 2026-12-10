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
import { createStockTransferSchema } from "../validators/stockTransfer.validator.js";
import {requireActiveSubscription} from "../middlewares/subscription.middleware.js";

const router = Router();
router.use(verifySession, requireBusiness, requireActiveSubscription);
router.post("/", validate(createStockTransferSchema), createStockTransferController);
router.post("/:transferId/dispatch", dispatchStockTransferController);
router.post("/:transferId/receive", receiveStockTransferController);
router.post("/:transferId/cancel", cancelStockTransferController);

export default router;
