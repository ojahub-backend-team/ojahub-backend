import BusinessModel from "../models/business.model.js";
import UserModel from "../models/user.model.js";
import { getReportedStepForUser } from "./onboardingProgress.service.js";

export const BUSINESS_CATEGORIES = [
  "Fabrics",
  "Electronics",
  "Phones",
  "Provision",
  "Cosmetics",
  "Building Materials",
  "Others",
] as const;

type Step1Data = {
  name: string;
  category: (typeof BUSINESS_CATEGORIES)[number];
  businessLocation: string;
};

type Step1Result =
  | {
      success: true;
      message: string;
      business: {
        _id: string;
        name: string;
        category?: string;
        businessLocation?: string;
      };
      onboardingStep: number;
    }
  | { success: false; status: number; message: string };

export const saveBusinessStep1Service = async (
  userId: string,
  data: Step1Data,
): Promise<Step1Result> => {
  const user = await UserModel.findById(userId);

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  // Repeatable: update the user's ACTIVE business if there is one, otherwise create the first.
  // Extra businesses are created from the "my businesses" endpoint, not here.
  let business = user.businessId
    ? await BusinessModel.findById({ _id: user.businessId, owner: user._id })
    : null;

  let created = false;

  try {
    if (business) {
      business.name = data.name;
      business.category = data.category;
      business.businessLocation = data.businessLocation;
      if (business.onboardingStep < 1) business.oboardingStep = 1;
      await business.save();
    } else {
      business = await BusinessModel.create({
        ...data,
        owner: user._id,
        onboardingStep: 1,
      });
      created = true;
    }
  } catch (error) {
    // The owner already has a business with this name (any capitalisation)
    if ((error as { code?: number }).code === 11000) {
      return {
        success: false,
        status: 409,
        message: "You already have a business with this name",
      };
    }
    throw error;
  }

  if (created) {
    try {
      user.businessId = business._id;
      await user.save();
    } catch (error) {
      //keep it atomic: if the user could not be updated, remove the business we just made
      await BusinessModel.deleteOne({ _id: business._id });
      throw error;
    }
  }

  return {
    success: true,
    message: "Business details saved",
    business: {
      _id: business.id.toString(),
      name: business.name,
      category: business.category,
      businessLocation: business.businessLocation,
    },
    onboardingStep: await getReportedStepForUser(
      user._id.toString(),
      business._id.toString(),
    ),
  };
};
