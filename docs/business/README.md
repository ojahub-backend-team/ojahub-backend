# Business (multi-business accounts)

A user can own up to 5 businesses. One subscription per user covers all of them.
The user has one ACTIVE business at a time; it is shared by every device the user is logged in on.

## Routes (all need the `_ojahub` session cookie)

| Method | Route | What it does |
| --- | --- | --- |
| GET | /api/businesses | Lists the businesses the user owns, with `activeBusinessId`, `maxBusinesses` and each business's own `onboardingStep` (0 to 3) |
| POST | /api/businesses | Creates another business (same fields as onboarding step 1: `name`, `category`, `businessLocation`). It becomes the active business and starts at step 1 |
| PUT | /api/businesses/active | Switches the active business. Body: `{ "businessId": "..." }` |

## Rules for the frontend

- A user can own at most 5 businesses. The 6th returns 409 "You can have up to 5 businesses".
- A business name must be unique per user, ignoring capital letters. A duplicate returns 409 "You already have a business with this name".
- A business that belongs to someone else, or does not exist, returns 404 "Business not found" when switching. It does not say which.
- Each business keeps its own setup progress (steps 1 to 3). `GET /api/onboarding` and `GET /api/auth/me` report one combined `onboardingStep` for the ACTIVE business: it is 4 when that business has finished step 3 AND the user has chosen a plan. The plan belongs to the user, so a second business only needs steps 1 to 3.
- Switching changes the active business for every device of the user at once (all their sessions are updated).
- The business setup routes (`/api/onboarding/location`, `/api/onboarding/product`) act on the ACTIVE business. Switch first if you want to set up a different one.
- Subscription and the expiry gate follow the owner: if the user's plan has ended, every business of theirs is read-only (reads work, writes return 403 `SUBSCRIPTION_EXPIRED`).