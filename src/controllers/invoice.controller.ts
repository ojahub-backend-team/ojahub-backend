import { Request, Response } from "express";

import tryCatchFn from "../libs/tryCatchFn.js";

import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";

import {
  reviewInvoiceService,
  createInvoiceDraftService,
  updateInvoiceDraftService,
  sendInvoiceService,
  createInvoiceService,
  bookDownInvoiceService,
  getInvoicesService,
  getInvoiceByIdService,
  resendInvoiceService,
  remindInvoiceCustomerService,
  getInvoiceSummaryService,
  InvoiceError,
} from "../services/invoice.service.js";

import {
  getCustomerCheckoutService,
  CustomerCheckoutError,
} from "../services/customer-checkout.service.js";

type AuthenticatedRequest = Request & {
  user: {
    _id: string;
    businessId: string;
  };
};

type InvoiceFilter = "all" | "waiting" | "part_paid" | "paid" | "owing";

type InvoiceStatus = "draft" | "open";

/**
 * Gets the authenticated trader's business ID.
 */
const getBusinessId = (req: Request): string => {
  const authenticatedReq = req as AuthenticatedRequest;
  return authenticatedReq.user.businessId.toString();
};

/**
 * Gets the authenticated trader's user ID.
 */
const getTraderUserId = (req: Request): string => {
  const authenticatedReq = req as AuthenticatedRequest;
  return authenticatedReq.user._id.toString();
};

/**
 * Safely extracts one route parameter.
 */
const getRouteParam = (value: string | string[]): string => {
  return Array.isArray(value) ? value[0] : value;
};

/**
 * Safely reads a query parameter as a string.
 */
const getQueryString = (value: unknown): string | undefined => {
  return typeof value === "string" ? value : undefined;
};

/**
 * Safely converts a query parameter to a number.
 */
const getQueryNumber = (value: unknown): number | undefined => {
  if (typeof value !== "string") {
    return undefined;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : undefined;
};

/**
 * Checks whether a query value is a supported invoice filter.
 */
const getInvoiceFilter = (value: unknown): InvoiceFilter | undefined => {
  const filters: InvoiceFilter[] = [
    "all",
    "waiting",
    "part_paid",
    "paid",
    "owing",
  ];

  if (typeof value === "string" && filters.includes(value as InvoiceFilter)) {
    return value as InvoiceFilter;
  }

  return undefined;
};

/**
 * Checks whether a query value is a supported invoice status.
 */
const getInvoiceStatus = (value: unknown): InvoiceStatus | undefined => {
  const statuses: InvoiceStatus[] = ["draft", "open"];

  if (typeof value === "string" && statuses.includes(value as InvoiceStatus)) {
    return value as InvoiceStatus;
  }

  return undefined;
};

/**
 * Handles known invoice and customer checkout errors.
 */
const handleInvoiceError = (res: Response, error: unknown) => {
  if (error instanceof InvoiceError || error instanceof CustomerCheckoutError) {
    return sendErrorResponse(res, error.status, error.message);
  }

  throw error;
};

/**
 * POST /api/invoices/review
 *
 * Reviews invoice details before the trader saves or sends.
 * This does not create an invoice or deduct stock.
 */
export const reviewInvoiceController = tryCatchFn(async (req, res) => {
  try {
    const result = await reviewInvoiceService(getBusinessId(req), req.body);

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice review completed successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices/drafts
 *
 * Saves a new invoice as a draft.
 */
export const createInvoiceDraftController = tryCatchFn(async (req, res) => {
  try {
    const result = await createInvoiceDraftService(
      getBusinessId(req),
      getTraderUserId(req),
      req.body,
    );

    return sendSuccessResponse(res, 201, {
      success: true,
      message: "Invoice draft saved successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * PATCH /api/invoices/drafts/:invoiceId
 *
 * Updates an existing invoice draft.
 */
export const updateInvoiceDraftController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await updateInvoiceDraftService(
      getBusinessId(req),
      invoiceId,
      req.body,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice draft updated successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices/drafts/:invoiceId/send
 *
 * Sends a saved draft.
 * Stock is deducted when the draft is sent.
 */
export const sendInvoiceDraftController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await sendInvoiceService(
      getBusinessId(req),
      getTraderUserId(req),
      invoiceId,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice sent successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices/:invoiceId/book-down
 *
 * Confirms a draft invoice as a credit sale.
 * Stock is deducted and the full amount remains outstanding.
 */
export const bookDownInvoiceController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await bookDownInvoiceService(
      getBusinessId(req),
      getTraderUserId(req),
      invoiceId,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Credit sale booked successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices
 *
 * Creates and sends an invoice immediately.
 */
export const createInvoiceController = tryCatchFn(async (req, res) => {
  try {
    const result = await createInvoiceService(
      getBusinessId(req),
      getTraderUserId(req),
      req.body,
    );

    return sendSuccessResponse(res, 201, {
      success: true,
      message: "Invoice created and sent successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices/:invoiceId/resend
 *
 * Generates a fresh checkout link for an existing invoice.
 * It does not create another invoice or deduct stock again.
 */
export const resendInvoiceController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await resendInvoiceService(
      getBusinessId(req),
      getTraderUserId(req),
      invoiceId,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice link prepared successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * POST /api/invoices/:invoiceId/remind
 *
 * Prepares a fresh payment link and reminder message
 * for an invoice with an outstanding balance.
 */
export const remindInvoiceCustomerController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await remindInvoiceCustomerService(
      getBusinessId(req),
      getTraderUserId(req),
      invoiceId,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Payment reminder prepared successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * GET /api/invoices/summary
 *
 * Retrieves the three invoice dashboard summary cards
 * for the authenticated trader's business.
 */
export const getInvoiceSummaryController = tryCatchFn(async (req, res) => {
  try {
    const result = await getInvoiceSummaryService(getBusinessId(req));

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice summary retrieved successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * GET /api/invoices
 *
 * Retrieves invoices with filtering and pagination.
 *
 * Supported filters:
 * all, waiting, part_paid, paid, owing
 */
export const getInvoicesController = tryCatchFn(async (req, res) => {
  try {
    const result = await getInvoicesService(getBusinessId(req), {
      page: getQueryNumber(req.query.page),
      limit: getQueryNumber(req.query.limit),
      search: getQueryString(req.query.search),
      filter: getInvoiceFilter(req.query.filter),
      status: getInvoiceStatus(req.query.status),
    });

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoices retrieved successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * GET /api/invoices/:invoiceId
 *
 * Retrieves one invoice by its ID.
 */
export const getInvoiceByIdController = tryCatchFn(async (req, res) => {
  try {
    const invoiceId = getRouteParam(req.params.invoiceId);

    const result = await getInvoiceByIdService(getBusinessId(req), invoiceId);

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice retrieved successfully.",
      body: result,
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});

/**
 * GET /api/invoices/checkout/:token
 *
 * Public endpoint allowing customers to view an invoice
 * through its secure checkout link.
 */
export const getCustomerCheckoutController = tryCatchFn(async (req, res) => {
  try {
    const token = getRouteParam(req.params.token);

    const result = await getCustomerCheckoutService(token);

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice checkout retrieved successfully.",
      body: {
        invoice: result,
      },
    });
  } catch (error) {
    return handleInvoiceError(res, error);
  }
});
