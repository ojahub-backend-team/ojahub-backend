import mongoose, { Document, Schema } from "mongoose";

export const STOCK_STATUSES = [
  "out_of_stock",
  "low_stock",
  "getting_low",
  "in_stock",
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const DEFAULT_LOW_STOCK_THRESHOLD = 15;
export const DEFAULT_GETTING_LOW_THRESHOLD = 30;

export interface IStockLevel extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  productId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  quantity: number;
  lowStockThreshold: number;
  gettingLowThreshold: number;
  createdAt: Date;
  updatedAt: Date;
}

const wholeNumber = {
  validator: Number.isInteger,
  message: "Must be a whole number",
};

const StockLevelSchema: Schema<IStockLevel> = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      ref: "Business",
      required: true,
    },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: "Location",
      required: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0,
      validate: wholeNumber,
    },
    lowStockThreshold: {
      type: Number,
      min: 0,
      default: DEFAULT_LOW_STOCK_THRESHOLD,
      validate: wholeNumber,
    },
    gettingLowThreshold: {
      type: Number,
      min: 0,
      default: DEFAULT_GETTING_LOW_THRESHOLD,
      validate: wholeNumber,
    },
  },
  { timestamps: true },
);

// Each product can have only one stock-level record per business location
StockLevelSchema.index(
  { businessId: 1, productId: 1, locationId: 1 },
  { unique: true },
);

//"Everything stocked at the location" (location detail, products lists, products list filtered by location)
StockLevelSchema.index({ businessId: 1, locationId: 1 });

//Low / getting low / healthy markers for the products list
export const getStockStatus = (
  quantity: number,
  lowStockThreshold = DEFAULT_LOW_STOCK_THRESHOLD,
  gettingLowThreshold = DEFAULT_GETTING_LOW_THRESHOLD,
): StockStatus => {
  if (quantity <= 0) return "out_of_stock";
  if (quantity <= lowStockThreshold) return "low_stock";
  if (quantity <= gettingLowThreshold) return "getting_low";
  return "in_stock";
};

const StockLevelModel =
  mongoose.models.StockLevel ||
  mongoose.model<IStockLevel>("StockLevel", StockLevelSchema);

export default StockLevelModel;
