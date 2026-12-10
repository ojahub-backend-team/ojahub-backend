import { Router } from "express";
import {
  createProductController,
  getProductsController,
  getProductByIdController,
  updateProductController,
  uploadProductImageController,
  deleteProductImageController,
  deleteProductController,
} from "../controllers/product.controller.js";
import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import uploadProductImage from "../config/multer.js";
import {
  createProductSchema,
  updateProductSchema,
} from "../validators/product.validator.js";

const router = Router();

// Every product route needs a login, a business and an active subscription
// (reads are always allowed; writes are blocked when the subscription has ended)
router.use(verifySession, requireBusiness, requireActiveSubscription);

router.post("/", validate(createProductSchema), createProductController);
router.get("/", getProductsController);
router.get("/:productId", getProductByIdController);
router.put(
  "/:productId",
  validate(updateProductSchema),
  updateProductController,
);
router.post(
  "/:productId/image",
  uploadProductImage.single("image"),
  uploadProductImageController,
);
router.delete("/:productId/image", deleteProductImageController);
router.delete("/:productId", deleteProductController);

export default router;
