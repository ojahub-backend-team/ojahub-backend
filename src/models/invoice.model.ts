import mongoose, { Document, Schema } from "mongoose";

// The payment state of an invoice.
export const INVOICE_PAYMENT_STATUSES = [
  "unpaid",
  "partially_paid",
  "paid",
] as const;

export type InvoicePaymentStatus = (typeof INVOICE_PAYMENT_STATUSES)[number];

// An invoice can either be saved as a draft or sent to a customer.
export const INVOICE_STATUSES = ["draft", "open"] as const;

export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

// Identifies whether an invoice is a normal sale or a credit sale.
export const INVOICE_SALE_TYPES = ["standard", "credit"] as const;

export type InvoiceSaleType = (typeof INVOICE_SALE_TYPES)[number];

// Activities displayed in the invoice activity timeline.
export const INVOICE_ACTIVITY_TYPES = [
  "created",
  "draft_saved",
  "draft_updated",
  "sent",
  "resent",
  "payment_received",
  "payment_partially_received",
  "payment_completed",
  "reminder_sent",
  "credit_booked",
] as const;

export type InvoiceActivityType = (typeof INVOICE_ACTIVITY_TYPES)[number];

export interface IInvoiceItem {
  productId: mongoose.Types.ObjectId;
  productName: string;
  quantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}

export interface IInvoiceActivity {
  type: InvoiceActivityType;
  description: string;
  performedBy?: mongoose.Types.ObjectId;
  paymentId?: mongoose.Types.ObjectId;
  amountKobo?: number;
  createdAt: Date;
}

export interface IInvoice extends Document {
  businessId: mongoose.Types.ObjectId;
  traderUserId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  priceProfileId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;

  customerName: string;
  customerPhone: string;
  items: IInvoiceItem[];

  amountKobo: number;
  amountPaidKobo: number;
  outstandingKobo: number;

  // Amount reserved for online payments not yet confirmed by Paystack.
  reservedPaymentKobo: number;

  currency: "NGN";
  invoiceReference: string;

  checkoutTokenHash?: string;
  checkoutTokenExpiresAt?: Date;

  status: InvoiceStatus;
  paymentStatus: InvoicePaymentStatus;

  // Identifies an ordinary sale or a customer credit sale.
  saleType: InvoiceSaleType;

  sentAt?: Date;
  activities: IInvoiceActivity[];

  createdAt: Date;
  updatedAt: Date;
}

const invoiceItemSchema = new Schema<IInvoiceItem>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    productName: {
      type: String,
      required: true,
      trim: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: "Quantity must be a whole number.",
      },
    },
    unitPriceKobo: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Unit price must be a valid whole number.",
      },
    },
    lineTotalKobo: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Line total must be a valid whole number.",
      },
    },
  },
  {
    _id: false,
  },
);

const invoiceActivitySchema = new Schema<IInvoiceActivity>(
  {
    type: {
      type: String,
      enum: INVOICE_ACTIVITY_TYPES,
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    paymentId: {
      type: Schema.Types.ObjectId,
      ref: "CustomerPayment",
    },
    amountKobo: {
      type: Number,
      min: 0,
      validate: {
        validator: (value: number | undefined) =>
          value === undefined || Number.isSafeInteger(value),
        message: "Activity amount must be a valid whole number.",
      },
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: true,
  },
);

const invoiceSchema = new Schema<IInvoice>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
      index: true,
    },
    traderUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    priceProfileId: {
      type: Schema.Types.ObjectId,
      ref: "PriceProfile",
      required: true,
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },
    customerName: {
      type: String,
      required: true,
      trim: true,
    },
    customerPhone: {
      type: String,
      required: true,
      trim: true,
    },
    items: {
      type: [invoiceItemSchema],
      required: true,
      validate: {
        validator: (items: IInvoiceItem[]) =>
          Array.isArray(items) && items.length > 0,
        message: "An invoice must contain at least one item.",
      },
    },
    amountKobo: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Invoice amount must be a valid whole number.",
      },
    },
    amountPaidKobo: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Amount paid must be a valid whole number.",
      },
    },
    outstandingKobo: {
      type: Number,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Outstanding amount must be a valid whole number.",
      },
    },
    reservedPaymentKobo: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: "Reserved payment must be a valid whole number.",
      },
    },
    currency: {
      type: String,
      enum: ["NGN"],
      default: "NGN",
      required: true,
    },
    invoiceReference: {
      type: String,
      required: true,
      trim: true,
      unique: true,
    },
    checkoutTokenHash: {
      type: String,
      select: false,
      unique: true,
      sparse: true,
    },
    checkoutTokenExpiresAt: {
      type: Date,
    },
    status: {
      type: String,
      enum: INVOICE_STATUSES,
      default: "draft",
      required: true,
    },
    paymentStatus: {
      type: String,
      enum: INVOICE_PAYMENT_STATUSES,
      default: "unpaid",
      required: true,
    },
    saleType: {
      type: String,
      enum: INVOICE_SALE_TYPES,
      default: "standard",
      required: true,
    },
    sentAt: {
      type: Date,
    },
    activities: {
      type: [invoiceActivitySchema],
      default: [],
    },
  },
  {
    timestamps: true,
  },
);

