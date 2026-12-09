import LocationModel, { type LocationType } from "../models/location.model.js";
import UserModel from "../models/user.model.js";
import BusinessModel from "../models/business.model.js";
import { getReportedStepForUser } from "./onboardingProgress.service.js";

type Step2Data = {
  name: string;
  type: LocationType;
  address: string;
};

type Step2Result =
  | {
      success: true;
      message: string;
      location: {
        _id: string;
        name: string;
        type: LocationType;
        address: string;
        isDefault: boolean;
      };
      onboardingStep: number;
    }
  | { success: false; status: number; message: string };

export const saveFirstLocationService = async (
  userId: string,
  data: Step2Data,
): Promise<Step2Result> => {
  const user = await UserModel.findById(userId);

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  if (!user.businessId) {
    return {
      success: false,
      status: 403,
      message: "Save your business details first",
    };
  }

  //The active business must really belong to this user
  const business = await BusinessModel.findOne({
    _id: user.businessId,
    owner: user._id,
  }).select("_id");

  if (!business) {
    return {
      success: false,
      status: 403,
      message: "save your business details first",
    };
  }

  //Repeatable: update the default location if it exists, create it if not
  const location = await LocationModel.findOneAndUpdate(
    { businessId: business._id, isDefault: true },
    {
      $set: {
        name: data.name,
        type: data.type,
        address: data.address,
        isActive: true,
      },
    },
    {
      upsert: true,
      new: true,
      runValidators: true,
      setDefaultsOnInsert: true,
    },
  );

  // Only ever raises the business's step, never lowers it
  await BusinessModel.updateOne(
    { _id: business._id },
    { $max: { onboardingStep: 2 } },
  );

  return {
    success: true,
    message: "Location saved",
    location: {
      _id: location._id.toString(),
      name: location.name,
      type: location.type,
      address: location.address,
      isDefault: location.isDefault,
    },
    onboardingStep: await getReportedStepForUser(
      user._id.toString(),
      business._id.toString(),
    ),
  };
};

type CreateLocationResult =
  | {
      success: true;
      message: string;
      location: {
        _id: string;
        name: string;
        type: LocationType;
        address: string;
        isDefault: boolean;
      };
    }
  | {
      success: false;
      status: number;
      message: string;
    };

export const createLocationService = async (
  businessId: string,
  data: Step2Data,
): Promise<CreateLocationResult> => {
  try {
    // Create an additional location under the authenticated business
    const location = await LocationModel.create({
      businessId,
      name: data.name,
      type: data.type,
      address: data.address,
      isDefault: false,
      isActive: true,
    });

    return {
      success: true,
      message: "Location created successfully",
      location: {
        _id: location._id.toString(),
        name: location.name,
        type: location.type,
        address: location.address,
        isDefault: location.isDefault,
      },
    };
  } catch (error: any) {
    // Handle duplicate location names
    if (error.code === 11000) {
      return {
        success: false,
        status: 409,
        message: "A location with this name already exists",
      };
    }

    throw error;
  }
};
