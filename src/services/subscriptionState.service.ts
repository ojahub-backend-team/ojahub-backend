import SubscriptionModel from "../models/subscription.model.js";
import BusinessModel from "../models/business.model.js";
import UserModel from "../models/user.model.js";
import {
  PLANS,
  SUBSCRIPTION_PLAN_IDS,
  FREE_TRIAL_PLAN_ID,
  TRIAL_DAYS,
  type PlanId,
} from "../config/plans.js";
import {
  toSubscriptionDto,
  type SubscriptionDto,
} from "./subscription.service.js";
import type { SubscriptionStatus } from "../utils/subscriptionStatus.js";

export type SubscriptionState = {
  status: SubscriptionStatus | "none";
  canWrite: boolean;
  subscription: SubscriptionDto | null;
};

const NO_SUBSCRIPTION: SubscriptionState = {
  status: "none",
  canWrite: false,
  subscription: null,
};

// The subscription belongs to the user, so every answer starts here
export const getSubscriptionStateForUserId = async (
  userId: string,
): Promise<SubscriptionState> => {
  const sub = await SubscriptionModel.findOne({ userId });

  if (!sub) {
    return NO_SUBSCRIPTION;
  }

  const dto = toSubscriptionDto(sub);

  return {
    status: dto.status,
    canWrite: dto.status !== "expired",
    subscription: dto,
  };
};

//Used by the expiry gate: business -> its owner -> the owner's subscription
export const getSubscriptionStateForBusiness = async (
  businessId: string,
): Promise<SubscriptionState> => {
  const business = await BusinessModel.findById(businessId).select("owner");

  if (!business?.owner) {
    return NO_SUBSCRIPTION;
  }

  return getSubscriptionStateForUserId(business.owner.toString());
};

type StateResult =
  | { success: true; state: SubscriptionState }
  | { success: false; status: number; message: string };

export const getSubscriptionStateForUserService = async (
  userId: string,
): Promise<StateResult> => {
  const user = await UserModel.findById(userId).select("businessId");

  if (!user) {
    return {
      success: false,
      status: 404,
      message: "User not found",
    };
  }

  if (!user.businessId) {
    return {
      success: false,
      status: 403,
      message: "Add your business details first",
    };
  }

  const state = await getSubscriptionStateForUserId(userId);

  return { success: true, state };
};

export const listPlans = () => ({
  trialDays: TRIAL_DAYS,
  plans: SUBSCRIPTION_PLAN_IDS.map((id) => {
    if (id === FREE_TRIAL_PLAN_ID) {
      return {
        id,
        label: "Free Trial",
        priceKobo: 0,
        months: 0,
      };
    }

    const paidPlan = PLANS[id as PlanId];

    return {
      id,
      label: paidPlan.label,
      priceKobo: paidPlan.priceKobo,
      months: paidPlan.months,
    };
  }),
});
