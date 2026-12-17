import mongoose, { Document, Schema } from "mongoose";

export interface ICustomerPayment extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  saleId: mongoose.Types.ObjectId;
  amountKobo: number;
  receivedBy: mongoose.Types.ObjectId;
  note?: string;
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
    customerId: {
      type: Schema.Types.ObjectId,
      ref: "Customer",
      required: true,
    },
    saleId: {
      type: Schema.Types.ObjectId,
      ref: "CustomerSale",
      required: true,
    },
    amountKobo: { type: Number, required: true, min: 1 },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    note: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

CustomerPaymentSchema.index({
  businessId: 1,
  saleId: 1,
  createdAt: -1,
  _id: -1,
});
CustomerPaymentSchema.index({
  businessId: 1,
  customerId: 1,
  createdAt: -1,
  _id: -1,
});

const CustomerPaymentModel =
  mongoose.models.CustomerPayment ||
  mongoose.model<ICustomerPayment>("CustomerPayment", CustomerPaymentSchema);

export default CustomerPaymentModel;
