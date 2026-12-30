import { Router } from "express";

import {
  verifySession,
  requireBusiness,
} from "../middlewares/auth.middleware.js";

import { validate } from "../middlewares/validate.middleware.js";

import { businessPaymentAccountRateLimiter } from "../middlewares/rateLimiter.js";

import {
  verifyBusinessBankAccountSchema,
  createBusinessPaymentAccountSchema,
  updateBusinessPaymentAccountSchema,
} from "../validators/business-payment-account.validation.js";

import {
  getBusinessPaymentBanksController,
  verifyBusinessBankAccountController,
  createBusinessPaymentAccountController,
  getBusinessPaymentAccountController,
  updateBusinessPaymentAccountController,
} from "../controllers/business-payment-account.controller.js";

const router = Router();

// All payment-account routes require an authenticated business owner.
router.use(verifySession, requireBusiness);

// Retrieve banks supported by Paystack.
router.get(
  "/banks",
  businessPaymentAccountRateLimiter,
  getBusinessPaymentBanksController,
);

// Verify bank details before registering the account.
router.post(
  "/verify",
  businessPaymentAccountRateLimiter,
  validate(verifyBusinessBankAccountSchema),
  verifyBusinessBankAccountController,
);

// Register a bank account for the active business.
router.post(
  "/",
  businessPaymentAccountRateLimiter,
  validate(createBusinessPaymentAccountSchema),
  createBusinessPaymentAccountController,
);

// Retrieve the active business's payment account.
router.get(
  "/",
  businessPaymentAccountRateLimiter,
  getBusinessPaymentAccountController,
);

// Update the active business's payment account.
router.patch(
  "/",
  businessPaymentAccountRateLimiter,
  validate(updateBusinessPaymentAccountSchema),
  updateBusinessPaymentAccountController,
);

export default router;
