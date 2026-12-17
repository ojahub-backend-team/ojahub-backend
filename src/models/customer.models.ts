import mongoose, { Document, Schema } from "mongoose";

export interface ICustomer extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  name: string;
  phone: string;
  email?: string;
  address?: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema: Schema<ICustomer> = new Schema(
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
    },

    phone: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      lowercase: true,
      trim: true,
    },

    address: {
      type: String,
      trim: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

CustomerSchema.index({
  businessId: 1,
  isActive: 1,
  createdAt: -1,
  _id: -1,
});
CustomerSchema.index({ businessId: 1, createdAt: -1, _id: -1 });

CustomerSchema.index(
  { businessId: 1, phone: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
  },
);

const CustomerModel =
  mongoose.models.Customer ||
  mongoose.model<ICustomer>("Customer", CustomerSchema);

export default CustomerModel;