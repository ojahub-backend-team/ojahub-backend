# Stock transfers: test log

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

Not yet tested: the "different amount arrived" receive path (rule pending from the supervisor), cancelling an in-transit transfer (rule pending), and list and detail endpoints (not built).