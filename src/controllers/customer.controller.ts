import type { Request, Response } from "express";

import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";

import {
  CustomerServiceError,
  createCustomerService,
  getCustomersService,
  getCustomerDetailsService,
  updateCustomerService,
  deleteCustomerService,
} from "../services/customer.service.js";

const getBusinessId = (req: Request): string => {
  const businessId = req.session.businessId;

  if (!businessId) {
    throw new CustomerServiceError("Business account not found.", 403);
  }

  return businessId.toString();
};

export const createCustomerController = tryCatchFn(
  async (req: Request, res: Response) => {
    try {
      const customer = await createCustomerService({
        ...req.body,
        businessId: getBusinessId(req),
      });

      return sendSuccessResponse(res, 201, {
        success: true,
        message: "Customer created successfully.",
        body: { customer },
      });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }
      throw error;
    }
  },
);

export const getCustomersController = tryCatchFn(
  async (req: Request, res: Response) => {
    try {
      const result = await getCustomersService({
        businessId: getBusinessId(req),
        page: Number(req.query.page ?? 1),
        limit: Number(req.query.limit ?? 10),
        search:
          typeof req.query.search === "string" ? req.query.search : undefined,
        filter:
          typeof req.query.filter === "string"
            ? (req.query.filter as "all" | "owing" | "bulk" | "semi_wholesale")
            : "all",
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Customers retrieved successfully.",
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }
      throw error;
    }
  },
);

export const getCustomerDetailsController = tryCatchFn(
  async (req: Request, res: Response) => {
    try {
      const result = await getCustomerDetailsService({
        businessId: getBusinessId(req),
        customerId: String(req.params.customerId),
        page: Number(req.query.page ?? 1),
        limit: Number(req.query.limit ?? 10),
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Customer details retrieved successfully.",
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }
      throw error;
    }
  },
);

export const updateCustomerController = tryCatchFn(
  async (req: Request, res: Response) => {
    try {
      const customer = await updateCustomerService({
        ...req.body,
        businessId: getBusinessId(req),
        customerId: req.params.customerId,
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: "Customer updated successfully.",
        body: { customer },
      });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }
      throw error;
    }
  },
);

export const deleteCustomerController = tryCatchFn(
  async (req: Request, res: Response) => {
    try {
      const result = await deleteCustomerService({
        businessId: getBusinessId(req),
        customerId: String(req.params.customerId),
      });

      return sendSuccessResponse(res, 200, {
        success: true,
        message: result.message,
        body: result,
      });
    } catch (error) {
      if (error instanceof CustomerServiceError) {
        return sendErrorResponse(res, error.statusCode, error.message);
      }
      throw error;
    }
  },
);
