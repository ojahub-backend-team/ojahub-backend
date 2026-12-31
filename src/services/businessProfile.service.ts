import mongoose from "mongoose";
import BusinessModel from "../models/business.model.js";

type Failure = { success: false; status: number; message: string };

type BusinessProfile = {
  _id: string;
  name: string;
  phone: string | null;
  category: string | null;
  businessLocation: string | null;
  logoUrl: string | null;
};

type ProfileResult =
  | { success: true; message: string; profile: BusinessProfile }
  | Failure;

type UpdateData = {
  name?: string;
  phone?: string;
  businessLocation?: string;
  category?: string;
};

// The plain shape the settings screen needs (the Cloudinary publicId stays on the server).
const toProfile = (business: {
  _id: mongoose.Types.ObjectId;
  name: string;
  phone?: string;
  category?: string;
  businessLocation?: string;
  logo?: { url: string } | null;
}): BusinessProfile => ({
  _id: business._id.toString(),
  name: business.name,
  phone: business.phone ?? null,
  category: business.category ?? null,
  businessLocation: business.businessLocation ?? null,
  logoUrl: business.logo?.url ?? null,
});

const notFound: Failure = {
  success: false,
  status: 404,
  message: "Business not found",
};

//Read the profile of the active business (owner only).
export const getBusinessProfileService = async (
  userId: string,
  businessId: string,
): Promise<ProfileResult> => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(businessId)
  ) {
    return notFound;
  }

  const business = await BusinessModel.findOne({
    _id: businessId,
    owner: userId,
  }).lean();

  if (!business) return notFound;

  return {
    success: true,
    message: "Business profile",
    profile: toProfile(business),
  };
};

// Update the profile of the active buainess (owner only).
export const updateBusinessProfileService = async (
  userId: string,
  businessId: string,
  data: UpdateData,
): Promise<ProfileResult> => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(businessId)
  ) {
    return notFound;
  }

  try {
    const business = await BusinessModel.findOneAndUpdate(
      { _id: businessId, owner: userId },
      { $set: data },
      { new: true, runValidators: true },
    ).lean();

    if (!business) return notFound;

    return {
      success: true,
      message: "Business profile update",
      profile: toProfile(business),
    };
  } catch (error) {
    const err = error as {
      code?: number;
      keyPattern?: Record<string, number>;
    };

    // Only the "same name for the same owner" index means a name clash
    if (err.code === 11000 && err.keyPattern?.name) {
      return {
        success: false,
        status: 409,
        message: "You already have a business with this name",
      };
    }
    throw error;
  }
};
