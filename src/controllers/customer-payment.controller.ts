import type { Request } from "express";

import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";

import InvoiceModel from "../models/invoice.model.js";

import {
  CustomerPaymentServiceError,
  recordCustomerPaymentService,
  initializeCustomerTransferPaymentService,
  confirmCustomerTransferPaymentService,
  getCustomerPaymentHistoryService,
  getCustomerPaymentByIdService,
  getCustomerReceiptService,
  generateCustomerReceiptPdfService,
  getCustomerReceiptShareMessageService,
} from "../services/customer-payment.service.js";

import {
  CustomerCheckoutError,
  getCustomerCheckoutService,
} from "../services/customer-checkout.service.js";

type AuthenticatedRequest = Request & {
  user: {
    _id: string;
    businessId: string;
  };
};

const isValidAmount = (amount: unknown): amount is number =>
  typeof amount === "number" && Number.isSafeInteger(amount) && amount > 0;

/**
 * Records Cash and POS payments made directly to the trader.
 */
export const recordCustomerPaymentController = tryCatchFn(async (req, res) => {
  try {
    const authenticatedReq = req as AuthenticatedRequest;

    const traderUserId = authenticatedReq.user?._id;
    const businessId = authenticatedReq.user?.businessId;

    if (!traderUserId || !businessId) {
      return sendErrorResponse(res, 401, "Authentication required.");
    }

    const { invoiceId, amountKobo, method } = req.body;

    if (typeof invoiceId !== "string" || !invoiceId.trim()) {
      return sendErrorResponse(res, 400, "A valid invoice ID is required.");
    }

    if (!isValidAmount(amountKobo)) {
      return sendErrorResponse(
        res,
        400,
        "Payment amount must be a valid amount in kobo.",
      );
    }

    if (method !== "cash" && method !== "pos") {
      return sendErrorResponse(
        res,
        400,
        "Only cash and POS payments can be recorded manually. Use Paystack checkout for transfer payments.",
      );
    }

    const result = await recordCustomerPaymentService({
      businessId,
      traderUserId,
      invoiceId,
      amountKobo,
      method,
      initiatedBy: traderUserId,
    });

    // Never expose the stored receipt-token hash in an API response.
    const payment = result.payment as {
      toObject: () => Record<string, unknown>;
    };

    const paymentObject = payment.toObject();

    const { receiptTokenHash, ...safePayment } = paymentObject;

    return sendSuccessResponse(res, 201, {
      success: true,
      message: "Payment recorded successfully.",
      body: {
        ...result,
        payment: safePayment,
      },
    });
  } catch (error) {
    if (error instanceof CustomerPaymentServiceError) {
      return sendErrorResponse(res, error.statusCode, error.message);
    }

    throw error;
  }
});

/**
 * Initializes Paystack checkout from a customer's secure invoice link.
 */
export const initializeCustomerTransferPaymentController = tryCatchFn(
  async (req, res) => {
    try {
      const token = req.params.token;

      if (typeof token !== "string" || !token.trim()) {
        return sendErrorResponse(
          res,
          400,
          "A valid checkout token is required.",
        );
      }

      const amountKobo = req.body?.amountKobo;
      const customerEmail = req.body?.customerEmail;

      if (!isValidAmount(amountKobo)) {
        return sendErrorResponse(
          res,
          400,
          "Payment amount must be a valid amount in kobo.",
        );
      }

      const checkout = await getCustomerCheckoutService(token);

      if (!checkout?.invoice) {
        return sendErrorResponse(res, 404, "Invoice not found.");
      }

      const invoice = await InvoiceModel.findOne({
        invoiceReference: checkout.invoice.invoiceReference,
      }).select("_id businessId");

      if (!invoice) {
        return sendErrorResponse(res, 404, "Invoice not found.");
      }

      /*
       * Paystack currently requires an email address.
       * This remains a backend integration requirement and does not
       * mean an email field should be added to the Figma checkout.
       */
      if (typeof customerEmail !== "string" || !customerEmail.trim()) {
        return sendErrorResponse(
          res,
          400,
          "Paystack customer email handling has not yet been configured.",
        );
      }

      const result = await initializeCustomerTransferPaymentService({
        businessId: invoice.businessId.toString(),
        invoiceId: invoice._id.toString(),
        amountKobo,
        customerEmail: customerEmail.trim(),
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Payment checkout initialized successfully.",
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerPaymentServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }

      if (error instanceof CustomerCheckoutError) {
        return sendErrorResponse(res, error.status, error.message);
      }

      throw error;
    }
  },
);

/**
 * Verifies a Paystack transaction before updating the invoice.
 */
export const confirmCustomerTransferPaymentController = tryCatchFn(
  async (req, res) => {
    try {
      const reference = req.body?.reference ?? req.params.reference;

      if (typeof reference !== "string" || !reference.trim()) {
        return sendErrorResponse(
          res,
          400,
          "A valid payment reference is required.",
        );
      }

      const result = await confirmCustomerTransferPaymentService({
        reference: reference.trim(),
      });

      // Remove the private receipt-token hash before returning the payment.
      const payment = result.payment as {
        toObject: () => Record<string, unknown>;
      };

      const paymentObject = payment.toObject();

      delete paymentObject.receiptTokenHash;

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Payment verification completed.",
        body: {
          ...result,
          payment: paymentObject,
        },
      });
    } catch (error) {
      if (error instanceof CustomerPaymentServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }

      throw error;
    }
  },
);

