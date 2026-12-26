import type { Request } from "express";

import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";

import {
  createInvoiceService,
  InvoiceError,
} from "../services/invoice.service.js";

import {
  getCustomerCheckoutService,
  CustomerCheckoutError,
} from "../services/customer-checkout.service.js";

// Defines the authenticated trader's request structure.
type AuthenticatedRequest = Request & {
  user: {
    _id: string;
    businessId: string;
  };
};

// Creates an invoice for the authenticated trader.
export const createInvoiceController = tryCatchFn(async (req, res) => {
  try {
    const { _id: traderUserId, businessId } = (req as AuthenticatedRequest)
      .user;

    const result = await createInvoiceService(
      businessId,
      traderUserId,
      req.body,
    );

    return sendSuccessResponse(res, 201, {
      success: true,
      message: result.message,
      body: {
        invoice: result.invoice,
        checkoutToken: result.checkoutToken,
        checkoutTokenExpiresAt: result.checkoutTokenExpiresAt,
      },
    });
  } catch (error) {
    if (error instanceof InvoiceError) {
      return sendErrorResponse(res, error.status, error.message);
    }

    throw error;
  }
});

// Allows customers to open payment links without logging in.
export const getCustomerCheckoutController = tryCatchFn(async (req, res) => {
  try {
    const token = req.params.token;

    if (typeof token !== "string") {
      return sendErrorResponse(res, 400, "Invalid checkout token.");
    }

    const result = await getCustomerCheckoutService(token);

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Invoice details retrieved successfully.",
      body: {
        body: {
          invoice: result.invoice,
        },
      },
    });
  } catch (error) {
    if (error instanceof CustomerCheckoutError) {
      return sendErrorResponse(res, error.status, error.message);
    }

    throw error;
  }
});
