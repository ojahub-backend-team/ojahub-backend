import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { sendErrorResponse } from "../libs/response-handlers.js";

type ValidationTarget = "body" | "query" | "params";

export const validate =
  (schema: ZodType, target: ValidationTarget = "body") =>
  (req: Request, res: Response, next: NextFunction) => {
    const input = req[target] ?? {};
    const result = schema.safeParse(input);

    if (!result.success) {
      const fields = result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      }));

      return sendErrorResponse(res, 400, "Validation failed", fields);
    }

    if (target === "body") {
      req.body = result.data;
    } else if (target === "params") {
     Object.assign(req.params, result.data);
    } else {
      Object.assign(req.query, result.data);
    }

    next();
  };
