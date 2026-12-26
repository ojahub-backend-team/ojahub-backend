import { Router } from "express";

import {
  recordCustomerPaymentController,
  initializeCustomerTransferPaymentController,
  confirmCustomerTransferPaymentController,
  getCustomerPaymentHistoryController,
  getCustomerPaymentByIdController,
  getCustomerReceiptController,
  downloadCustomerReceiptPdfController,
  getCustomerReceiptShareController,
} from "../controllers/customer-payment.controller.js";

import {
  verifySession,
  requireBusiness,
} from "../middlewares/auth.middleware.js";

import { validate } from "../middlewares/validate.middleware.js";

import {
  recordCustomerPaymentSchema,
  initializeCustomerTransferPaymentSchema,
  confirmCustomerTransferPaymentSchema,
  customerPaymentHistoryQuerySchema,
} from "../validators/customer-payment.validator.js";

import {
  recordCustomerPaymentRateLimiter,
  customerPaymentCheckoutRateLimiter,
  customerPaymentVerifyRateLimiter,
  invoiceReadRateLimiter,
} from "../middlewares/rateLimiter.js";

const router = Router();

// Trader records Cash or POS payment.
router.post(
  "/record",
  verifySession,
  requireBusiness,
  recordCustomerPaymentRateLimiter,
  validate(recordCustomerPaymentSchema),
  recordCustomerPaymentController,
);

// Customer initializes Paystack checkout.
router.post(
  "/checkout/:token",
  customerPaymentCheckoutRateLimiter,
  validate(initializeCustomerTransferPaymentSchema),
  initializeCustomerTransferPaymentController,
);

// Verify Paystack transaction.
router.post(
  "/verify",
  customerPaymentVerifyRateLimiter,
  validate(confirmCustomerTransferPaymentSchema),
  confirmCustomerTransferPaymentController,
);

// Trader retrieves paginated payment history for an invoice.
router.get(
  "/invoices/:invoiceId/history",
  verifySession,
  requireBusiness,
  invoiceReadRateLimiter,
  validate(customerPaymentHistoryQuerySchema, "query"),
  getCustomerPaymentHistoryController,
);

// Trader views the details of one payment.
router.get(
  "/:paymentId",
  verifySession,
  requireBusiness,
  invoiceReadRateLimiter,
  getCustomerPaymentByIdController,
);

// Customer views a verified payment receipt.
// Public route: the secure receipt token is the access credential.
router.get(
  "/receipt/:token",
  invoiceReadRateLimiter,
  getCustomerReceiptController,
);

// Customer downloads the verified payment receipt as a PDF.
router.get(
  "/receipt/:token/pdf",
  invoiceReadRateLimiter,
  downloadCustomerReceiptPdfController,
);

// Customer retrieves WhatsApp and SMS receipt-sharing messages.
router.get(
  "/receipt/:token/share",
  invoiceReadRateLimiter,
  getCustomerReceiptShareController,
);

export default router;
