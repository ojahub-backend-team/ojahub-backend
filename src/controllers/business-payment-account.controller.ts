import type { Request, Response } from "express";

import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import tryCatchFn from "../libs/tryCatchFn.js";

import {
  BusinessPaymentAccountServiceError,
  getBusinessPaymentBanks,
  verifyBusinessBankAccount,
  createBusinessPaymentAccount,
  getBusinessPaymentAccount,
  updateBusinessPaymentAccount,
  type BusinessBankAccountInput,
} from "../services/business-payment-account.service.js";

/**
 * Gets the authenticated user's ID and active business ID.
 *
 * verifySession should run before these controller handlers.
 */
const getUserContext = (req: Request) => {
  if (!req.user?._id) {
    return null;
  }

  if (!req.user.businessId) {
    return null;
  }

  return {
    userId: req.user._id,
    businessId: req.user.businessId,
  };
};

/**
 * Handles expected payment-account service errors.
 *
 * Unexpected errors are passed to the global error handler.
 */
const handleServiceError = (res: Response, error: unknown): boolean => {
  if (error instanceof BusinessPaymentAccountServiceError) {
    sendErrorResponse(res, 400, error.message);
    return true;
  }

  return false;
};

/**
 * GET /business-payment-account/banks
 *
 * Returns banks supported by Paystack.
 */
export const getBusinessPaymentBanksController = tryCatchFn(
  async (_req: Request, res: Response) => {
    const banks = await getBusinessPaymentBanks();

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Banks retrieved successfully.",
      body: banks,
    });
  },
);

/**
 * POST /business-payment-account/verify
 *
 * Verifies a trader's bank account before registration.
 */
export const verifyBusinessBankAccountController = tryCatchFn(
  async (req: Request, res: Response) => {
    const context = getUserContext(req);

    if (!context) {
      return sendErrorResponse(
        res,
        403,
        "Please select or complete your business setup first.",
      );
    }

    const input = req.body as BusinessBankAccountInput;

    try {
      const account = await verifyBusinessBankAccount(
        context.userId,
        context.businessId,
        input,
      );

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Bank account verified successfully.",
        body: account,
      });
    } catch (error) {
      if (handleServiceError(res, error)) return;
      throw error;
    }
  },
);

/**
 * POST /business-payment-account
 *
 * Registers a verified bank account for the trader's business.
 */
export const createBusinessPaymentAccountController = tryCatchFn(
  async (req: Request, res: Response) => {
    const context = getUserContext(req);

    if (!context) {
      return sendErrorResponse(
        res,
        403,
        "Please select or complete your business setup first.",
      );
    }

    const input = req.body as BusinessBankAccountInput;

    try {
      const account = await createBusinessPaymentAccount(
        context.userId,
        context.businessId,
        input,
      );

      return sendSuccessResponse(res, 201, {
        success: true,
        message: "Business payment account created successfully.",
        body: account,
      });
    } catch (error) {
      if (handleServiceError(res, error)) return;
      throw error;
    }
  },
);

/**
 * GET /business-payment-account
 *
 * Retrieves the payment account belonging to the active business.
 */
export const getBusinessPaymentAccountController = tryCatchFn(
  async (req: Request, res: Response) => {
    const context = getUserContext(req);

    if (!context) {
      return sendErrorResponse(
        res,
        403,
        "Please select or complete your business setup first.",
      );
    }

    try {
      const account = await getBusinessPaymentAccount(
        context.userId,
        context.businessId,
      );

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Business payment account retrieved successfully.",
        body: account,
      });
    } catch (error) {
      if (handleServiceError(res, error)) return;
      throw error;
    }
  },
);

/**
 * PATCH /business-payment-account
 *
 * Updates the trader's bank account.
 */
export const updateBusinessPaymentAccountController = tryCatchFn(
  async (req: Request, res: Response) => {
    const context = getUserContext(req);

    if (!context) {
      return sendErrorResponse(
        res,
        403,
        "Please select or complete your business setup first.",
      );
    }

    const input = req.body as BusinessBankAccountInput;

    try {
      const account = await updateBusinessPaymentAccount(
        context.userId,
        context.businessId,
        input,
      );

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Business payment account updated successfully.",
        body: account,
      });
    } catch (error) {
      if (handleServiceError(res, error)) return;
      throw error;
    }
  },
);
