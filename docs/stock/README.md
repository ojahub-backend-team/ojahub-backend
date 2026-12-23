# Stock API

Base URL: `/api/stock`. Every route needs the `_ojahub` session cookie (send credentials:
`credentials: "include"` in fetch, `withCredentials: true` in axios). Responses use the standard shapes:
success `{ success: true, message, body }` and error `{ success: false, message, details? }`.

Everything is scoped to the user's ACTIVE business (change it with `PUT /api/businesses/active`).
A product or location of another business is answered as 404, exactly like one that does not exist.

| Method | Route | What it does |
| --- | --- | --- |
| POST | /api/stock/adjust | Adds stock, fixes a count, or removes damaged stock for one product at one location |

Moving stock between two locations is a different feature: see the stock transfers docs.

## Opening stock when a product is created

The product create route accepts an `openingStock` list: one entry per location, each with the `locationId` and the
`quantity` in stock there. A location can appear only once, and entries with quantity 0 are skipped.
The product and its stock are saved together or not at all. Details are in the products docs.

## POST /api/stock/adjust

One route for the three tabs of the "Add or adjust stock" screen.

| Field | Rule |
| --- | --- |
| productId | A product of this business that is active. Required |
| locationId | A location of this business that is active. Required |
| type | `new_stock`, `count_correction` or `damaged`. Required |
| quantity | A whole number. What it means depends on `type` (below) |
| reason | Required only when `type` is `damaged`: `damaged`, `stolen`, `expired` or `other` |
| note | Optional text of up to 300 characters |

What `quantity` means:

| type | Tab | quantity | Allowed values |
| --- | --- | --- | --- |
| new_stock | New stock | How many units arrived. They are added | 1 or more |
| count_correction | Fix count | The number counted on the shelf. The stock is set to this number | 0 or more |
| damaged | Damaged | How many units were lost or damaged. They are removed | 1 or more |

Stock can never go below zero. A product that has no stock row at that location yet is treated as having 0.
Each change is saved together with a movement in the stock history, in one step: both happen or neither does.

If a fix-count request gives the same number as the current stock, nothing changes: the answer is 200 with
`changed: false`, and no history entry is written.

### Response

| Field | Meaning |
| --- | --- |
| changed | `false` only when a count matched the current stock |
| movementId | The history entry that was written, or `null` when nothing changed |
| previousQuantity, quantityChange, quantity | The "15 -> 55" preview: the stock before, the difference, and the stock now |
| status | `out_of_stock`, `low_stock`, `getting_low` or `in_stock` |
| lowStockThreshold, gettingLowThreshold | The numbers this stock row uses (the defaults are 15 and 30) |

The reason and the note are saved in the history but are not repeated in this response.

Example: add stock. Body `{ "productId": "6b1bf08351f123f3199efffa", "locationId": "6b15b4ddceebace00d35ee3f", "type": "new_stock", "quantity": 10, "note": "Supplier delivery" }`

```json
{
  "success": true,
  "message": "Stock added",
  "body": {
    "changed": true,
    "movementId": "6b2b0dbdbdbc0ae9f316b373",
    "product": { "_id": "6b1bf08351f123f3199efffa", "name": "Lace Fabric", "unit": "yard" },
    "location": { "_id": "6b15b4ddceebace00d35ee3f", "name": "Main Shop" },
    "type": "new_stock",
    "previousQuantity": 20,
    "quantityChange": 10,
    "quantity": 30,
    "status": "getting_low",
    "lowStockThreshold": 15,
    "gettingLowThreshold": 30
  }
}
```

Example: damaged stock. Body `{ ..., "type": "damaged", "quantity": 2, "reason": "stolen" }` returns the message
"Stock removed", with `previousQuantity` 30, `quantityChange` -2 and `quantity` 28.

Example: fix a count. Body `{ "productId": "6b15b507ceebace00d35ee42", "locationId": "6b19f9c41cbcdc23327a7faf", "type": "count_correction", "quantity": 13 }`

```json
{
  "success": true,
  "message": "Stock count corrected",
  "body": {
    "changed": true,
    "movementId": "6b2b10c2bdbc0ae9f316b375",
    "product": { "_id": "6b15b507ceebace00d35ee42", "name": "Ankara Fabric", "unit": "bundle" },
    "location": { "_id": "6b19f9c41cbcdc23327a7faf", "name": "Maza Maza Warehouse" },
    "type": "count_correction",
    "previousQuantity": 10,
    "quantityChange": 3,
    "quantity": 13,
    "status": "low_stock",
    "lowStockThreshold": 15,
    "gettingLowThreshold": 30
  }
}
```

Example: the same count sent again returns the message "Stock already matches your count", with `changed: false`,
`movementId: null` and `quantityChange: 0`.

### Stock status

| status | Rule |
| --- | --- |
| out_of_stock | quantity is 0 |
| low_stock | above 0 and at or below `lowStockThreshold` |
| getting_low | above `lowStockThreshold` and at or below `gettingLowThreshold` |
| in_stock | above `gettingLowThreshold` |

Show the status as text as well as a colour.

## Errors

| Status | Message / code | When |
| --- | --- | --- |
| 401 | Access denied. Please log in. | No session: send the user to login |
| 403 | `details.code` = `ONBOARDING_REQUIRED` | The user has no business yet |
| 403 | `details.code` = `SUBSCRIPTION_EXPIRED` or `SUBSCRIPTION_REQUIRED` | The route changes stock, so it is blocked when a plan has ended |
| 400 | Validation failed, with `details: [{ field, message }]` | A missing or invalid field, a damaged request without a `reason`, a quantity of 0 for new stock or damaged, or a negative count |
| 404 | Product not found | Unknown ID, a deleted product, or a product of another business |
| 404 | Location not found | Unknown ID, an inactive location, or a location of another business |
| 409 | Only N in stock at this location | A damaged request for more than is in stock (N is the real number) |
| 409 | Stock changed at the same moment. Please try again | Two changes to the same stock at the same time. Try again |

Validation messages are the validator's own wording. Show your own text based on `details[].field`.

## Not available yet

- Reading the stock of one product at every location, and a stock list with status markers for the products screen.
- Reading the movement history. The history is recorded for every change but cannot be read yet.
- Changing the low-stock thresholds of a product.