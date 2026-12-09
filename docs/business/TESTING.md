# Business testing log

Base URL: http://localhost:3800/api/businesses
Tool: Postman. Two users were tested on two hosts (`localhost` and `127.0.0.1`), because cookies are stored per host.

| ID | Route | Scenario | Expected | Actual | Result | Date |
| --- | --- | --- | --- | --- | --- | --- |
| T-B1 | GET / | One business | 200, the business is active, maxBusinesses 5 | 200, one business, isActive true | Pass | 9 Dec 2026 |
| T-B2-first | POST / | Create a second business | 201 | 409 "already have a business with this name": a leftover unique index owner_1 in the database and in the model file | Fail, fixed | 9 Dec 2026 |
| T-B2 | POST / | Create a second business after the fix | 201, becomes active, onboardingStep 1 | 201, onboardingStep 1, isActive true | Pass | 9 Dec 2026 |
| T-B3 | GET /api/onboarding, GET / | After creating | Onboarding shows the new business at step 1; list shows both | As expected | Pass | 9 Dec 2026 |
| T-B4 | POST / | Same name in lowercase | 409 | 409 "You already have a business with this name" | Pass | 9 Dec 2026 |
| T-B5 | PUT /onboarding/location and /product | Finish steps 2 and 3 on the second business | Combined step reaches 4 with no second plan | 4 after the user had a free trial | Pass | 9 Dec 2026 |
| T-B6 | PUT /active | Switch to the first business | 200, onboarding shows its own location and product | As expected (the response first had a misspelled key, fixed) | Pass | 9 Dec 2026 |
| T-B7 | PUT /active | Another user's business ID | 404 "Business not found", active business unchanged | 404 "Business not found" | Pass | 9 Dec 2026 |
| T-B8 | PUT /active | Invalid ID "abc" | 400, details name businessId | 400, field businessId "Invalid business ID" | Pass | 9 Dec 2026 |
| T-B9 | GET / | Other user | Only their own business | Only "Test Phones" | Pass | 9 Dec 2026 |
| T-B10 | POST / | A 6th business | 409 "You can have up to 5 businesses" | 409 | Pass | 9 Dec 2026 |
| T-B11 | PUT /active | Switch with two sessions open (two hosts) | Both sessions in Atlas show the new businessId | Both showed the new businessId | Pass | 9 Dec 2026 |

Notes
- Two bugs found while testing: a leftover unique index on `owner` (Mongoose never drops old indexes, so it was dropped by hand in Atlas and removed from the model), and a response key misspelled `buisiness`.
- The expiry gate was re-tested on a temporary route after the move to one subscription per user: see docs/subscription/TESTING.md (T-X1 to T-X5).