# Price profiles API

Base URL: `/api/price-profiles`. Every route needs the `_ojahub` session cookie (send credentials:
`credentials: "include"` in fetch, `withCredentials: true` in axios). Responses use the standard shapes:
success `{ success: true, message, body }` and error `{ success: false, message, details? }`.

Everything is scoped to the user's ACTIVE business (change it with `PUT /api/businesses/active`).
A profile that belongs to another business is answered as 404, exactly like one that does not exist.

## What a price profile is

A price profile names a kind of customer. Every business has three standard profiles, created
automatically when the business is created:

| code | name | isDefault | defaultDiscountPercentage |
| --- | --- | --- | --- |
| retail | Retail | true | 0 |
| semi_wholesale | Semi-wholesale | false | 8 |
| bulk_importer | Bulk importer | false | 20 |

- `code` is stable and never changes, even when the trader renames the profile. Use `code` (or `_id`) in
  the app, not the display `name`.
- `Retail` is the default profile. It cannot be changed to another profile through the API.
- Product prices point at a profile by its `_id`. How prices are stored is described in the products docs.
- Profiles cannot be added or deleted yet (see "Not available yet").

| Method | Route | What it does |
| --- | --- | --- |
| GET | /api/price-profiles | Lists the business's profiles (paginated, searchable) |
| GET | /api/price-profiles/:profileId | One profile |
| PUT | /api/price-profiles/:profileId | Renames a profile or changes its description or default discount |

## GET /api/price-profiles

Query (all optional):

| Param | Values |
| --- | --- |
| search | Text. Matches the name, description or code, capital letters ignored |
| page | Whole number, 1 or more. Default 1 |
| limit | Whole number from 1 to 100. Default 10 |

Order: the default profile first, then by `defaultDiscountPercentage` from lowest to highest. The order can
change when a discount is edited, so do not depend on a profile's position.

If a business has no profiles at all (it should not happen), the first call creates the three standard ones.
After that, reading never writes anything.

```json
{
  "success": true,
  "message": "Price profiles retrieved successfully",
  "body": {
    "profiles": [
      {
        "_id": "6b1926e9a9035feff47465d7",
        "businessId": "6b17b6660584f5d13b4fe84b",
        "code": "retail",
        "name": "Retail",
        "description": "Standard retail customer pricing",
        "defaultDiscountPercentage": 0,
        "isDefault": true,
        "createdAt": "2026-12-09T10:01:12.916Z",
        "updatedAt": "2026-12-09T10:01:12.916Z",
        "__v": 0
      },
      {
        "_id": "6b1926e9a9035feff47465d8",
        "businessId": "6b17b6660584f5d13b4fe84b",
        "code": "semi_wholesale",
        "name": "Semi-wholesale",
        "description": "Semi-wholesale customer pricing",
        "defaultDiscountPercentage": 8,
        "isDefault": false,
        "createdAt": "2026-12-09T10:01:12.916Z",
        "updatedAt": "2026-12-09T10:01:12.916Z",
        "__v": 0
      },
      {
        "_id": "6b1926e9a9035feff47465d9",
        "businessId": "6b17b6660584f5d13b4fe84b",
        "code": "bulk_importer",
        "name": "Bulk importer",
        "description": "Bulk importer customer pricing",
        "defaultDiscountPercentage": 20,
        "isDefault": false,
        "createdAt": "2026-12-09T10:01:12.916Z",
        "updatedAt": "2026-12-09T10:01:12.916Z",
        "__v": 0
      }
    ],
    "pagination": { "totalProfiles": 3, "currentPage": 1, "totalPages": 1, "pageSize": 10 }
  }
}
```

`businessId` and `__v` are internal fields. The app can ignore them.

Searching, for example `?search=bulk`, returns the same shape with only the matching profiles
(and `totalProfiles` counts only those).

## GET /api/price-profiles/:profileId

```json
{
  "success": true,
  "message": "Price profile retrieved successfully",
  "body": {
    "profile": {
      "_id": "6b1926e9a9035feff47465d9",
      "businessId": "6b17b6660584f5d13b4fe84b",
      "code": "bulk_importer",
      "name": "Bulk importer",
      "description": "Bulk importer customer pricing",
      "defaultDiscountPercentage": 20,
      "isDefault": false,
      "createdAt": "2026-12-09T10:01:12.916Z",
      "updatedAt": "2026-12-09T10:01:12.916Z",
      "__v": 0
    }
  }
}
```

## PUT /api/price-profiles/:profileId

Send at least one of these fields. Nothing else is accepted.

| Field | Rule |
| --- | --- |
| name | Text of 2 to 100 characters (spaces at the ends are trimmed). Must not match another profile of the same business exactly |
| description | Text of up to 500 characters |
| defaultDiscountPercentage | A number from 0 to 100 |

Sending any other field (for example `code` or `isDefault`) is rejected with 400. A request with no
fields is rejected too.

Example body: `{ "defaultDiscountPercentage": 25 }`

```json
{
  "success": true,
  "message": "Price profile updated successfully",
  "body": {
    "profile": {
      "_id": "6b1926e9a9035feff47465d9",
      "businessId": "6b17b6660584f5d13b4fe84b",
      "code": "bulk_importer",
      "name": "Bulk importer",
      "description": "Bulk importer customer pricing",
      "defaultDiscountPercentage": 25,
      "isDefault": false,
      "createdAt": "2026-12-09T10:01:12.916Z",
      "updatedAt": "2026-12-09T10:07:44.180Z",
      "__v": 0
    }
  }
}
```

## Errors

| Status | Message / code | When |
| --- | --- | --- |
| 401 | Access denied. Please log in. | No session: send the user to login |
| 403 | `details.code` = `ONBOARDING_REQUIRED` | The user has no business yet |
| 403 | `details.code` = `SUBSCRIPTION_EXPIRED` or `SUBSCRIPTION_REQUIRED` | PUT only: reading stays allowed when a plan has ended |
| 400 | Validation failed, with `details: [{ field, message }]` | A bad body on PUT |
| 400 | Invalid price profile query parameters, with `details` as an object keyed by field | A bad `page`, `limit` or `search` on the list |
| 400 | Invalid price profile ID | The ID is not a valid ID |
| 404 | Price profile not found | Unknown ID, or a profile of another business |
| 409 | A price profile with this name already exists | PUT with a name another profile already has |

Notes for the frontend
- Validation messages for the body are the validator's own wording. Show your own text based on `details[].field`.
- An unknown or empty body returns `details` entries whose `field` is an empty string (they apply to the whole body).
- The two 400 shapes differ: body errors are a list, and list-query errors are an object keyed by field name.
- The name check is an exact match, so "retail" and "Retail" count as different names.

## Not available yet

- Adding a custom profile and deleting a profile. The design shows an "Add a profile" button, but only
  the three standard profiles exist.
- Linking a customer to a profile: the customers module has not been built.

## Open questions (product owner)

1. Are the three profiles fixed, or can a trader create their own?
2. What does `defaultDiscountPercentage` do? Today it is stored and shown, and the price of a product at
   each profile is set explicitly on the product. It is probably meant to pre-fill those prices.