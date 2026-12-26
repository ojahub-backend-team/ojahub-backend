import { Router } from "express";
import type { Request, Response } from "express";

import tryCatchFn from "../libs/tryCatchFn.js";

import {
  processPaymentByReference,
} from "../services/payment.service.js";

import {
  confirmCustomerTransferPaymentService,
} from "../services/customer-payment.service.js";

import CustomerPaymentModel from "../models/customer-payment.model.js";

import { verifyPaystackWebhookSignature } from "../services/paystack.service.js";

const router = Router();

interface PaystackWebhookEvent {
  event?: string;
  data?: {
    reference?: string;
  };
}

router.post(
  "/",
  tryCatchFn(async (req: Request, res: Response) => {
    const signature = req.headers["x-paystack-signature"];

    // 1. Verify the signature using the original raw request body.
    const isValid = verifyPaystackWebhookSignature(
      req.body,
      typeof signature === "string" ? signature : undefined,
    );

    if (!isValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid webhook signature.",
      });
    }

    // 2. Ensure the request body is the original raw Buffer.
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook request body.",
      });
    }

    // 3. Parse the event after signature verification.
    let event: PaystackWebhookEvent;

    try {
      event = JSON.parse(req.body.toString("utf8")) as PaystackWebhookEvent;
    } catch {
      return res.status(400).json({
        success: false,
        message: "Invalid webhook JSON payload.",
      });
    }

    // 4. Ignore events we do not process.
    if (event.event !== "charge.success") {
      return res.status(200).json({
        success: true,
        message: "Webhook event received and ignored.",
      });
    }

    const reference = event.data?.reference;

    if (!reference) {
      return res.status(400).json({
        success: false,
        message: "Payment reference is missing.",
      });
    }

    // 5. Check whether this reference belongs to a customer invoice payment.
    const customerPayment = await CustomerPaymentModel.exists({
      reference,
    });

    if (customerPayment) {
     await confirmCustomerTransferPaymentService({ reference });
    } else {
      // 6. Otherwise, process it through the existing subscription flow.
      await processPaymentByReference(reference);
    }

    // 7. Acknowledge only after processing succeeds.
    return res.status(200).json({
      success: true,
      message: "Webhook processed successfully.",
    });
  }),
);

export default router;
