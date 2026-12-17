import mongoose, { Document, Schema } from "mongoose";
import {
  PRODUCT_PRICE_TIERS,
  type ProductPriceTier,
} from "./product.model.js";

export interface ICustomerSaleItem {
  productId: mongoose.Types.ObjectId;
  productName: string;
  unit: string;
  quantity: number;
  tierName: ProductPriceTier;
  minimumQuantity: number;
  unitPriceKobo: number;
  lineTotalKobo: number;
}

export interface ICustomerSale extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  customerId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  items: ICustomerSaleItem[];
  totalAmountKobo: number;
  amountPaidKobo: number;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SaleItemSchema = new Schema<ICustomerSaleItem>(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    productName: { type: String, required: true, trim: true },
    unit: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    tierName: {
      type: String,
      enum: [...PRODUCT_PRICE_TIERS],
      required: true,
      trim: true,
    },
    minimumQuantity: { type: Number, required: true, min: 1 },
    unitPriceKobo: { type: Number, required: true, min: 0 },
    lineTotalKobo: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const CustomerSaleSchema: Schema<ICustomerSale> = new Schema(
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
    locationId: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    items: {
      type: [SaleItemSchema],
      required: true,
      validate: {
        validator: (items: ICustomerSaleItem[]) => items.length > 0,
        message: "A sale must include at least one product",
      },
    },
    totalAmountKobo: { type: Number, required: true, min: 0 },
    amountPaidKobo: { type: Number, required: true, min: 0, default: 0 },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

CustomerSaleSchema.index({
  businessId: 1,
  customerId: 1,
  createdAt: -1,
  _id: -1,
});
CustomerSaleSchema.index({ businessId: 1, "items.productId": 1 });

const CustomerSaleModel =
  mongoose.models.CustomerSale ||
  mongoose.model<ICustomerSale>("CustomerSale", CustomerSaleSchema);

export default CustomerSaleModel;
