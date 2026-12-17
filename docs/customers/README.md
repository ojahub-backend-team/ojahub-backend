# Customers and sales

All endpoints require an authenticated session and a business. Mutations also
require an active subscription. Amounts are integer kobo.

## Customers

`POST /api/customers` creates a customer from `name`, `phone`, and optional
`email` and `address`. Phone formatting characters (spaces, parentheses,
periods, and hyphens) are removed before storage. Numbers must contain 7–15
digits, optionally prefixed with `+`; national and international formats are
not converted between country codes.

`GET /api/customers?page=1&limit=20&includeInactive=false&productId=<id>`
returns customers and business-wide summary statistics:

- `pagination.total` is the count matching the active/inactive list filter.
- `summary.totalCustomers`, `activeCustomers`, and `inactiveCustomers` cover
  all customers in the business.
- `summary.totalMoneyOwedKobo` is the sum of unpaid sale balances, including
  inactive customers.
- `summary.priceTierCustomerCounts` counts distinct customers with at least
  one sale at each recorded product tier. Supplying `productId` limits these
  tier counts to that product. Each listed customer also includes
  `moneyOwedKobo`; with `productId`, it includes `productTierHistory` for that
  product.

The list defaults to active customers. Set `includeInactive=true` to include
deactivated customers. `limit` is capped at 100. `GET /api/customers/:id`
includes that customer's current `moneyOwedKobo`.

`PATCH /api/customers/:id` updates non-empty customer fields.
`PATCH /api/customers/:id/deactivate` deactivates a customer, and
`PATCH /api/customers/:id/reactivate` restores one. Phone numbers are unique
among active customers in the same business; reactivation conflicts if another
active customer now uses that phone.

## Sales and payments

`POST /api/customers/:customerId/sales` records a sale:

```json
{
  "locationId": "24-character-object-id",
  "items": [
    { "productId": "24-character-object-id", "quantity": 3 }
  ],
  "amountPaidKobo": 0,
  "note": "Optional initial-payment note"
}
```

The sale uses the highest product price-tier `minimumQuantity` that does not
exceed the item quantity. It stores a snapshot of the tier, unit price, and
line total. A product with no applicable tier cannot be sold. Sales deduct
stock and create `StockMovement` records in the same MongoDB transaction; the
database must support transactions (for example, MongoDB Atlas or a replica
set).

`GET /api/customers/:customerId/sales?page=1&limit=20` returns paginated sales
with a payment count and latest-payment timestamp. Payment entries are stored
separately and can be retrieved with
`GET /api/customers/:customerId/sales/:saleId/payments?page=1&limit=20`.

`POST /api/customers/:customerId/sales/:saleId/payments` records a payment:

```json
{
  "amountKobo": 50000,
  "note": "Optional payment note"
}
```

Payments cannot exceed the sale's outstanding balance. There are currently no
sale-void, refund, or stock-return endpoints.

## Product price tiers

Each product may configure one tier per category: `Retail`,
`Semi-wholesale`, or `Bulk Importer`. `minimumQuantity` and `unitPrice` remain
product-specific. Thresholds must increase in category order. For each sale
line, the highest threshold not exceeding that line's quantity determines its
tier and unit price; classification is per sale, not lifetime customer volume.
Sale records preserve the selected category and price if the product is later
repriced.

Existing product documents must be migrated from lowercase or custom tier
names to the exact category labels before those products are edited. The sale
flow accepts casing variations of the three known labels and stores the
canonical label, but unknown legacy names are rejected.

## Database indexes

Automatic index creation is disabled in production. Apply and verify the
customer active-phone uniqueness and pagination indexes, plus the customer
sale, customer payment, and stock-movement sale-reference indexes, through the
deployment's database index procedure before enabling this flow.
