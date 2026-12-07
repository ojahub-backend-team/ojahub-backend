import BusinessModel from "../models/business.model.js";
import SubscriptionModel from "../models/subscription.model.js";
import { getReportedOnboardingStep } from "../utils/onboardingProgress.js";

//The frontend sees ONE number from 0 to 4.
// The business keeps its own progress (0 to 3); 4 also needs the user's plan.
export const getReportedStepForUser = async (
  userId: string,
  businessId?: string | null,
): Promise<number> => {
  if (!businessId) return 0;

  const [business, subscription] = await Promise.all([
    BusinessModel.findOne({_id: businessId, owner: userId}).select(
      "onboardingStep",
    ),
    SubscriptionModel.exists({userId}),
  ]);

  return getReportedOnboardingStep(
    business?.onboardingStep ?? 0,
    Boolean(subscription),
  );
};