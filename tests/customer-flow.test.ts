import assert from "node:assert/strict";
import test from "node:test";
import {
  createCustomerSchema,
  createCustomerSaleSchema,
  customerListQuerySchema,
  updateCustomerSchema,
} from "../src/validators/customer.validator.ts";
import ProductModel from "../src/models/product.model.ts";
import { selectPriceTier } from "../src/utils/priceTier.ts";

test("price selection uses the highest eligible minimum quantity", () => {
  const tier = selectPriceTier(
    [
      { tierName: "Bulk Importer", minimumQuantity: 10, unitPrice: 800 },
      { tierName: "Retail", minimumQuantity: 1, unitPrice: 1000 },
      { tierName: "Semi-wholesale", minimumQuantity: 5, unitPrice: 900 },
    ],
    7,
  );

  assert.equal(tier?.tierName, "Semi-wholesale");
});

test("price selection reports no eligible tier and rejects ambiguous thresholds", () => {
  assert.equal(
    selectPriceTier(
      [{ tierName: "Bulk Importer", minimumQuantity: 10, unitPrice: 800 }],
      2,
    ),
    null,
  );
  assert.throws(
    () =>
      selectPriceTier(
        [
          { tierName: "Retail", minimumQuantity: 5, unitPrice: 800 },
          { tierName: "Semi-wholesale", minimumQuantity: 5, unitPrice: 700 },
        ],
        5,
      ),
    /same minimum quantity/,
  );
});

test("price selection normalizes legacy casing and rejects unknown categories", () => {
  assert.equal(
    selectPriceTier(
      [{ tierName: "retail", minimumQuantity: 1, unitPrice: 1000 }],
      1,
    )?.tierName,
    "Retail",
  );
  assert.throws(
    () =>
      selectPriceTier(
        [{ tierName: "Wholesale", minimumQuantity: 1, unitPrice: 900 }],
        1,
      ),
    /supported customer category/,
  );
});

test("product schema enforces category enums and increasing thresholds", async () => {
  const validProduct = new ProductModel({
    businessId: "507f1f77bcf86cd799439011",
    name: "Test product",
    unit: "piece",
    priceTiers: [
      { tierName: "Retail", minimumQuantity: 1, unitPrice: 1000 },
      { tierName: "Semi-wholesale", minimumQuantity: 10, unitPrice: 900 },
      { tierName: "Bulk Importer", minimumQuantity: 50, unitPrice: 800 },
    ],
  });
  await assert.doesNotReject(validProduct.validate());

  const invalidOrder = new ProductModel({
    businessId: "507f1f77bcf86cd799439011",
    name: "Invalid order",
    unit: "piece",
    priceTiers: [
      { tierName: "Retail", minimumQuantity: 10, unitPrice: 1000 },
      { tierName: "Semi-wholesale", minimumQuantity: 5, unitPrice: 900 },
    ],
  });
  await assert.rejects(invalidOrder.validate());

  const invalidCategory = new ProductModel({
    businessId: "507f1f77bcf86cd799439011",
    name: "Invalid category",
    unit: "piece",
    priceTiers: [
      { tierName: "retail", minimumQuantity: 1, unitPrice: 1000 },
    ],
  });
  await assert.rejects(invalidCategory.validate());
});

test("customer updates reject empty patches", () => {
  assert.equal(updateCustomerSchema.safeParse({}).success, false);
});

test("customer phone formats normalize before uniqueness checks", () => {
  const parsed = createCustomerSchema.safeParse({
    name: "Customer",
    phone: "+234 (801) 234-5678",
  });

  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.phone, "+2348012345678");
});

test("customer list query defaults and validates page limits", () => {
  const parsed = customerListQuerySchema.safeParse({ page: "2" });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.page, 2);
    assert.equal(parsed.data.limit, 20);
    assert.equal(parsed.data.includeInactive, false);
  }
  assert.equal(
    customerListQuerySchema.safeParse({ limit: "101" }).success,
    false,
  );
});

test("sale validation catches duplicate products regardless of ID case", () => {
  const productId = "ABCDEF0123456789ABCDEF01";
  const result = createCustomerSaleSchema.safeParse({
    locationId: "abcdef0123456789abcdef02",
    items: [
      { productId, quantity: 1 },
      { productId: productId.toLowerCase(), quantity: 2 },
    ],
  });

  assert.equal(result.success, false);
});
