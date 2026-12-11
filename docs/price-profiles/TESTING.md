# Price profiles testing log

Base URL: http://localhost:3800/api/price-profiles
Tool: Postman. Two accounts on two hosts (`localhost` and `127.0.0.1`), because cookies are stored per host.
Accounts: inisuccesso (owner of Test Provisions, business id 6b17b6660584f5d13b4fe84b) and successenoch8 (owner of Test Phones).

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-PP1 | GET / | No cookie | 401 | 401 "Access denied. Please log in." | Pass | 9 Dec 2026 |
| T-PP2 | GET / | A business with no profiles yet | 200, three profiles, `totalProfiles` 3 | 200, Retail, Semi-wholesale and Bulk importer, `totalProfiles` 3 | Pass | 9 Dec 2026 |
| T-PP3 | GET / | Same request again | Still 3 profiles in the database (reading does not write) | Atlas still showed 3 documents, no duplicates (reported by tester) | Pass | 9 Dec 2026 |
| T-PP4 | GET /?search=bulk | Search | 1 profile | 1 profile (Bulk importer), `totalProfiles` 1 | Pass | 9 Dec 2026 |
| T-PP5 | PUT /:id | Change `defaultDiscountPercentage` to 25 | 200, value 25 | 200, value 25, `updatedAt` changed | Pass | 9 Dec 2026 |
| T-PP6 | PUT /:id | Send `{ "code": "retail" }` | 400 | 400 "Validation failed": `Unrecognized key: "code"` and `Provide at least one field to update`, both with an empty `field` | Pass | 9 Dec 2026 |
| T-PP7 | PUT /:id | Rename Semi-wholesale to "Retail" | 409 | 409 "A price profile with this name already exists" | Pass | 9 Dec 2026 |
| T-PP8 | GET /abc | Invalid ID | 400 | 400 "Invalid price profile ID" | Pass | 9 Dec 2026 |
| T-PP9-first | GET /, PUT /:id | Second account lists its profiles, then renames the first account's Retail | Own three profiles; 404 for the other's profile | Own three profiles and a 404 "Price profile not found", but a later list showed the first account's Retail renamed "Hacked". Timestamps showed that rename happened before the second account's profiles existed, so the first account most likely did it itself | Inconclusive | 9 Dec 2026 |
| T-PP9 | PUT /:id | Rerun: restore the name as the owner, then try to rename it as the other account | 200 for the owner; 404 for the other account; nothing changed in the database | Owner 200 ("Retail" restored); other account 404 "Price profile not found"; Atlas search for the new name found 0 | T-PP10 | PUT /:id, GET / | Trial ended | PUT 403 SUBSCRIPTION_EXPIRED; GET still 200 | PUT 403 "Your subscription has ended..." with code SUBSCRIPTION_EXPIRED. The list GET returned 200 while expired (confirmed by the tester on 11 Dec 2026) | Pass | 9-11 Dec 2026 |
| T-PP11 | POST /api/businesses | A new business gets its profiles at creation | 3 profiles exist before any price profile route is called | 201, and Atlas showed exactly 3 `priceprofiles` documents for the new business (reported by tester) | Pass | 10 Dec 2026 |
| T-PP13 | PUT /api/onboarding/business | The first business of a new account (the other creation path) | 3 profiles exist after step 1 | 200, new business created at step 1, and Atlas showed 3 `priceprofiles` documents for it. The account was inserted by hand, so registration itself was not tested | Pass | 11 Dec 2026 |
| T-PP14 | GET / | Order of the list after the sort change | Retail, Semi-wholesale, Bulk importer | As expected, and two consecutive lists carried identical `createdAt` values (reading does not write). Test Fabrics got its profiles on this first call, because it predates seeding at business creation | Pass | 11 Dec 2026 |

Notes
- The list order after the sort change was re-checked on 11 Dec 2026 (T-PP14).
- Bugs found while testing: the list route wrote to the database on every call (fixed: it now seeds only when a business has no profiles), and the router had no subscription gate (fixed).
- Open for the product owner: fixed three profiles or custom ones, and what the default discount does.