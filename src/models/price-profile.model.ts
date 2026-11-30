import mongoose, { Document, Schema } from "mongoose";

// Stable codes identify the standard customer pricing profiles.
export type PricingProfileCode = "retail" | "semi_wholesale" | "bulk_importer";

// Describes a business-specific price profile.
export interface IPriceProfile extends Document {
  _id: mongoose.Types.ObjectId;
  businessId: mongoose.Types.ObjectId;
  code: PricingProfileCode;
  name: string;
  description?: string;
  defaultDiscountPercentage: number;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Defines the MongoDB schema for a business price profile.
const PriceProfileSchema: Schema<IPriceProfile> = new Schema(
  {
    businessId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "Business",
    },
    code: {
      type: String,
      required: true,
      enum: ["retail", "semi_wholesale", "bulk_importer"],
    },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    defaultDiscountPercentage: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      max: 100,
    },
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Allows only one profile of each standard category per business.
PriceProfileSchema.index({ businessId: 1, code: 1 }, { unique: true });

// Supports retrieving a business's default profile efficiently.
PriceProfileSchema.index({ businessId: 1, isDefault: 1 });

// Reuses the registered model during development reloads.
const PriceProfileModel =
  mongoose.models.PriceProfile ||
  mongoose.model<IPriceProfile>("PriceProfile", PriceProfileSchema);

export default PriceProfileModel;
