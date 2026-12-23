# Stock testing log

Base URL: http://localhost:3800/api/stock
Tool: Postman. Account: inisuccesso, active business Test Fabrics Ltd. Rows marked "Not run" were skipped, so they are not evidence of anything.

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-SA1 | POST /adjust | No cookie | 401 | | Not run | 14-23 Dec 2026 |
| T-SA2 | POST /adjust | New stock: Lace Fabric +10 at Main Shop | 200, 20 -> 30, `getting_low` | As expected. Atlas shows the movement (`new_stock`, +10, balance 30, note "Supplier delivery") | Pass | 23 Dec 2026 |
| T-SA3 | POST /adjust | Damaged: 2 units, reason `stolen` | 200, 30 -> 28 | As expected. Atlas shows the movement with `reason: "stolen"`, -2, balance 28 | Pass | 23 Dec 2026 |
| T-SA4 | POST /adjust | Damaged without a reason | 400 naming `reason` | 400 "Validation failed", field `reason` | Pass | 23 Dec 2026 |
| T-SA5 | POST /adjust | Remove more than exists (50 from a stock of 5) | 409, stock unchanged | 409 "Only 5 in stock at this location" | Pass | 23 Dec 2026 |
| T-SA6 | POST /adjust | Fix count: Ankara Fabric at Maza Maza, counted 13 | 200, 10 -> 13, `low_stock` | As expected. Atlas shows the movement (`count_correction`, +3, balance 13) | Pass | 23 Dec 2026 |
| T-SA7 | POST /adjust | The same count again | 200, `changed: false`, no new history entry | 200 "Stock already matches your count", `changed: false`, `movementId: null` | Pass | 23 Dec 2026 |
| T-SA8 | POST /adjust | New stock at a location with no stock row | 200, 0 -> 8 | 200, previous 0, quantity 8, `low_stock` | Pass | 23 Dec 2026 |
| T-SA9 | POST /adjust | A quantity of 0 for new stock; a negative count | 400 both times | | Not run | 23 Dec 2026 |
| T-SA10 | POST /adjust | Another account uses this business's product and location | 404 "Product not found", stock unchanged | 404 "Product not found". That the stock was unchanged was not confirmed | Pass (stock not re-checked) | 23 Dec 2026 |
| T-SA11 | POST /adjust | Trial ended | 403 SUBSCRIPTION_EXPIRED | 403 "Your subscription has ended..." with code SUBSCRIPTION_EXPIRED. That stock was unchanged and the date was restored was not confirmed | Pass (not re-checked) | 23 Dec 2026 |

Notes
- A mistyped type name in the validator ("dameged") broke the damaged request when the code was first compiled. It was found by the compiler and fixed before any test.
- Not tested: two adjustments at the same moment (the 409 "Stock changed at the same moment" message), a product whose stock row has custom thresholds, and the hosted server.