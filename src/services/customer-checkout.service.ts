import { createHash } from "crypto";

import InvoiceModel from "../models/invoice.model.js";
import type { IInvoiceItem } from "../models/invoice.model.js";

export class CustomerCheckoutError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "CustomerCheckoutError";
  }
}

// Retrieves an invoice using its secure public checkout token.
export const getCustomerCheckoutService = async (checkoutToken: string) => {
  // Support the new 7-character alphanumeric tokens
  // and legacy 64-character hexadecimal tokens.
  if (
    typeof checkoutToken !== "string" ||
    !/^(?:[A-Za-z0-9]{7}|[a-fA-F0-9]{64})$/.test(checkoutToken)
  ) {
    throw new CustomerCheckoutError(
      404,
      "This payment link is invalid or unavailable.",
    );
  }

  // Hash the supplied token to compare it with the stored hash.
  const checkoutTokenHash = createHash("sha256")
    .update(checkoutToken)
    .digest("hex");

  // Explicitly select the hash because the schema hides it by default.
  const invoice = await InvoiceModel.findOne({
    checkoutTokenHash,
  }).select("+checkoutTokenHash");

  if (!invoice) {
    throw new CustomerCheckoutError(
      404,
      "This payment link is invalid or unavailable.",
    );
  }

  // Reject expired payment links.
  if (
    !invoice.checkoutTokenExpiresAt ||
    invoice.checkoutTokenExpiresAt.getTime() <= Date.now()
  ) {
    throw new CustomerCheckoutError(410, "This payment link has expired.");
  }

  // Only open invoices can receive payments.
  if (invoice.status !== "open") {
    throw new CustomerCheckoutError(
      410,
      "This invoice is no longer available for payment.",
    );
  }

  if (invoice.outstandingKobo <= 0) {
    throw new CustomerCheckoutError(
      410,
      "This invoice has already been fully paid.",
    );
  }

  return {
    success: true,
    invoice: {
      invoiceReference: invoice.invoiceReference,
      customerName: invoice.customerName,

      items: invoice.items.map((item: IInvoiceItem) => ({
        productName: item.productName,
        quantity: item.quantity,
        unitPriceKobo: item.unitPriceKobo,
        lineTotalKobo: item.lineTotalKobo,
      })),

      amountKobo: invoice.amountKobo,
      amountPaidKobo: invoice.amountPaidKobo,
      outstandingKobo: invoice.outstandingKobo,
      currency: invoice.currency,
      paymentStatus: invoice.paymentStatus,
      checkoutTokenExpiresAt: invoice.checkoutTokenExpiresAt,
    },
  };
};
