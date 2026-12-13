# Locations testing log

Base URL: http://localhost:3800/api/locations
Tool: Postman. Account: inisuccesso, active business Test Fabrics Ltd. Stock used: Ankara Fabric 30 and 10, Lace Fabric 20 and 5 (default thresholds 15 and 30).

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-LR1 | GET / | No cookie | 401 | Reported by tester; response not pasted | Pass (reported) | 11 Dec 2026 |
| T-LR2 | GET / | Business with three locations | Default first; Main Shop 2 products, 50 units, 0 low; Maza Maza 2 products, 15 units, 2 low | As expected; Warehouse One shows 0, 0, 0 | Pass | 11 Dec 2026 |
| T-LR3 | GET /?type=... | `warehouse`, then `kiosk` | One kind of location, then 400 naming `type` | Reported by tester; response not pasted | Pass (reported) | 11 Dec 2026 |
| T-LR4 | GET /:id | Main Shop detail | Two items sorted by name, both `getting_low`, 2 items in total | As expected | Pass | 11 Dec 2026 |
| T-LR5 | GET /:id | Maza Maza Warehouse detail | Ankara 10 and Lace 5, both `low_stock` | Reported by tester; response not pasted | Pass (reported) | 11 Dec 2026 |
| T-LR6 | GET /:id?limit=1&page=2 | Paging | One item (Lace Fabric), 2 pages | As expected | Pass | 11 Dec 2026 |
| T-LR7 | GET /:id | A malformed ID, and an ID that does not exist | 404 "Location not found" | 404 "Location not found" (two responses pasted for T-LR7 and T-LR8 together) | Pass | 11 Dec 2026 |
| T-LR8 | GET /, GET /:id | Other account asks for this business's location | 404 on the detail; the list shows only its own locations | 404, and the list was empty (that account has no locations) | Pass | 11 Dec 2026 |
| T-LR9 | GET /, POST / | Trial ended | GET 200, POST 403 SUBSCRIPTION_EXPIRED | Reported by tester; response not pasted | Pass (reported) | 11 Dec 2026 |

| T-DL1 | PUT /:id/default | No cookie | 401 | | Not reported | 13 Dec 2026 |
| T-DL2 | PUT /:id/default, GET / | Make Maza Maza Warehouse the default | 200; the list shows it first and default, and Main Shop is no longer default | As expected | Pass | 13 Dec 2026 |
| T-DL3 | PUT /:id/default | The same request again | 200, nothing changes | 200, same result | Pass | 13 Dec 2026 |
| T-DL4 | PUT /:id/default | A malformed ID and an unknown ID | 404 "Location not found" | 404 "Location not found" (two responses) | Pass | 13 Dec 2026 |
| T-DL5 | PUT /:id/default | Another business's location | 404, and its default is unchanged | A third 404 was not seen | Not confirmed | 13 Dec 2026 |
| T-DL6 | PUT /:id/default | Trial ended | 403 SUBSCRIPTION_EXPIRED | | Not reported | 13 Dec 2026 |
| T-DL7 | PUT /:id/default | Make Main Shop the default again (restore the test data) | 200 | 200, Main Shop is the default | Pass | 13 Dec 2026 |


Notes
- "Pass (reported)" means the tester confirmed the result but did not paste the response.
- The stock numbers come from the `stocklevels` collection of the private test database.