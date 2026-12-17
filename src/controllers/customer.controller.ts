import tryCatchFn from "../libs/tryCatchFn.js";
import {
  sendErrorResponse,
  sendSuccessResponse,
} from "../libs/response-handlers.js";
import {
  createCustomerSaleService,
  createCustomerService,
  CustomerServiceError,
  deactivateCustomerService,
  getAllCustomersService,
  getCustomerByIdService,
  getCustomerSalePaymentsService,
  getCustomerSalesService,
  reactivateCustomerService,
  recordCustomerPaymentService,
  updateCustomerService,
} from "../services/customer.service.js";
import {
  createCustomerSaleSchema,
  customerListQuerySchema,
  paginationQuerySchema,
  recordCustomerPaymentSchema,
  updateCustomerSchema,
} from "../validators/customer.validator.js";

const routeParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? (value[0] ?? "") : (value ?? "");

const validationDetails = (
  issues: Array<{ path: PropertyKey[]; message: string }>,
) =>
  issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

const sendServiceError = (
  res: Parameters<typeof sendErrorResponse>[0],
  error: unknown,
): boolean => {
  if (error instanceof CustomerServiceError) {
    sendErrorResponse(res, error.statusCode, error.message);
    return true;
  }
  return false;
};

const isDuplicateKeyError = (
  error: unknown,
): error is { code: number } =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

export const createCustomerController = tryCatchFn(async (req, res) => {
  try {
    const customer = await createCustomerService(
      req.user!.businessId,
      req.body,
    );

    return sendSuccessResponse(res, 201, {
      success: true,
      message: "Customer created successfully",
      body: { customer },
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return sendErrorResponse(
        res,
        409,
        "A customer with this phone number already exists",
      );
    }
    throw error;
  }
});

export const getAllCustomersController = tryCatchFn(async (req, res) => {
  const parsedQuery = customerListQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    return sendErrorResponse(
      res,
      400,
      "Invalid customer query",
      validationDetails(parsedQuery.error.issues),
    );
  }

  try {
    const result = await getAllCustomersService(
      req.user!.businessId,
      parsedQuery.data,
    );

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Customers retrieved successfully",
      body: result,
    });
  } catch (error: unknown) {
    if (sendServiceError(res, error)) return;
    throw error;
  }
});

export const getCustomerByIdController = tryCatchFn(async (req, res) => {
  const customer = await getCustomerByIdService(
    req.user!.businessId,
    routeParam(req.params.customerId),
  );

  if (!customer) {
    return sendErrorResponse(res, 404, "Customer not found");
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Customer retrieved successfully",
    body: { customer },
  });
});

export const updateCustomerController = tryCatchFn(async (req, res) => {
  try {
    const customer = await updateCustomerService(
      req.user!.businessId,
      routeParam(req.params.customerId),
      req.body,
    );

    if (!customer) {
      return sendErrorResponse(res, 404, "Customer not found");
    }

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Customer updated successfully",
      body: { customer },
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return sendErrorResponse(
        res,
        409,
        "A customer with this phone number already exists",
      );
    }
    throw error;
  }
});

export const deactivateCustomerController = tryCatchFn(async (req, res) => {
  const customer = await deactivateCustomerService(
    req.user!.businessId,
    routeParam(req.params.customerId),
  );

  if (!customer) {
    return sendErrorResponse(res, 404, "Customer not found");
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Customer deactivated successfully",
    body: { customer },
  });
});

export const reactivateCustomerController = tryCatchFn(async (req, res) => {
  try {
    const customer = await reactivateCustomerService(
      req.user!.businessId,
      routeParam(req.params.customerId),
    );

    if (!customer) {
      return sendErrorResponse(res, 404, "Customer not found");
    }

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Customer reactivated successfully",
      body: { customer },
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return sendErrorResponse(
        res,
        409,
        "A customer with this phone number already exists",
      );
    }
    throw error;
  }
});

export const createCustomerSaleController = tryCatchFn(async (req, res) => {
  const parsedBody = createCustomerSaleSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return sendErrorResponse(
      res,
      400,
      "Validation failed",
      validationDetails(parsedBody.error.issues),
    );
  }

  try {
    const result = await createCustomerSaleService(
      req.user!.businessId,
      routeParam(req.params.customerId),
      req.user!._id,
      parsedBody.data,
    );

    return sendSuccessResponse(res, 201, {
      success: true,
      message: "Customer sale recorded successfully",
      body: result,
    });
  } catch (error: unknown) {
    if (sendServiceError(res, error)) return;
    throw error;
  }
});

export const getCustomerSalesController = tryCatchFn(async (req, res) => {
  const parsedQuery = paginationQuerySchema.safeParse(req.query);
  if (!parsedQuery.success) {
    return sendErrorResponse(
      res,
      400,
      "Invalid pagination query",
      validationDetails(parsedQuery.error.issues),
    );
  }

  const result = await getCustomerSalesService(
    req.user!.businessId,
    routeParam(req.params.customerId),
    parsedQuery.data,
  );
  if (!result) {
    return sendErrorResponse(res, 404, "Customer not found");
  }

  return sendSuccessResponse(res, 200, {
    success: true,
    message: "Customer sales retrieved successfully",
    body: result,
  });
});

export const getCustomerSalePaymentsController = tryCatchFn(
  async (req, res) => {
    const parsedQuery = paginationQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      return sendErrorResponse(
        res,
        400,
        "Invalid pagination query",
        validationDetails(parsedQuery.error.issues),
      );
    }

    const result = await getCustomerSalePaymentsService(
      req.user!.businessId,
      routeParam(req.params.customerId),
      routeParam(req.params.saleId),
      parsedQuery.data,
    );
    if (!result) {
      return sendErrorResponse(res, 404, "Customer sale not found");
    }

    return sendSuccessResponse(res, 200, {
      success: true,
      message: "Customer sale payments retrieved successfully",
      body: result,
    });
  },
);

export const recordCustomerPaymentController = tryCatchFn(
  async (req, res) => {
    const parsedBody = recordCustomerPaymentSchema.safeParse(req.body);
    if (!parsedBody.success) {
      return sendErrorResponse(
        res,
        400,
        "Validation failed",
        validationDetails(parsedBody.error.issues),
      );
    }

    try {
      const result = await recordCustomerPaymentService(
        req.user!.businessId,
        routeParam(req.params.customerId),
        routeParam(req.params.saleId),
        req.user!._id,
        parsedBody.data,
      );

      if (!result) {
        return sendErrorResponse(res, 404, "Customer sale not found");
      }

      return sendSuccessResponse(res, 201, {
        success: true,
        message: "Customer payment recorded successfully",
        body: result,
      });
    } catch (error: unknown) {
      if (sendServiceError(res, error)) return;
      throw error;
    }
  },
);
