import BusinessModel from "../models/business.model.js";
import LocationModel from "../models/location.model.js";
import ProductModel from "../models/product.model.js";
import StockLevelModel from "../models/stockLevel.model.js";
import SubscriptionModel from "../models/subscription.model.js";
import UserModel from "../models/user.model.js";
import { getReportedOnboardingStep } from "../utils/onboardingProgress.js";

type OnboardingState = {
  onboardingStep: number;
  business: {
    _id: string;
    name: string;
    category?: string;
    businessLocation?: string;
  } | null;
  location: {
    _id: string;
    name: string;
    type: string;
    address: string;
  } | null;
  product: {
    _id: string;
    name: string;
    unit: string;
    priceKobo: number | null;
    quantity: number | null;
  } | null;
};

type StateResult =
  | { success: true; state: OnboardingState }
  | { success: false; status: number; message: string };

export const getOnboardingStateService = async (
  userId: string,
): Promise<StateResult> => {
  const user = await UserModel.findById(userId).select("businessId");

  if (!user) {
    return { success: false, status: 404, message: "User not found" };
  }

  // The active business must belong to this user
  const business = user.businessId
    ? await BusinessModel.findOne({ _id: user.businessId, owner: user._id })
    : null;

  // Nothing saved yet: a normal answer, not an error
  if (!business) {
    return {
      success: true,
      state: {
        onboardingStep: 0,
        business: null,
        location: null,
        product: null,
      },
    };
  }

  // Every lookup is filtered by the business we just proved the user owns
  const [location, product, subscription] = await Promise.all([
    LocationModel.findOne({ businessId: business._id, isDefault: true }),
    ProductModel.findOne({ businessId: business._id, source: "onboarding" }),
    SubscriptionModel.exists({ userId: user._id }),
  ]);

  const stock =
    product && location
      ? await StockLevelModel.findOne({
          productId: product._id,
          locationId: location._id,
        })
      : null;

  return {
    success: true,
    state: {
      onboardingStep: getReportedOnboardingStep(
        business.onboardingStep,
        Boolean(subscription),
      ),
      business: {
        _id: business._id.toString(),
        name: business.name,
        category: business.category,
        businessLocation: business.businessLocation,
      },
      location: location
        ? {
            _id: location._id.toString(),
            name: location.name,
            type: location.type,
            address: location.address,
          }
        : null,
      product: product
        ? {
            _id: product._id.toString(),
            name: product.name,
            unit: product.unit,
            priceKobo: product.priceTiers?.[0]?.unitPrice ?? null,
            quantity: stock ? stock.quantity : null,
          }
        : null,
    },
  };
};
