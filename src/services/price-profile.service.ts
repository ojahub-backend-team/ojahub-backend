import mongoose from "mongoose";
import PriceProfileModel from "../models/price-profile.model.js";

// Describes a standard service error.
type ServiceError = { success: false; status: number; message: string };

// Describes editable profile fields.
type UpdatePriceProfileData = {
  name?: string;
  description?: string;
  defaultDiscountPercentage?: number;
};

// Describes profile search and pagination options.
type GetPriceProfilesOptions = {
  search?: string;
  page?: number;
  limit?: number;
};

// Describes the paginated profile response.
type GetPriceProfilesResult =
  | {
      success: true;
      profiles: unknown[];
      pagination: {
        totalProfiles: number;
        currentPage: number;
        totalPages: number;
        pageSize: number;
      };
    }
  | ServiceError;

// Creates the three standard profiles without duplicating existing records.
export const createDefaultPriceProfilesService = async (
  businessId: mongoose.Types.ObjectId,
) => {
  const defaultProfiles = [
    {
      code: "retail",
      name: "Retail",
      description: "Standard retail customer pricing",
      defaultDiscountPercentage: 0,
      isDefault: true,
    },
    {
      code: "semi_wholesale",
      name: "Semi-wholesale",
      description: "Semi-wholesale customer pricing",
      defaultDiscountPercentage: 8,
      isDefault: false,
    },
    {
      code: "bulk_importer",
      name: "Bulk importer",
      description: "Bulk importer customer pricing",
      defaultDiscountPercentage: 20,
      isDefault: false,
    },
  ] as const;

  await PriceProfileModel.bulkWrite(
    defaultProfiles.map((profile) => ({
      updateOne: {
        filter: { businessId, code: profile.code },
        update: {
          $set: { isDefault: profile.isDefault },
          $setOnInsert: {
            businessId,
            code: profile.code,
            name: profile.name,
            description: profile.description,
            defaultDiscountPercentage: profile.defaultDiscountPercentage,
          },
        },
        upsert: true,
      },
    })),
  );

  return PriceProfileModel.find({ businessId })
    .sort({ isDefault: -1, defaultDiscountPercentage: 1 })
    .lean();
};

// Retrieves business profiles, creating missing standard profiles on first access.
export const getPriceProfilesService = async (
  businessId: mongoose.Types.ObjectId,
  options: GetPriceProfilesOptions,
): Promise<GetPriceProfilesResult> => {
  //Reading must not write: seed only for a business that has no profiles at all yet

  if (!(await PriceProfileModel.exists({ businessId }))) {
    try {
      await createDefaultPriceProfilesService(businessId);
    } catch (error) {
      //Another request seeded tham at the same moment: that is fine
      if ((error as { code?: number }).code !== 11000) throw error;
    }
  }

  const page = options.page ?? 1;
  const limit = options.limit ?? 10;
  const filter: Record<string, unknown> = { businessId };

  if (options.search?.trim()) {
    const escapedSearch = options.search
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { name: { $regex: escapedSearch, $options: "i" } },
      { description: { $regex: escapedSearch, $options: "i" } },
      { code: { $regex: escapedSearch, $options: "i" } },
    ];
  }

  const skip = (page - 1) * limit;
  const [profiles, totalProfiles] = await Promise.all([
    PriceProfileModel.find(filter)
      .sort({ isDefault: -1, defaultDiscountPercentage: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    PriceProfileModel.countDocuments(filter),
  ]);

  return {
    success: true,
    profiles,
    pagination: {
      totalProfiles,
      currentPage: page,
      totalPages: Math.ceil(totalProfiles / limit),
      pageSize: limit,
    },
  };
};

// Retrieves one profile only when it belongs to the authenticated business.
export const getPriceProfileByIdService = async (
  profileId: string,
  businessId: mongoose.Types.ObjectId,
) => {
  if (!mongoose.Types.ObjectId.isValid(profileId)) {
    return {
      success: false as const,
      status: 400,
      message: "Invalid price profile ID",
    };
  }
  const profile = await PriceProfileModel.findOne({
    _id: profileId,
    businessId,
  }).lean();
  if (!profile)
    return {
      success: false as const,
      status: 404,
      message: "Price profile not found",
    };
  return { success: true as const, profile };
};

// Updates allowed profile fields without changing its stable code or business owner.
export const updatePriceProfileService = async (
  profileId: string,
  businessId: mongoose.Types.ObjectId,
  formData: UpdatePriceProfileData,
) => {
  if (!mongoose.Types.ObjectId.isValid(profileId)) {
    return {
      success: false as const,
      status: 400,
      message: "Invalid price profile ID",
    };
  }
  const existingProfile = await PriceProfileModel.findOne({
    _id: profileId,
    businessId,
  }).lean();
  if (!existingProfile)
    return {
      success: false as const,
      status: 404,
      message: "Price profile not found",
    };

  if (formData.name) {
    const duplicateName = await PriceProfileModel.findOne({
      businessId,
      name: formData.name,
      _id: { $ne: existingProfile._id },
    }).lean();
    if (duplicateName)
      return {
        success: false as const,
        status: 409,
        message: "A price profile with this name already exists",
      };
  }

  const profile = await PriceProfileModel.findOneAndUpdate(
    { _id: profileId, businessId },
    { $set: formData },
    { new: true, runValidators: true },
  );
  if (!profile)
    return {
      success: false as const,
      status: 404,
      message: "Price profile not found",
    };
  return {
    success: true as const,
    profile,
    message: "Price profile updated successfully",
  };
};
