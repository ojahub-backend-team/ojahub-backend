import {
  PRODUCT_PRICE_TIERS,
  type ProductPriceTier,
} from "../models/product.model.js";

export type QuantityPriceTier = {
  tierName: string;
  minimumQuantity: number;
  unitPrice: number;
};

export type SelectedPriceTier = Omit<QuantityPriceTier, "tierName"> & {
  tierName: ProductPriceTier;
};

export class AmbiguousPriceTierError extends Error {
  constructor() {
    super("Multiple price tiers have the same minimum quantity");
    this.name = "AmbiguousPriceTierError";
  }
}

export class UnsupportedPriceTierError extends Error {
  constructor() {
    super("Price tier is not a supported customer category");
    this.name = "UnsupportedPriceTierError";
  }
}

export const selectPriceTier = (
  tiers: readonly QuantityPriceTier[],
  quantity: number,
): SelectedPriceTier | null => {
  const eligibleTiers = tiers
    .filter((tier) => quantity >= tier.minimumQuantity)
    .sort((left, right) => right.minimumQuantity - left.minimumQuantity);
  const selectedTier = eligibleTiers[0];

  if (
    selectedTier &&
    eligibleTiers[1]?.minimumQuantity === selectedTier.minimumQuantity
  ) {
    throw new AmbiguousPriceTierError();
  }

  if (!selectedTier) return null;

  const tierName = PRODUCT_PRICE_TIERS.find(
    (category) =>
      category.toLowerCase() === selectedTier.tierName.trim().toLowerCase(),
  );
  if (!tierName) throw new UnsupportedPriceTierError();

  return { ...selectedTier, tierName };
};
