import { Router } from "express";

import {
  reviewInvoiceController,
  createInvoiceDraftController,
  updateInvoiceDraftController,
  sendInvoiceDraftController,
  createInvoiceController,
  bookDownInvoiceController,
  resendInvoiceController,
  remindInvoiceCustomerController,
  getInvoiceSummaryController,
  getInvoicesController,
  getInvoiceByIdController,
  getCustomerCheckoutController,
} from "../controllers/invoice.controller.js";

import {
  requireBusiness,
  verifySession,
} from "../middlewares/auth.middleware.js";

import { requireActiveSubscription } from "../middlewares/subscription.middleware.js";

import { validate } from "../middlewares/validate.middleware.js";

import {
  invoiceCheckoutRateLimiter,
  invoiceReadRateLimiter,
  invoiceWriteRateLimiter,
} from "../middlewares/rateLimiter.js";

import {
  reviewInvoiceSchema,
  createInvoiceDraftSchema,
  updateInvoiceDraftParamsSchema,
  updateInvoiceDraftSchema,
  sendInvoiceDraftSchema,
  createInvoiceSchema,
  getInvoicesSchema,
  getInvoiceByIdSchema,
} from "../validators/invoice.validator.js";

const router = Router();

/**
 * PUBLIC CUSTOMER CHECKOUT
 *
 * GET /api/invoices/checkout/:token
 *
 * Customers can access invoices through secure checkout links
 * without trader authentication.
 */
router.get(
  "/checkout/:token",
  invoiceCheckoutRateLimiter,
  getCustomerCheckoutController,
);

/**
 * TRADER AUTHENTICATION
 *
 * All routes below require:
 * 1. A valid trader session.
 * 2. An associated business.
 * 3. An active subscription.
 */
router.use(verifySession, requireBusiness, requireActiveSubscription);

/**
 * REVIEW INVOICE
 *
 * POST /api/invoices/review
 */
router.post(
  "/review",
  invoiceWriteRateLimiter,
  validate(reviewInvoiceSchema),
  reviewInvoiceController,
);

/**
 * SAVE INVOICE DRAFT
 *
 * POST /api/invoices/drafts
 */
router.post(
  "/drafts",
  invoiceWriteRateLimiter,
  validate(createInvoiceDraftSchema),
  createInvoiceDraftController,
);

/**
 * UPDATE INVOICE DRAFT
 *
 * PATCH /api/invoices/drafts/:invoiceId
 */
router.patch(
  "/drafts/:invoiceId",
  invoiceWriteRateLimiter,
  validate(updateInvoiceDraftParamsSchema, "params"),
  validate(updateInvoiceDraftSchema),
  updateInvoiceDraftController,
);

/**
 * SEND SAVED INVOICE DRAFT
 *
 * POST /api/invoices/drafts/:invoiceId/send
 */
router.post(
  "/drafts/:invoiceId/send",
  invoiceWriteRateLimiter,
  validate(sendInvoiceDraftSchema, "params"),
  sendInvoiceDraftController,
);

/**
 * CREATE AND SEND INVOICE
 *
 * POST /api/invoices
 */
router.post(
  "/",
  invoiceWriteRateLimiter,
  validate(createInvoiceSchema),
  createInvoiceController,
);

/**
 * BOOK CUSTOMER DOWN
 *
 * POST /api/invoices/:invoiceId/book-down
 *
 * Confirms a credit sale:
 * - Deducts stock.
 * - Records the invoice as a credit sale.
 * - Keeps the full amount outstanding.
 * - Does not create a fake payment record.
 */
router.post(
  "/:invoiceId/book-down",
  invoiceWriteRateLimiter,
  validate(getInvoiceByIdSchema, "params"),
  bookDownInvoiceController,
);

/**
 * RESEND INVOICE
 *
 * POST /api/invoices/:invoiceId/resend
 */
router.post(
  "/:invoiceId/resend",
  invoiceWriteRateLimiter,
  validate(getInvoiceByIdSchema, "params"),
  resendInvoiceController,
);

/**
 * REMIND CUSTOMER TO PAY
 *
 * POST /api/invoices/:invoiceId/remind
 */
router.post(
  "/:invoiceId/remind",
  invoiceWriteRateLimiter,
  validate(getInvoiceByIdSchema, "params"),
  remindInvoiceCustomerController,
);

/**
 * GET INVOICE DASHBOARD SUMMARY
 *
 * GET /api/invoices/summary
 *
 * Returns:
 * - Waiting for transfer
 * - Owing or part payment
 * - Paid today
 */
router.get("/summary", invoiceReadRateLimiter, getInvoiceSummaryController);

/**
 * GET INVOICES
 *
 * GET /api/invoices
 *
 * Supports pagination, search and invoice filters.
 */
router.get(
  "/",
  invoiceReadRateLimiter,
  validate(getInvoicesSchema, "query"),
  getInvoicesController,
);

/**
 * GET SINGLE INVOICE
 *
 * GET /api/invoices/:invoiceId
 */
router.get(
  "/:invoiceId",
  invoiceReadRateLimiter,
  validate(getInvoiceByIdSchema, "params"),
  getInvoiceByIdController,
);

export default router;
