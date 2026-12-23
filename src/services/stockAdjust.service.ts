import mongoose from "mongoose";
import LocationModel from "../models/location.model.js";
import ProductModel from "../models/product.model.js";
import StockLevelModel, {
  DEFAULT_GETTING_LOW_THRESHOLD,
  DEFAULT_LOW_STOCK_THRESHOLD,
  getStockStatus,
  type StockStatus,
} from "../models/stockLevel.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import type { AdjustStockInput } from "../validators/stock.validator.js";

type Failure = { success: false; status: number; message: string };

export type AdjustStockData = {
  changed: boolean;
  movementId: string | null;
  product: { _id: string; name: string; unit: string };
  location: { _id: string; name: string };
  type: AdjustStockInput["type"];
  previousQuantity: number;
  quantityChange: number;
  quantity: number;
  status: StockStatus;
  lowStockThreshold: number;
  gettingLowThreshold: number;
};

type Result =
  | { success: true; message: string; data: AdjustStockData }
  | Failure;

const MESSAGES: Record<AdjustStockInput["type"], string> = {
  new_stock: "Stock added",
  count_correction: "Stock count corrected",
  damaged: "Stock removed",
};

const CONFLICT: Failure = {
  success: false,
  status: 409,
  message: "Stock changed at the same moment. Please try again",
};

export const adjustStockService = async (
  userId: string,
  businessId: string,
  input: AdjustStockInput,
): Promise<Result> => {
  const bid = new mongoose.Types.ObjectId(businessId);
  const pid = new mongoose.Types.ObjectId(input.productId);
  const lid = new mongoose.Types.ObjectId(input.locationId);

  const session = await mongoose.startSession();
  let result: Result | undefined;

  try {
    // The stock row, its new quantity and the movement are saved together or not at all
    await session.withTransaction(async () => {
      // A retried transaction must start from a clean answer
      result = undefined;

      // Product and location must belong to the active business and be active
      const product = await ProductModel.findOne({
        _id: pid,
        businessId: bid,
        isActive: true,
      })
        .select("name unit")
        .session(session);

      if (!product) {
        result = { success: false, status: 404, message: "Product not found" };
        return;
      }

      const location = await LocationModel.findOne({
        _id: lid,
        businessId: bid,
        isActive: true,
      })
        .select("name")
        .session(session);

      if (!location) {
        result = { success: false, status: 404, message: "Location not found" };
        return;
      }

      const key = { businessId: bid, productId: pid, locationId: lid };
      const current = await StockLevelModel.findOne(key).session(session);
      const previousQuantity: number = current?.quantity ?? 0;

      const change =
        input.type === "new_stock"
          ? input.quantity
          : input.type === "damaged"
            ? -input.quantity
            : input.quantity - previousQuantity;

      const newQuantity = previousQuantity + change;

      if (newQuantity < 0) {
        result = {
          success: false,
          status: 409,
          message: `Only ${previousQuantity} in stock at this location`,
        };
        return;
      }

      const toData = (
        quantity: number,
        movementId: string | null,
        low: number,
        gettingLow: number,
      ): AdjustStockData => ({
        changed: movementId !== null,
        movementId,
        product: {
          _id: product._id.toString(),
          name: product.name,
          unit: product.unit,
        },
        location: { _id: location._id.toString(), name: location.name },
        type: input.type,
        previousQuantity,
        quantityChange: quantity - previousQuantity,
        quantity,
        status: getStockStatus(quantity, low, gettingLow),
        lowStockThreshold: low,
        gettingLowThreshold: gettingLow,
      });

      // A count that matches the current stock changes nothing and writes no history
      if (change === 0) {
        result = {
          success: true,
          message: "Stock already matches your count",
          data: toData(
            previousQuantity,
            null,
            current?.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
            current?.gettingLowThreshold ?? DEFAULT_GETTING_LOW_THRESHOLD,
          ),
        };
        return;
      }

      let level;

      if (current) {
        // The quantity must still be what we read: otherwise someone changed it in between
        level = await StockLevelModel.findOneAndUpdate(
          { ...key, quantity: previousQuantity },
          { $set: { quantity: newQuantity } },
          { new: true, session },
        );

        if (!level) {
          result = CONFLICT;
          return;
        }
      } else {
        const inserted = await StockLevelModel.insertMany(
          [{ ...key, quantity: newQuantity }],
          { session },
        );
        level = inserted[0];
      }

      const movements = await StockMovementModel.insertMany(
        [
          {
            businessId: bid,
            productId: pid,
            locationId: lid,
            type: input.type,
            quantityChange: change,
            balanceAfter: newQuantity,
            createdBy: userId,
            ...(input.type === "damaged" ? { reason: input.reason } : {}),
            ...(input.note ? { note: input.note } : {}),
          },
        ],
        { session },
      );

      result = {
        success: true,
        message: MESSAGES[input.type],
        data: toData(
          level.quantity,
          movements[0]._id.toString(),
          level.lowStockThreshold ?? DEFAULT_LOW_STOCK_THRESHOLD,
          level.gettingLowThreshold ?? DEFAULT_GETTING_LOW_THRESHOLD,
        ),
      };
    });
  } catch (error) {
    // Two requests created the first stock row for this product and location at the same moment
    if ((error as { code?: number })?.code === 11000) return CONFLICT;
    throw error;
  } finally {
    await session.endSession();
  }

  if (!result) throw new Error("Could not adjust the stock");
  return result;
};
