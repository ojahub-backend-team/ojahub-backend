export const MAX_BUSINESS_STEP = 3;

// The frontend still sees ONE onboarding number from 0 to 4.
// 4 means: this business finished steps 1 to 3 AND the user has chosen a plan.
// A second business therefore only needs steps 1 to 3, because the plan belongs to the user.

export const getReportedOnboardingStep = (
  businessStep: number,
  hasSubscription: boolean,
): number =>
  hasSubscription && businessStep >= MAX_BUSINESS_STEP ? 4 : businessStep;
