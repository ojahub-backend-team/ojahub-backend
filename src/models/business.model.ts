import mongoose, { Document, Schema } from "mongoose";

export interface IBusinessLogo {
  url: string;
  publicId: string;
}

export interface IBusiness extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  owner: mongoose.Types.ObjectId;

  category?:
    | "Fabrics"
    | "Electronics"
    | "Phones"
    | "Provision"
    | "Cosmetics"
    | "Building Materials"
    | "Others";

  businessLocation?: string;

  // Business phone shown on invoices, stored as +234...
  phone?: string;

  // Logo shown on invoices (uploaded to Cloudinary)
  logo?: IBusinessLogo | null;

  // This business's own setup progress:
  // 0 = nothing saved, 1 = details saved, 2 = location saved, 3 = first product saved or skipped
  onboardingStep: number;

  createdAt: Date;
  updatedAt: Date;
}

const BusinessLogoSchema = new Schema<IBusinessLogo>(
  {
    url: { type: String, required: true },
    publicId: { type: String, required: true },
  },
  { _id: false },
);

const BusinessSchema: Schema<IBusiness> = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    category: {
      type: String,
      enum: [
        "Fabrics",
        "Electronics",
        "Phones",
        "Provision",
        "Cosmetics",
        "Building Materials",
        "Others",
      ],
    },

    businessLocation: {
      type: String,
      trim: true,
    },

    phone: {
      type: String,
      trim: true,
    },

    logo: {
      type: BusinessLogoSchema,
      default: null,
    },

    onboardingStep: {
      type: Number,
      min: 0,
      max: 3,
      default: 0,
    },
  },
  {
    timestamps: true,
  },
);

// A user can own several businesses, but not two with the same name (any capitalisation).
// This index also serves "list the businesses of this owner".
BusinessSchema.index(
  { owner: 1, name: 1 },
  {
    unique: true,
    collation: { locale: "en", strength: 2 },
    name: "owner_name_unique",
  },
);

const BusinessModel =
  mongoose.models.Business ||
  mongoose.model<IBusiness>("Business", BusinessSchema);

export default BusinessModel;