invoiceSchema.pre("validate", function () {
  if (
    !Number.isSafeInteger(this.amountKobo) ||
    !Number.isSafeInteger(this.amountPaidKobo) ||
    !Number.isSafeInteger(this.outstandingKobo) ||
    !Number.isSafeInteger(this.reservedPaymentKobo)
  ) {
    this.invalidate(
      "amountKobo",
      "Invoice amounts must be valid whole numbers.",
    );
    return;
  }

  if (this.amountKobo <= 0) {
    this.invalidate("amountKobo", "Invoice amount must be greater than zero.");
  }

  if (this.amountPaidKobo < 0) {
    this.invalidate("amountPaidKobo", "Amount paid cannot be negative.");
  }

  if (this.amountPaidKobo > this.amountKobo) {
    this.invalidate(
      "amountPaidKobo",
      "Amount paid cannot be greater than the invoice amount.",
    );
  }

  if (this.reservedPaymentKobo < 0) {
    this.invalidate(
      "reservedPaymentKobo",
      "Reserved payment cannot be negative.",
    );
  }

  const expectedOutstanding = this.amountKobo - this.amountPaidKobo;

  if (this.outstandingKobo !== expectedOutstanding) {
    this.invalidate(
      "outstandingKobo",
      "Outstanding amount must equal invoice amount minus amount paid.",
    );
  }

  if (this.reservedPaymentKobo > this.outstandingKobo) {
    this.invalidate(
      "reservedPaymentKobo",
      "Reserved payments cannot exceed the outstanding invoice balance.",
    );
  }

  let expectedPaymentStatus: InvoicePaymentStatus = "unpaid";

  if (this.amountPaidKobo === this.amountKobo) {
    expectedPaymentStatus = "paid";
  } else if (this.amountPaidKobo > 0) {
    expectedPaymentStatus = "partially_paid";
  }

  if (this.paymentStatus !== expectedPaymentStatus) {
    this.invalidate(
      "paymentStatus",
      "Payment status does not match the invoice payment amounts.",
    );
  }

  if (this.status === "draft") {
    if (this.amountPaidKobo !== 0) {
      this.invalidate(
        "amountPaidKobo",
        "A draft invoice cannot have a recorded payment.",
      );
    }

    if (this.reservedPaymentKobo !== 0) {
      this.invalidate(
        "reservedPaymentKobo",
        "A draft invoice cannot have reserved payments.",
      );
    }

    if (this.checkoutTokenHash || this.checkoutTokenExpiresAt) {
      this.invalidate(
        "checkoutTokenHash",
        "A draft invoice cannot have a checkout token.",
      );
    }

    if (this.sentAt) {
      this.invalidate("sentAt", "A draft invoice cannot have a sent date.");
    }
  }
});

invoiceSchema.index({
  businessId: 1,
  createdAt: -1,
});

invoiceSchema.index({
  businessId: 1,
  paymentStatus: 1,
  createdAt: -1,
});

invoiceSchema.index({
  businessId: 1,
  customerId: 1,
  createdAt: -1,
});

invoiceSchema.index({
  businessId: 1,
  locationId: 1,
  createdAt: -1,
});

invoiceSchema.index({
  businessId: 1,
  status: 1,
  createdAt: -1,
});

invoiceSchema.index({
  businessId: 1,
  saleType: 1,
  createdAt: -1,
});

const InvoiceModel =
  mongoose.models.Invoice || mongoose.model<IInvoice>("Invoice", invoiceSchema);

export default InvoiceModel;
