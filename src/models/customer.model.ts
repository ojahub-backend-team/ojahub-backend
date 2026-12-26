import mongoose, { Document, Schema } from "mongoose";

export const CUSTOMER_BUYER_TYPES = [
  "retail",
  "semi_wholesale",
  "bulk_importer",
] as const;

export type CustomerBuyerType = (typeof CUSTOMER_BUYER_TYPES)[number];

export interface ICustomer extends Document {
  businessId: mongoose.Types.ObjectId;
  name: string;
  phone: string;
  buyerType: CustomerBuyerType;
  priceProfileId?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const customerSchema = new Schema<ICustomer>(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },

    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    phone: {
      type: String,
      required: true,
      trim: true,
      maxlength: 20,
    },

    buyerType: {
      type: String,
      enum: CUSTOMER_BUYER_TYPES,
      required: true,
    },

    priceProfileId: {
      type: Schema.Types.ObjectId,
      ref: "PriceProfile",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Prevent duplicate customers within the same business.
customerSchema.index({ businessId: 1, phone: 1 }, { unique: true });

// Support customer listing and pagination.
customerSchema.index({ businessId: 1, createdAt: -1 });

// Support filtering by buyer category.
customerSchema.index({ businessId: 1, buyerType: 1 });

const CustomerModel =
  mongoose.models.Customer ||
  mongoose.model<ICustomer>("Customer", customerSchema);

export default CustomerModel;
