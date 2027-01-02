import mongoose from "mongoose";
import cloudinary from "../config/cloudinary.js";
import BusinessModel from "../models/business.model.js";

type Failure = { success: false; status: number; message: string };

//Upload file from multer memory storage.
type MulterFile = { buffer: Buffer };

const notFound: Failure = {
  success: false,
  status: 404,
  message: "Business not found",
};

//Upload an image buffer to Cloudinary, in the logos folder.
const uploadToCloudinary = (
  file: MulterFile,
): Promise<{ url: string; publicId: string }> =>
  new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: "ojahub/logos", resource_type: "image" },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Logo upload failed"));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    uploadStream.end(file.buffer);
  });

type UploadResult =
  | {
      success: true;
      message: string;
      logoUrl: string;
      cleanupWarning?: string;
    }
  | Failure;

// Upload a logo, or replace the current one (owner of the active business only).
export const uploadBusinessLogoService = async (
  userId: string,
  businessId: string,
  file?: MulterFile,
): Promise<UploadResult> => {
  if (
    !mongoose.Types.ObjectId.isValid(userId) ||
    !mongoose.Types.ObjectId.isValid(businessId)
  ) {
    return notFound;
  }

  if (!file) {
    return {
      success: false,
      status: 400,
      message: "Please select a logo image",
    };
  }

  const business = await BusinessModel.findOne({
    _id: businessId,
    owner: userId,
  }).lean();

  if (!business) return notFound;

  const uploaded = await uploadToCloudinary(file);

  let updated;
  try {
    updated = await BusinessModel.findOneAndUpdate(
      { _id: businessId, owner: userId },
      { $set: { logo: uploaded } },
      { new: true, runValidators: true },
    ).lean();
  } catch (error) {
    // The database save failed: remove the image we just Uploaded
    await cloudinary.uploader.destroy(uploaded.publicId).catch(() => null);
    throw error;
  }

  if (!updated) {
    await cloudinary.uploader.destroy(uploaded.publicId).catch(() => null);
    return {
      success: false,
      status: 500,
      message: "Could not save the logo",
    };
  }

  // The new logo is saved: now remove the previous one
  let cleanupWarning: string | undefined;

  if (business.logo?.publicId && business.logo.publicId !== uploaded.publicId) {
    try {
      const deleteResult = await cloudinary.uploader.destroy(
        business.logo.publicId,
      );
      if (deleteResult.result !== "ok" && deleteResult.result !== "not found") {
        cleanupWarning =
          "The previous logo could not be removed from cloudinary";
      }
    } catch {
      cleanupWarning = "The previous logo could not be removed from cloudinary";
    }
  }

  return {
    success: true,
    message: "Logo uploaded",
    logoUrl: uploaded.url,
    ...(cleanupWarning ? { cleanupWarning } : {}),
  };
};

type DeleteResult = { success: true; message: string } | Failure;

// Remove the logo (owner of the active business only).
export const deleteBusinessLogoService = async (
  userId: string,
  businessId: string,
): Promise<DeleteResult> => {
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

  const publicId = business.logo?.publicId;

  if (!publicId) {
    return {
      success: false,
      status: 404,
      message: "This business does not have a logo",
    };
  }

  // Delete the image from Cloudinary first; keep the reference if that fails
  try {
    const deleteResult = await cloudinary.uploader.destroy(publicId);
    if (deleteResult.result !== "ok" && deleteResult.result !== "not found") {
      return {
        success: false,
        status: 500,
        message: "Could not delete the logo from Cloudinary",
      };
    }
  } catch {
    return {
      success: false,
      status: 500,
      message: "Could not delete the logo from Cloudinary",
    };
  }

  const updated = await BusinessModel.findOneAndUpdate(
    { _id: businessId, owner: userId, "logo.publicId": publicId },
    { $set: { logo: null } },
    { new: true },
  );

  if (!updated) {
    return {
      success: false,
      status: 500,
      message:
        "The logo was deleted from Cloudinary, but its reference could not be removed",
    };
  }

  return { success: true, message: "Logo removed" };
};
