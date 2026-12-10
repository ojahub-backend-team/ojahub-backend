import BusinessModel from "../models/business.model.js";
import UserModel from "../models/user.model.js";
import logger from "../config/logger.js";
import { BUSINESS_CATEGORIES } from "./business.service.js";
import { getReportedStepForUser } from "./onboardingProgress.service.js";
import { createDefaultPriceProfilesService } from "./price-profile.service.js";

export const MAX_BUSINESSES_PER_USER = 5;

type Failure = { success: false; status: number; message: string };

export type BusinessDto = {
  _id: string;
  name: string;
  category?: string;
  businessLocation?: string;
  onboardingStep: number; // this business's own progress, 0 to 3
  isActive: boolean;
};

type BusinessLike = {
  _id: { toString(): string };
  name: string;
  category?: string;
  businessLocation?: string;
  onboardingStep: number;
};

const toDto = (business: BusinessLike, activeId?: string): BusinessDto => ({
  _id: business._id.toString(),
  name: business.name,
  category: business.category,
  businessLocation: business.businessLocation,
  onboardingStep: business.onboardingStep,
  isActive: business._id.toString() === activeId,
});

type CreateData = {
  name: string;
  category: (typeof BUSINESS_CATEGORIES)[number];
  businessLocation: string;
};

export const listBusinessService = async (
  userId: string,
): Promise<
  | {
      success: true;
      data: {
        maxBusinesses: number;
        activeBusinessId: string | null;
        businesses: BusinessDto[];
      };
    }
  | Failure
> => {
  const user = await UserModel.findById(userId).select("businessId");

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  const activeId = user.businessId?.toString();

  //Only the business this user owns, oldest first
  const businesses = await BusinessModel.find({ owner: user._id }).sort({
    createdAt: 1,
  });

  return {
    success: true,
    data: {
      maxBusinesses: MAX_BUSINESSES_PER_USER,
      activeBusinessId: activeId ?? null,
      businesses: businesses.map((business: BusinessLike) =>
        toDto(business, activeId),
      ),
    },
  };
};

export const createBusinessService = async (
  userId: string,
  data: CreateData,
): Promise<
  | {
      success: true;
      message: string;
      business: BusinessDto;
      onboardingStep: number;
    }
  | Failure
> => {
  const user = await UserModel.findById(userId);

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  const count = await BusinessModel.countDocuments({ owner: user._id });

  if (count >= MAX_BUSINESSES_PER_USER) {
    return {
      success: false,
      status: 409,
      message: `You can have up to ${MAX_BUSINESSES_PER_USER} businesses`,
    };
  }

  let business;

  try {
    business = await BusinessModel.create({
      ...data,
      owner: user._id,
      onboardingStep: 1,
    });
  } catch (error) {
    // The owner already has a business with the name (any capitalisation)
    if ((error as { code?: number }).code === 11000) {
      return {
        success: false,
        status: 409,
        message: "You already have a business with this name",
      };
    }
    throw error;
  }

  //The new business becomes the active one
  try {
    user.businessId = business._id;
    await user.save();
  } catch (error) {
    //keep it atomic: if the user could not be updated, removed the business we just made
    await BusinessModel.deleteOne({ _id: business._id });
    throw error;
  }

  //Every new business starts with its three price profiles
  // If this fails the business is still fine; the profiles list creates them on first open
  try {
    await createDefaultPriceProfilesService(business._id);
  } catch (error) {
    logger.error(
      { err: error, businessId: business._id.toString() },
      "Could not create the default price profiles",
    );
  }

  return {
    success: true,
    message: "Business created",
    business: toDto(business, business._id.toString()),
    onboardingStep: await getReportedStepForUser(
      user._id.toString(),
      business._id.toString(),
    ),
  };
};

export const switchBusinessService = async (
  userId: string,
  businessId: string,
): Promise<
  | {
      success: true;
      message: string;
      business: BusinessDto;
      onboardingStep: number;
    }
  | Failure
> => {
  const user = await UserModel.findById(userId);

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  // The business must belong to THIS user. A business that exist but belong to someone
  // else gets the same answer as one that does not exist, so IDs cannot be probed
  const business = await BusinessModel.findOne({
    _id: businessId,
    owner: user._id,
  });

  if (!business) {
    return { success: false, status: 404, message: "Business not found" };
  }

  user.businessId = business._id;
  await user.save();

  return {
    success: true,
    message: "Active business changed",
    business: toDto(business, business._id.toString()),
    onboardingStep: await getReportedStepForUser(
      user._id.toString(),
      business._id.toString(),
    ),
  };
};
