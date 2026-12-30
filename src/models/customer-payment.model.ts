import mongoose, { Document, Schema } from "mongoose";

export const CUSTOMER_PAYMENT_STATUSES = [
  "pending",
  "pending_confirmation",
  "success",
  "failed",
  "abandoned",
] as const;

export type CustomerPaymentStatus = (typeof CUSTOMER_PAYMENT_STATUSES)[number];

export const CUSTOMER_PAYMENT_METHODS = ["cash", "transfer", "pos"] as const;

export type CustomerPaymentMethod = (typeof CUSTOMER_PAYMENT_METHODS)[number];

export interface ICustomerPayment extends Document {
  _id: mongoose.Types.ObjectId;

  businessId: mongoose.Types.ObjectId;
  invoiceId: mongoose.Types.ObjectId;
  traderUserId: mongoose.Types.ObjectId;

  amountKobo: number;
  currency: "NGN";

  method: CustomerPaymentMethod;
  status: CustomerPaymentStatus;

  reference: string;

  // Paystack business settlement account.
  subaccountCode?: string;

  // Snapshot of the trader's receiving account.
  settlementAccountName?: string;
  settlementBankName?: string;
  settlementAccountLast4?: string;

  // Paystack temporary bank transfer account.
  transferAccountName?: string;
  transferAccountNumber?: string;
  transferBankName?: string;
  transferAccountExpiresAt?: Date;

  authorizationUrl?: string;
  accessCode?: string;
  paymentChannel?: string;

  initiatedBy?: mongoose.Types.ObjectId;
  confirmedBy?: mongoose.Types.ObjectId;

  paidAt?: Date;
  confirmedAt?: Date;
  failureReason?: string;

  // Secure public receipt access.
  receiptTokenHash?: string;
  receiptIssuedAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

const CustomerPaymentSchema: Schema<ICustomerPayment> = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },

    invoiceId: {
      type: Schema.Types.ObjectId,
      ref: "Invoice",
      required: true,
    },

    traderUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    amountKobo: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Payment amount must be a valid whole number in kobo.",
      },
    },

    currency: {
      type: String,
      enum: ["NGN"],
      default: "NGN",
      required: true,
    },

    method: {
      type: String,
      enum: CUSTOMER_PAYMENT_METHODS,
      required: true,
    },

    status: {
      type: String,
      enum: CUSTOMER_PAYMENT_STATUSES,
      required: true,
      default: "pending",
    },

    reference: {
      type: String,
      required: true,
      trim: true,
    },

    subaccountCode: {
      type: String,
      trim: true,
    },

    // Settlement account snapshot.
    settlementAccountName: {
      type: String,
      trim: true,
    },

    settlementBankName: {
      type: String,
      trim: true,
    },

    settlementAccountLast4: {
      type: String,
      trim: true,
      maxlength: 4,
    },

    // Temporary account returned by Paystack.
    transferAccountName: {
      type: String,
      trim: true,
    },

    transferAccountNumber: {
      type: String,
      trim: true,
    },

    transferBankName: {
      type: String,
      trim: true,
    },

    transferAccountExpiresAt: {
      type: Date,
    },

    authorizationUrl: {
      type: String,
      trim: true,
    },

    accessCode: {
      type: String,
      trim: true,
    },

    paymentChannel: {
      type: String,
      trim: true,
    },

    initiatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },

    confirmedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },

    paidAt: {
      type: Date,
    },

    confirmedAt: {
      type: Date,
    },

    failureReason: {
      type: String,
      trim: true,
      maxlength: 500,
    },

    receiptTokenHash: {
      type: String,
      select: false,
    },

    receiptIssuedAt: {
      type: Date,
    },
  },
  { timestamps: true },
);

// Business payment history.
CustomerPaymentSchema.index(
  { businessId: 1, createdAt: -1 },
  { name: "business_customer_payment_history" },
);

// Invoice payment history.
CustomerPaymentSchema.index(
  { invoiceId: 1, createdAt: -1 },
  { name: "invoice_payment_history" },
);

// Filter payments by method and status.
CustomerPaymentSchema.index(
  { businessId: 1, method: 1, status: 1, createdAt: -1 },
  { name: "business_payment_method_filter" },
);

// Every payment must have a unique reference.
CustomerPaymentSchema.index(
  { reference: 1 },
  {
    unique: true,
    name: "unique_customer_payment_reference",
  },
);

// A receipt token hash can belong to only one payment.
CustomerPaymentSchema.index(
  { receiptTokenHash: 1 },
  {
    unique: true,
    sparse: true,
    name: "unique_customer_payment_receipt_token",
  },
);

const CustomerPaymentModel =
  mongoose.models.CustomerPayment ||
  mongoose.model<ICustomerPayment>("CustomerPayment", CustomerPaymentSchema);

export default CustomerPaymentModel;
