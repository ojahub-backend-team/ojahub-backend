# Stock transfers API

Base URL: `/api/stock-transfers`. Every route needs the `_ojahub` session cookie (send credentials:
`credentials: "include"` in fetch, `withCredentials: true` in axios). Responses use the standard shapes:
success `{ success: true, message, body }` and error `{ success: false, message, details? }`.

Everything is scoped to the user's ACTIVE business (change it with `PUT /api/businesses/active`).
A transfer that belongs to another business is answered as 404, exactly like one that does not exist.

## How a transfer works

A transfer moves stock from one location to another in three steps (the PRD's state machine):

| status | statusLabel | What it means | Stock |
| --- | --- | --- | --- |
| requested | Pending | The transfer is saved, nothing has moved | Unchanged |
| in_transit | In transit | The goods are on the way | Taken from the origin when it is sent |
| received | Received | Someone confirmed the goods arrived | Added to the destination when it is received |
| cancelled | Cancelled | A pending transfer was cancelled | Never moved |

Each transfer has a readable reference such as `TRF-0004`, numbered per business. Older transfers may have none
(`reference` is then `null`).

| Method | Route | What it does |
| --- | --- | --- |
| GET | /api/stock-transfers | Lists transfers, with column counts for the board |
| GET | /api/stock-transfers/:transferId | One transfer with its items, progress and the buttons to show |
| POST | /api/stock-transfers | Creates a transfer ("Save for later"). Moves no stock |
| POST | /api/stock-transfers/:transferId/dispatch | Sends it: takes the stock from the origin |
| POST | /api/stock-transfers/:transferId/receive | Confirms receipt: adds the stock to the destination |
| POST | /api/stock-transfers/:transferId/cancel | Cancels a pending transfer |

## GET /api/stock-transfers

Query (all optional):

| Param | Values |
| --- | --- |
| status | `requested`, `in_transit`, `received` or `cancelled` |
| page | Whole number, 1 or more. Default 1 |
| limit | Whole number from 1 to 100. Default 20 |

Newest first. `counts` always covers every status, whatever filter is used, so the board's column totals do not
change when a filter is applied.

```json
{
  "success": true,
  "message": "Your stock transfers",
  "body": {
    "counts": { "requested": 1, "in_transit": 0, "received": 1, "cancelled": 2 },
    "transfers": [
      {
        "_id": "6b1d5fd65ae410fc93cf6fbc",
        "reference": "TRF-0004",
        "status": "requested",
        "statusLabel": "Pending",
        "source": { "_id": "6b15b4ddceebace00d35ee3f", "name": "Main Shop" },
        "destination": { "_id": "6b19f9c41cbcdc23327a7faf", "name": "Maza Maza Warehouse" },
        "itemsCount": 2,
        "totalUnits": 10,
        "notes": null,
        "createdAt": "2026-12-12T14:53:10.868Z",
        "dispatchedAt": null,
        "receivedAt": null,
        "cancelledAt": null
      },
      {
        "_id": "6b19fed41cbcdc23327a7fb1",
        "reference": "TRF-0002",
        "status": "received",
        "statusLabel": "Received",
        "source": { "_id": "6b15b4ddceebace00d35ee3f", "name": "Main Shop" },
        "destination": { "_id": "6b19f9c41cbcdc23327a7faf", "name": "Maza Maza Warehouse" },
        "itemsCount": 1,
        "totalUnits": 10,
        "notes": "Test transfer 2",
        "createdAt": "2026-12-10T01:22:28.934Z",
        "dispatchedAt": "2026-12-10T01:23:55.815Z",
        "receivedAt": "2026-12-10T06:58:54.404Z",
        "cancelledAt": null
      }
    ],
    "pagination": { "totalItems": 4, "currentPage": 1, "totalPages": 1, "pageSize": 20 }
  }
}
```

(The example is shortened to two transfers. The real list returns every transfer on the page.)

| Field | Meaning |
| --- | --- |
| itemsCount | How many different products the transfer holds |
| totalUnits | The sum of all item quantities |
| notes | The note typed when it was created, or `null` |
| dispatchedAt, receivedAt, cancelledAt | `null` until that step happens |

For the Pending / In transit / Received board, call the list once per column with `?status=...`, or
call it once and group by `status`. Use `counts` for the column totals. The design has no column for
cancelled transfers, but they are in the list and in `counts`.

## GET /api/stock-transfers/:transferId

```json
{
  "success": true,
  "message": "Stock transfer details",
  "body": {
    "transfer": {
      "_id": "6b1d5fd65ae410fc93cf6fbc",
      "reference": "TRF-0004",
      "status": "requested",
      "statusLabel": "Pending",
      "source": { "_id": "6b15b4ddceebace00d35ee3f", "name": "Main Shop" },
      "destination": { "_id": "6b19f9c41cbcdc23327a7faf", "name": "Maza Maza Warehouse" },
      "itemsCount": 2,
      "totalUnits": 10,
      "notes": null,
      "createdAt": "2026-12-12T14:53:10.868Z",
      "dispatchedAt": null,
      "receivedAt": null,
      "cancelledAt": null,
      "items": [
        { "productId": "6b15b507ceebace00d35ee42", "name": "Ankara Fabric", "unit": "bundle", "imageUrl": null, "quantity": 5 },
        { "productId": "6b1bf08351f123f3199efffa", "name": "Lace Fabric", "unit": "yard", "imageUrl": null, "quantity": 5 }
      ],
      "requestedBy": { "_id": "6b15b37191cd4a9565b7585f", "name": "Enoch" },
      "progress": [
        { "key": "requested", "label": "Requested", "done": true, "at": "2026-12-12T14:53:10.868Z", "by": { "_id": "6b15b37191cd4a9565b7585f", "name": "Enoch" } },
        { "key": "on_the_way", "label": "On the way", "done": false, "at": null, "by": null },
        { "key": "received", "label": "Received", "done": false, "at": null, "by": null }
      ],
      "cancelled": null,
      "actions": { "canDispatch": true, "canCancel": true, "canReceive": false }
    }
  }
}
```

- `progress` always has the three steps, in order, for the Requested, On the way and Received timeline.
- `actions` says which buttons to show. Pending: Send and Cancel. In transit: Confirm received.
  Received and Cancelled: none.
- `imageUrl` is `null` when the product has no photo.
- `cancelled` is `null` unless the transfer was cancelled. Then it holds `{ at, by }`.
- Item `name` and `unit` are `null` only if the product record no longer exists. A deleted product still shows its name.

Not yet tested: the in-transit, received and cancelled detail responses. They come from the code, so check them
against a real response before relying on them.

## POST /api/stock-transfers

Body:

| Field | Rule |
| --- | --- |
| sourceLocationId | A location ID of this business. Required |
| destinationLocationId | A location ID of this business, different from the source. Required |
| items | A list of at least one `{ productId, quantity }`. Each product only once. `quantity` is a whole number above 0 |
| notes | Optional text of up to 500 characters |

Both locations must be active, and every product must be active and belong to this business.
Returns **201**. The response body is the raw saved record (it has `sourceLocationId`, `destinationLocationId`,
`items` with bare IDs and `__v`, and no names). Use the detail route to show a transfer.

```json
{
  "success": true,
  "message": "Stock transfer request created.",
  "body": {
    "businessId": "6b15b4ab91cd4a9565b75860",
    "reference": "TRF-0004",
    "sourceLocationId": "6b15b4ddceebace00d35ee3f",
    "destinationLocationId": "6b19f9c41cbcdc23327a7faf",
    "items": [
      { "productId": "6b15b507ceebace00d35ee42", "quantity": 5 },
      { "productId": "6b1bf08351f123f3199efffa", "quantity": 5 }
    ],
    "status": "requested",
    "requestedBy": "6b15b37191cd4a9565b7585f",
    "_id": "6b1d5fd65ae410fc93cf6fbc",
    "createdAt": "2026-12-12T14:53:10.868Z",
    "updatedAt": "2026-12-12T14:53:10.868Z",
    "__v": 0
  }
}
```

## Dispatch, receive and cancel

These three have no body. Each returns the updated transfer in the same raw form as the create response.

**POST /:transferId/dispatch** ("Send now")
- Only a `requested` transfer can be sent (otherwise 409).
- It takes the quantities out of the origin immediately, in one database transaction, and records a stock
  movement of type `transfer_out`.
- If any product has less stock at the origin than the transfer needs, nothing is taken and the answer is 409
  "Insufficient stock for product <id>." Stock cannot go below zero.
- Both locations and every product must still be active, or the answer is 409.

**POST /:transferId/receive** ("Confirm received")
- Only an `in_transit` transfer can be received (otherwise 409). A second tap on the button is also 409, so the
  destination is never credited twice.
- It adds the full sent quantities to the destination (creating the stock row if the product was not there) and
  records a stock movement of type `transfer_in`.

**POST /:transferId/cancel** ("Cancel transfer")
- Only a `requested` transfer can be cancelled (otherwise 409). No stock has moved, so nothing needs to be returned.

## Errors

| Status | Message / code | When |
| --- | --- | --- |
| 401 | Access denied. Please log in. | No session: send the user to login |
| 403 | `details.code` = `ONBOARDING_REQUIRED` | The user has no business yet |
| 403 | `details.code` = `SUBSCRIPTION_EXPIRED` or `SUBSCRIPTION_REQUIRED` | Create, dispatch, receive and cancel are blocked when a plan has ended. Reading stays allowed |
| 400 | Validation failed, with `details: [{ field, message }]` | A bad list query, or a bad create body (same location twice, a repeated product, a bad quantity) |
| 400 | Invalid ID provided. | An ID in the body is not a valid ID |
| 404 | Stock transfer not found. | Malformed ID, unknown ID, or a transfer of another business |
| 404 | One or both locations were not found in this business. | Create with a location that is not yours or is inactive |
| 404 | One or more products were not found in this business. | Create with a product that is not yours or is inactive |
| 409 | Only requested transfers can be dispatched. | Dispatching a transfer that is not pending |
| 409 | Only in-transit transfers can be received. | Receiving a transfer that is not in transit |
| 409 | Insufficient stock for product ... | Dispatch when the origin has too little |
| 409 | Transfer state changed. Retry the request. | Two actions on the same transfer at the same moment |

Notes for the frontend
- Validation messages for the body are the validator's own wording. Show your own text based on `details[].field`.
- Show the `statusLabel` as text as well as a colour.
- After a successful dispatch or receive, reload the detail route to get names and the new `actions`.

## Not available yet

- Editing a pending transfer (the design shows an Edit button).
- "Different amount arrived": receiving fewer goods than were sent. Today the full sent amount is credited.
- Cancelling a transfer that is already in transit.

## Open questions (product owner)

1. If fewer goods arrive than were sent, does the shortfall go back to the origin, or is it written off as lost?
2. Can a transfer that is already in transit be cancelled?