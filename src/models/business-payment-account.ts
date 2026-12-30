import mongoose, { Document, Schema } from "mongoose";

export const BUSINESS_PAYMENT_ACCOUNT_STATUSES = [
  "pending",
  "active",
  "suspended",
] as const;

export type BusinessPaymentAccountStatus =
  (typeof BUSINESS_PAYMENT_ACCOUNT_STATUSES)[number];

export interface IBusinessPaymentAccount extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;

  accountName: string;
  bankName: string;
  bankCode: string;

  // Full bank account number, encrypted before saving.
  accountNumberEncrypted: string;

  // Last four digits for identification.
  accountNumberLast4: string;

  // Used for Paystack card-payment settlement.
  subaccountCode?: string;

  status: BusinessPaymentAccountStatus;

  createdAt: Date;
  updatedAt: Date;
}

const BusinessPaymentAccountSchema: Schema<IBusinessPaymentAccount> =
  new Schema(
    {
      businessId: {
        type: Schema.Types.ObjectId,
        ref: "Business",
        required: true,
      },

      userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },

      accountName: {
        type: String,
        required: true,
        trim: true,
      },

      bankName: {
        type: String,
        required: true,
        trim: true,
      },

      bankCode: {
        type: String,
        required: true,
        trim: true,
      },

      accountNumberEncrypted: {
        type: String,
        required: true,
        select: false,
      },

      accountNumberLast4: {
        type: String,
        required: true,
        match: /^\d{4}$/,
      },

      subaccountCode: {
        type: String,
        trim: true,
      },

      status: {
        type: String,
        enum: BUSINESS_PAYMENT_ACCOUNT_STATUSES,
        default: "pending",
        required: true,
      },
    },
    {
      timestamps: true,
    },
  );

// Each business can have only one payment account.
BusinessPaymentAccountSchema.index(
  { businessId: 1 },
  {
    unique: true,
    name: "unique_business_payment_account",
  },
);

// A Paystack subaccount can only belong to one business.
BusinessPaymentAccountSchema.index(
  { subaccountCode: 1 },
  {
    unique: true,
    partialFilterExpression: {
      subaccountCode: { $type: "string" },
    },
    name: "unique_paystack_subaccount",
  },
);

const BusinessPaymentAccountModel =
  mongoose.models.BusinessPaymentAccount ||
  mongoose.model<IBusinessPaymentAccount>(
    "BusinessPaymentAccount",
    BusinessPaymentAccountSchema,
  );

export default BusinessPaymentAccountModel;
