import mongoose from "mongoose";
import LocationModel, { type LocationType } from "../models/location.model.js";

type Failure = { success: false; status: number; message: string };

export type DefaultLocationDto = {
  _id: string;
  name: string;
  type: LocationType;
  address: string;
  isDefault: boolean;
  isActive: boolean;
};

type Result =
  | { success: true; message: string; location: DefaultLocationDto }
  | Failure;

const NOT_FOUND: Failure = {
  success: false,
  status: 404,
  message: "Location not found",
};

export const setDefaultLocationService = async (
  businessId: string,
  locationId: string,
): Promise<Result> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const lid = new mongoose.Types.ObjectId(locationId);

  const session = await mongoose.startSession();
  let result: Result | undefined;

  try {
    // One transaction: the old default is unset and the new one set together,
    // so a business can never be left without a default or end up with two
    await session.withTransaction(async () => {
      const target = await LocationModel.findOne({
        _id: lid,
        businessId: bid,
      }).session(session);

      if (!target) {
        result = NOT_FOUND;
        return;
      }

      if (!target.isActive) {
        result = {
          success: false,
          status: 409,
          message: "Activate this location before making it the default",
        };
        return;
      }

      if (!target.isDefault) {
        await LocationModel.updateMany(
          { businessId: bid, isDefault: true },
          { $set: { isDefault: false } },
          { session },
        );
        target.isDefault = true;
        await target.save({ session });
      }

      result = {
        success: true,
        message: "Default location changed",
        location: {
          _id: target._id.toString(),
          name: target.name,
          type: target.type,
          address: target.address,
          isDefault: target.isDefault,
          isActive: target.isActive,
        },
      };
    });
  } catch (error) {
    // Two requests changed the default at the same moment: the second one loses
    const e = error as { code?: number; keyPattern?: Record<string, number> };
    if (e?.code === 11000 && e.keyPattern?.isDefault) {
      return {
        success: false,
        status: 409,
        message:
          "The default location was changed at the same moment. Please try again",
      };
    }
    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) throw new Error("Could not change the default location");
  return result;
};
