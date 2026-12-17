import { Router } from "express";

import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";
import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";

import { validate } from "../middlewares/validate.middleware.js";

import {
  createCustomerController,
  getAllCustomersController,
  getCustomerByIdController,
  updateCustomerController,
  deactivateCustomerController,
  reactivateCustomerController,
  createCustomerSaleController,
  getCustomerSalesController,
  getCustomerSalePaymentsController,
  recordCustomerPaymentController,
} from "../controllers/customer.controller.js";

import {
  createCustomerSchema,
  updateCustomerSchema,
} from "../validators/customer.validator.js";

const router = Router();

// CREATE CUSTOMER
router.post(
  "/",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  validate(createCustomerSchema),
  createCustomerController,
);

// GET ALL CUSTOMERS
router.get(
  "/",
  verifySession,
  requireBusiness,
  getAllCustomersController,
);

// GET ONE CUSTOMER
router.get(
  "/:customerId",
  verifySession,
  requireBusiness,
  getCustomerByIdController,
);

// UPDATE CUSTOMER
router.patch(
  "/:customerId",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  validate(updateCustomerSchema),
  updateCustomerController,
);

// DEACTIVATE CUSTOMER
router.patch(
  "/:customerId/deactivate",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  deactivateCustomerController,
);

// REACTIVATE CUSTOMER
router.patch(
  "/:customerId/reactivate",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  reactivateCustomerController,
);

// RECORD A SALE
router.post(
  "/:customerId/sales",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  createCustomerSaleController,
);

// GET CUSTOMER SALES
router.get(
  "/:customerId/sales",
  verifySession,
  requireBusiness,
  getCustomerSalesController,
);

// GET PAYMENTS FOR A SALE
router.get(
  "/:customerId/sales/:saleId/payments",
  verifySession,
  requireBusiness,
  getCustomerSalePaymentsController,
);

// RECORD A PAYMENT AGAINST A SALE
router.post(
  "/:customerId/sales/:saleId/payments",
  verifySession,
  requireBusiness,
  requireActiveSubscription,
  recordCustomerPaymentController,
);

export default router;