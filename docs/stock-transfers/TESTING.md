[# Stock transfers: test log

Tested on the private database, business "Test Fabrics Ltd", product "Ankara Fabric" (40 at the first location), second location "Maza Maza Warehouse".

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-ST1 | POST /api/stock-transfers | Create a transfer of 10 | 201, reference TRF-0001, status requested, no stock moves | 201, TRF-0001, requested | Pass | 2026-12-10 |
| T-ST2 | POST /api/stock-transfers/:id/cancel | Cancel a requested transfer | 200, status cancelled, cancelledBy and cancelledAt saved, stock unchanged | 200, cancelled, cancelledBy and cancelledAt present. Origin stock was still 40 before the next transfer. | Pass | 2026-12-10 |
| T-ST3 | POST /api/stock-transfers/:id/dispatch | Send a cancelled transfer | 409 "Only requested transfers can be dispatched." | 409, same message | Pass | 2026-12-10 |
| T-ST4 | POST /api/stock-transfers | Create a second transfer | 201, reference TRF-0002 | 201, TRF-0002 | Pass | 2026-12-10 |
| T-ST5 | POST /api/stock-transfers/:id/dispatch | Send a requested transfer | 200 in_transit, origin 40 to 30, no destination row, transfer_out movement of -10 with balanceAfter 30 | 200 in_transit. All three Atlas checks confirmed. | Pass | 2026-12-10 |
| T-ST6 | POST /api/stock-transfers/:id/receive | Receive an in-transit transfer | 200 received, destination row created with 10, transfer_in movement of +10 with balanceAfter 10 | 200 received. New destination row and transfer_in movement (+10, balanceAfter 10) confirmed. Origin quantity after receipt not re-checked. | Pass | 2026-12-10 |
| T-ST7 | POST /api/stock-transfers/:id/receive | Receive the same transfer twice | 409 "Only in-transit transfers can be received.", destination stays 10 | 409, same message. Destination quantity after the second call not re-checked. | Pass (status) | 2026-12-10 |

| T-ST8 | POST /api/stock-transfers/:id/dispatch | Another business of the same user tries to send TRF-0003 | 404 "Stock transfer not found." | 404, same message | Pass | 2026-12-10 |
| T-ST9 | POST /api/stock-transfers/:id/cancel | Another business tries to cancel TRF-0003 | 404 | 404 "Stock transfer not found." | Pass | 2026-12-10 |
| T-ST10 | POST /api/stock-transfers/:id/receive | Another business tries to receive TRF-0003 | 404, transfer and stock unchanged | 404. TRF-0003 still requested, origin stock still 30. | Pass | 2026-12-10 |
| T-ST11 | POST /api/stock-transfers | Create a transfer with an expired trial | 403 SUBSCRIPTION_EXPIRED, nothing created | 403 SUBSCRIPTION_EXPIRED, no TRF-0004 | Pass | 2026-12-10 |
| T-ST12 | POST /api/stock-transfers/:id/dispatch | Send a transfer with an expired trial | 403 SUBSCRIPTION_EXPIRED | 403 SUBSCRIPTION_EXPIRED, stock still 30 | Pass | 2026-12-10 |
| T-ST13 | POST /api/stock-transfers/:id/cancel | Cancel with an expired trial | 403 SUBSCRIPTION_EXPIRED | 403 SUBSCRIPTION_EXPIRED, TRF-0003 still requested | Pass | 2026-12-10 |
| T-ST14 | POST /api/stock-transfers/:id/receive | Receive with an expired trial | 403 SUBSCRIPTION_EXPIRED | 403 SUBSCRIPTION_EXPIRED | Pass | 2026-12-10 |
| T-ST15 | POST /api/stock-transfers/:id/cancel | Same cancel after the trial date was restored | 200 cancelled | 200, TRF-0003 cancelled | Pass | 2026-12-10 |

Not yet tested: the "different amount arrived" receive path (rule pending from the supervisor) and cancelling an in-transit transfer (rule pending).

## List and detail endpoints (12 Dec 2026)

Account: inisuccesso, active business Test Fabrics Ltd. Rows marked "Not run" were skipped by the tester, so they are not evidence of anything.

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-TL1 | GET / | No cookie | 401 | | Not run | 12 Dec 2026 |
| T-TL2 | GET / | A business with three finished transfers | Newest first (TRF-0003, TRF-0002, TRF-0001); counts requested 0, in_transit 0, received 1, cancelled 2; location names filled in | As expected | Pass | 12 Dec 2026 |
| T-TL3 | GET /?status=... | A status filter, and an invalid status | One status only with counts unchanged; 400 for an invalid status | | Not run | 12 Dec 2026 |
| T-TL4 | POST / | A transfer with two products | 201, TRF-0004, status requested | 201, TRF-0004, requested, items for Ankara Fabric (5) and Lace Fabric (5), stock unchanged | Pass | 12 Dec 2026 |
| T-TL6 | GET / | After creating TRF-0004 | counts requested 1; TRF-0004 first with 2 items and 10 units | As expected. `in_transit` stayed 0 because no transfer was dispatched | Partial | 12 Dec 2026 |
| T-TL7 | GET /:id | A pending transfer | Items with names and units; only Requested done; canDispatch and canCancel true, canReceive false | As expected | Pass | 12 Dec 2026 |
| T-TL8 | POST /:id/dispatch, GET /:id | The in-transit view and its buttons | statusLabel "In transit", On the way done with a name, canReceive true | | Not run | 12 Dec 2026 |
| T-TL9 | GET /:id | A received and a cancelled transfer | Received: all three steps done and no actions; cancelled: the cancelled block filled | | Not run | 12 Dec 2026 |
| T-TL10 | GET /?limit=2&page=2 | Paging | The second page of transfers | | Not run | 12 Dec 2026 |
| T-TL11 | GET /abc, GET /000... | Malformed and unknown ID | 404 "Stock transfer not found." | | Not run | 12 Dec 2026 |
| T-TL12 | GET /, GET /:id | Another business asks | Empty list with all counts 0; 404 for the detail | | Not run | 12 Dec 2026 |
| T-TL13 | GET / | Trial ended | 200 (reads stay allowed) | | Not run | 12 Dec 2026 |

Notes
- The list and detail returned `itemsCount`. The first version of the code used `itemCount`, so the code that ran was edited. The docs use `itemsCount`.
- The most important test not run is T-TL12: one business must never see another business's transfers.