/**
 * Returns paginated payment history for a specific invoice.
 */
export const getCustomerPaymentHistoryController = tryCatchFn(
  async (req, res) => {
    try {
      const authenticatedReq = req as AuthenticatedRequest;

      const traderUserId = authenticatedReq.user?._id;
      const businessId = authenticatedReq.user?.businessId;
      const { invoiceId } = req.params;

      if (!traderUserId || !businessId) {
        return sendErrorResponse(res, 401, "Authentication required.");
      }

      if (typeof invoiceId !== "string" || !invoiceId.trim()) {
        return sendErrorResponse(res, 400, "A valid invoice ID is required.");
      }

      const page = Number(req.query.page ?? 1);
      const limit = Number(req.query.limit ?? 10);

      const result = await getCustomerPaymentHistoryService({
        businessId,
        traderUserId,
        invoiceId,
        page,
        limit,
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Payment history retrieved successfully.",
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerPaymentServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }

      throw error;
    }
  },
);

/**
 * Returns details of one payment for the authenticated trader.
 */
export const getCustomerPaymentByIdController = tryCatchFn(async (req, res) => {
  try {
    const authenticatedReq = req as AuthenticatedRequest;

    const traderUserId = authenticatedReq.user?._id;
    const businessId = authenticatedReq.user?.businessId;
    const { paymentId } = req.params;

    if (!traderUserId || !businessId) {
      return sendErrorResponse(res, 401, "Authentication required.");
    }

    if (typeof paymentId !== "string" || !paymentId.trim()) {
      return sendErrorResponse(res, 400, "A valid payment ID is required.");
    }

    const result = await getCustomerPaymentByIdService({
      businessId,
      traderUserId,
      paymentId,
    });

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Payment details retrieved successfully.",
      body: result,
    });
  } catch (error) {
    if (error instanceof CustomerPaymentServiceError) {
      return sendErrorResponse(res, error.statusCode, error.message);
    }

    throw error;
  }
});

/**
 * Public endpoint: retrieves a customer's verified payment receipt.
 * The secure receipt token acts as the access credential.
 */
export const getCustomerReceiptController = tryCatchFn(async (req, res) => {
  try {
    const { token } = req.params;

    if (typeof token !== "string" || !token.trim()) {
      return sendErrorResponse(res, 400, "A valid receipt token is required.");
    }

    const receipt = await getCustomerReceiptService(token);

    res.setHeader("Cache-Control", "no-store");

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Payment receipt retrieved successfully.",
      body: receipt,
    });
  } catch (error) {
    if (error instanceof CustomerPaymentServiceError) {
      return sendErrorResponse(res, error.statusCode, error.message);
    }

    throw error;
  }
});

/**
 * Public endpoint: generates and downloads a verified payment receipt PDF.
 */
export const downloadCustomerReceiptPdfController = tryCatchFn(
  async (req, res) => {
    try {
      const { token } = req.params;

      if (typeof token !== "string" || !token.trim()) {
        return sendErrorResponse(
          res,
          400,
          "A valid receipt token is required.",
        );
      }

      const { buffer, fileName } =
        await generateCustomerReceiptPdfService(token);

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${fileName}"`,
      );
      res.setHeader("Content-Length", buffer.length);
      res.setHeader("Cache-Control", "no-store");

      return res.status(200).send(buffer);
    } catch (error) {
      if (error instanceof CustomerPaymentServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }

      throw error;
    }
  },
);

/**
 * Public endpoint: returns the receipt link and prepared WhatsApp/SMS messages.
 * It prepares the messages; it does not send them automatically.
 */
export const getCustomerReceiptShareController = tryCatchFn(
  async (req, res) => {
    try {
      const { token } = req.params;

      if (typeof token !== "string" || !token.trim()) {
        return sendErrorResponse(
          res,
          400,
          "A valid receipt token is required.",
        );
      }

      const result = await getCustomerReceiptShareMessageService(token);

      res.setHeader("Cache-Control", "no-store");

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Receipt sharing details retrieved successfully.",
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerPaymentServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }

      throw error;
    }
  },
);
