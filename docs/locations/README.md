# Locations API

Base URL: `/api/locations`. Every route needs the `_ojahub` session cookie (send credentials:
`credentials: "include"` in fetch, `withCredentials: true` in axios). Responses use the standard shapes:
success `{ success: true, message, body }` and error `{ success: false, message, details? }`.

Everything is scoped to the user's ACTIVE business (change it with `PUT /api/businesses/active`).
A location that belongs to another business is answered as 404, exactly like one that does not exist.

| Method | Route | What it does |
| --- | --- | --- |
| GET | /api/locations | Lists the business's locations, with a stock summary for each |
| GET | /api/locations/:locationId | One location with the products stocked there and their status |
| PUT | /api/locations/:locationId/default | Makes a location the business's default |

## GET /api/locations

Query (all optional):

| Param | Values |
| --- | --- |
| type | `shop` or `warehouse` |
| isActive | `true` or `false` |

Sorted with the default location first, then by name (capital letters ignored).

```json
{
  "success": true,
  "message": "Your locations",
  "body": {
    "locations": [
      {
        "_id": "6b15b4ddceebace00d35ee3f",
        "name": "Main Shop",
        "type": "shop",
        "address": "Balogun Market, Lagos Island",
        "isDefault": true,
        "isActive": true,
        "stock": { "productCount": 2, "totalUnits": 50, "lowStockCount": 0 }
      },
      {
        "_id": "6b19f9c41cbcdc23327a7faf",
        "name": "Maza Maza Warehouse",
        "type": "warehouse",
        "address": "Maza Maza, Lagos",
        "isDefault": false,
        "isActive": true,
        "stock": { "productCount": 2, "totalUnits": 15, "lowStockCount": 2 }
      }
    ]
  }
}
```

| `stock` field | Meaning |
| --- | --- |
| productCount | Products that still have units here (more than 0) |
| totalUnits | Total units of all products here |
| lowStockCount | Stock rows at or below their low-stock threshold, including rows at 0 |

Products that were deleted are never counted. A location with no stock returns all three as 0.
An empty business returns `"locations": []`.

## GET /api/locations/:locationId

Query (optional): `page` (default 1) and `limit` (default 50, maximum 100). Items are sorted by product name.

```json
{
  "success": true,
  "message": "Location details",
  "body": {
    "location": {
      "_id": "6b15b4ddceebace00d35ee3f",
      "name": "Main Shop",
      "type": "shop",
      "address": "Balogun Market, Lagos Island",
      "isDefault": true,
      "isActive": true,
      "stock": { "productCount": 2, "totalUnits": 50, "lowStockCount": 0 }
    },
    "items": [
      {
        "productId": "6b15b507ceebace00d35ee42",
        "name": "Ankara Fabric",
        "unit": "bundle",
        "imageUrl": null,
        "quantity": 30,
        "lowStockThreshold": 15,
        "gettingLowThreshold": 30,
        "status": "getting_low"
      }
    ],
    "pagination": { "totalItems": 2, "currentPage": 1, "totalPages": 1, "pageSize": 50 }
  }
}
```

`imageUrl` is `null` when the product has no photo.

### Stock status

Each stock row has its own thresholds (the defaults are 15 and 30).

| status | Rule |
| --- | --- |
| out_of_stock | quantity is 0 |
| low_stock | above 0 and at or below `lowStockThreshold` |
| getting_low | above `lowStockThreshold` and at or below `gettingLowThreshold` |
| in_stock | above `gettingLowThreshold` |

Show the status as a label as well as a colour.

## POST /api/locations

Body: `name`, `type` (`shop` or `warehouse`) and `address`, all required.
Returns **201**. The new location is never the default (the default is created at onboarding step 2).
This response does not include `isActive` or `stock`: a new location is active and holds no stock.

```json
{
  "success": true,
  "message": "Location created successfully",
  "body": {
    "location": {
      "_id": "6b19ada2fa2ce0b6d88d8d6a",
      "name": "Warehouse One",
      "type": "warehouse",
      "address": "Ikeja Industrial Estate, Lagos",
      "isDefault": false
    }
  }
}
```

## PUT /api/locations/:locationId/default

Makes a location the default one for the business ("main location"). No body is needed.
The old default is unset in the same step, so a business always has exactly one default.
Calling it on the location that is already the default changes nothing and still returns 200.
A location that has been deactivated cannot become the default (409).

The list puts the default location first. During onboarding, the location step edits the default location,
so the frontend should only call `PUT /api/onboarding/location` while the user is still in onboarding.

```json
{
  "success": true,
  "message": "Default location changed",
  "body": {
    "location": {
      "_id": "6b19f9c41cbcdc23327a7faf",
      "name": "Maza Maza Warehouse",
      "type": "warehouse",
      "address": "Maza Maza, Lagos",
      "isDefault": true,
      "isActive": true
    }
  }
}
```



## Errors

| Status | Message / code | When |
| --- | --- | --- |
| 401 | Access denied. Please log in. | No session: send the user to login |
| 403 | `details.code` = `ONBOARDING_REQUIRED` | The user has no business yet |
| 403 | `details.code` = `SUBSCRIPTION_EXPIRED` or `SUBSCRIPTION_REQUIRED` | POST only: reading stays allowed when a plan has ended |
| 400 | Validation failed, with `details: [{ field, message }]` | A bad query value or body |
| 404 | Location not found | Malformed ID, unknown ID, or a location of another business |
| 409 | A location with this name already exists | POST with a name already used (capitals ignored) |
| 409 | Activate this location before making it the default | PUT default on a deactivated location |
| 409 | The default location was changed at the same moment. Please try again | Two requests changed the default at the same time |


Editing a location, making another one the default, deactivating it, and deleting it.