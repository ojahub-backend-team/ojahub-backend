import { Router } from "express";

import {
  createCustomerController,
  getCustomersController,
  getCustomerDetailsController,
  updateCustomerController,
  deleteCustomerController,
} from "../controllers/customer.controller.js";

import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";

import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";

import { validate } from "../middlewares/validate.middleware.js";

import {
  invoiceReadRateLimiter,
  invoiceWriteRateLimiter,
} from "../middlewares/rateLimiter.js";

import {
  createCustomerSchema,
  updateCustomerSchema,
  customerIdSchema,
  customerListQuerySchema,
  customerDetailsQuerySchema,
} from "../validators/customer.validator.js";

const router = Router();

/**
 * TRADER AUTHENTICATION
 *
 * All customer routes require:
 * 1. A valid trader session.
 * 2. An associated business.
 * 3. An active subscription.
 */
router.use(verifySession, requireBusiness, requireActiveSubscription);

/**
 * CREATE CUSTOMER
 *
 * POST /api/customers
 */
router.post(
  "/",
  invoiceWriteRateLimiter,
  validate(createCustomerSchema),
  createCustomerController,
);

/**
 * GET CUSTOMERS
 *
 * GET /api/customers
 *
 * Supports:
 * - All customers
 * - Owing customers
 * - Bulk customers
 * - Semi-wholesale customers
 * - Search
 * - Pagination
 */
router.get(
  "/",
  invoiceReadRateLimiter,
  validate(customerListQuerySchema, "query"),
  getCustomersController,
);

/**
 * GET CUSTOMER DETAILS
 *
 * GET /api/customers/:customerId
 *
 * Includes customer information,
 * invoice history and outstanding balance.
 */
router.get(
  "/:customerId",
  invoiceReadRateLimiter,
  validate(customerIdSchema, "params"),
  validate(customerDetailsQuerySchema),
  getCustomerDetailsController,
);

/**
 * UPDATE CUSTOMER
 *
 * PATCH /api/customers/:customerId
 */
router.patch(
  "/:customerId",
  invoiceWriteRateLimiter,
  validate(customerIdSchema, "params"),
  validate(updateCustomerSchema),
  updateCustomerController,
);

/**
 * DELETE CUSTOMER
 *
 * DELETE /api/customers/:customerId
 */
router.delete(
  "/:customerId",
  invoiceWriteRateLimiter,
  validate(customerIdSchema),
  deleteCustomerController,
);

export default router;
