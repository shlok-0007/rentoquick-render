# RentoQuick bug-fix handoff

Reviewed 29 November 2026 against the working tree based on `fb84ada`. Uncommitted changes are part of this baseline. Paths below are relative to the repository root. The older `APPLICATION_REVIEW.md` predates several fixes, including transactional reservation creation and authenticated socket room membership.

## Instructions for the fixing agent

Read the named function, its callers and existing tests before each change. Work through one numbered issue at a time, preserving unrelated local edits. Add a focused regression check for the stated outcome. Record which checks ran and mark deployment-dependent outcomes pending until confirmed. Start with account and dispute authorization, then financial consistency. Make no real payments or external email sends during automated tests.

## High priority

### 1. Unverified password accounts receive a session

[backend/src/controllers/authController.js](backend/src/controllers/authController.js)

login issues a token after password validation. The frontend stores it before offering verification. The protected API middleware checks identity but omits email verification.

**Repair and acceptance.** Return the existing verification-required response without issuing a normal session. Align LoginPage and AuthContext with the response. Verify an unverified fixture stays signed out, can resend, and gains access after verification.

### 2. Account responses contain internal credentials and private fields

[backend/src/models/User.js](backend/src/models/User.js)

OTP and reset fields are included in default projections. Login and getMe serialize whole user documents, which AuthContext can persist in localStorage. getPublicProfile uses an exclusion list that still returns email, wishlist and referral balance.

**Repair and acceptance.** Use explicit account and public-profile serializers. Hide credential fields by default and explicitly select them in the internal verification/reset operations that need them. Assert the exact response keys for public, self and admin views.

### 3. Password changes do not invalidate existing sessions

[backend/src/utils/helpers.js](backend/src/utils/helpers.js)

generateToken expects a user document. Password login, Google login and verification pass user._id, losing the version claim. Reset and password change do not increment tokenVersion. The HTTP cache and socket authentication also accept stale or unversioned identities.

**Repair and acceptance.** Pass the document, increment the version with each successful password replacement and apply one revocation policy across HTTP and sockets, including existing connections. Account for pre-change tokens. Verify an old session loses access and a fresh login works.

### 4. Admin suspension changes a badge without suspending access

[backend/src/controllers/adminController.js](backend/src/controllers/adminController.js)

suspendUser and activateUser toggle isVerified. The dashboard treats its default false as suspended, but login and protect do not enforce suspension.

**Repair and acceptance.** Give suspension a dedicated state, default existing ordinary accounts to active, enforce it for sessions and sockets, and render that field in AdminDashboard. Test new, suspended and reactivated users independently of email verification.

### 5. Dispute replies lack participant authorization

[backend/src/controllers/disputeController.js](backend/src/controllers/disputeController.js)

respondToDispute checks dispute status only. The route uses protect, whereas the detail handler also checks the parties. A reply can mutate a private case and trigger its notification without a membership decision.

**Repair and acceptance.** Scope the write to an authorized participant and an open case. Define admin participation explicitly. Assert denied writes leave responses, timeline and notifications unchanged.

### 6. Dispute opening and resolution leave inconsistent bookings

[backend/src/controllers/disputeController.js](backend/src/controllers/disputeController.js)

raiseDispute checks for an active case, creates it and updates the booking in separate operations. resolveDispute saves only the case, permits repeated resolutions and leaves the booking disputed. This status reserves the dates and has no normal exit in updateBookingStatus.

**Repair and acceptance.** Define eligible starting states and the booking outcome per decision. Enforce one active case per booking, transact both records, and make retries idempotent. Test concurrent opening, interrupted writes, repeated resolution and availability after closure. A recorded refund decision alone is not proof of settlement.

### 7. Referral credit can be lost or granted for a failed signup

[backend/src/controllers/authController.js](backend/src/controllers/authController.js)

register reads and saves the referrer balance before creating the new user. Concurrent registrations can overwrite each other. A failed user insert leaves the grant behind.

**Repair and acceptance.** Commit user creation and an atomic credit increment together, with a unique grant per referred account. Check two valid referrals and a failed duplicate signup against the final balance.

### 8. Captured payment on a closed booking lacks a reconciliation outcome

[backend/src/controllers/razorpayController.js](backend/src/controllers/razorpayController.js)

For a normal booking the fallback in reconcilePayment marks a matching unpaid record paid even after cancellation or rejection. Its timeline only says paid. The dates may already belong to someone else.

**Repair and acceptance.** Preserve the capture and the closed reservation. Record a durable reconciliation/refund-needed state and surface it to operations. Verify late capture and repeated webhook delivery create one financial action and never reopen the dates.

### 9. Push notifications cannot initialize on a fresh browser

[frontend/src/context/AuthContext.jsx](frontend/src/context/AuthContext.jsx)

subscribeToPush waits for serviceWorker.ready. The frontend contains no worker registration or push event handler. On a fresh origin the promise can remain pending.

**Repair and acceptance.** Register a same-origin worker that displays and routes notifications. Ask for permission from a user gesture. Test a fresh supported browser, denial and a notification click.

### 10. Push subscription ownership survives logout

[backend/src/controllers/pushController.js](backend/src/controllers/pushController.js)

The client only registers newly created subscriptions and logout does not detach them. unsubscribePush deletes by endpoint alone. After worker setup, shared-browser account switching can misroute notifications.

**Repair and acceptance.** Deregister the signed-in user's subscription at logout and reconcile any existing browser subscription at sign-in. Scope deletion to the owner and endpoint. Check account switching on one browser and independent devices.

### 11. Compose frontend cannot reach the backend proxy

[frontend/vite.config.js](frontend/vite.config.js)

The frontend container proxies /api and /uploads to its own localhost:5000. Compose places Express in the backend container. The Axios client uses relative /api.

**Repair and acceptance.** Configure Vite's upstream per environment using http://backend:5000 inside Compose and localhost for native development. Keep the browser-facing socket URL separate. Check health and an uploaded image through port 5173.

### 12. Production Gmail OTP delivery fails for other recipients

[backend/src/utils/emailService.js](backend/src/utils/emailService.js)

The supplied Render logs show Resend rejecting the Gmail sender and subsequently rejecting another recipient with the testing sender. MongoDB registration returns 201 before the delivery outcome is used by the UI.

**Repair and acceptance.** The requested sender is the user's own Gmail address. For Render Free, implement Gmail API delivery over HTTPS with server-side OAuth and a send-only grant. This requires mailbox-owner consent and deployment credentials. Preserve existing providers. Verify receipt in a second inbox and verification with that code. Mock sends cannot close the deployment issue.

## Marketplace and reporting

### 13. Owner dashboard drops analytics series

[frontend/src/pages/AnalyticsPage.jsx](frontend/src/pages/AnalyticsPage.jsx)

The page saves res.data.stats, but getOwnerAnalytics sends monthlyRevenue, topListings and bookingTrends alongside stats. The chart expects additional mismatched fields such as bookings versus count. The page reads responseRate while the server returns acceptanceRate.

**Repair and acceptance.** Map one explicit API contract, calculate this month's value by month, label acceptance accurately and render a retry state on error (currently !stats spins forever). Check populated, empty and failed responses.

### 14. Owner earnings include refundable deposits and platform fees

[backend/src/controllers/analyticsController.js](backend/src/controllers/analyticsController.js)

getOwnerAnalytics sums pricing.totalAmount for earnings and groups revenue by booking creation time. The statement already distinguishes payment date, rental, deposit and fee.

**Repair and acceptance.** Define owner earnings with the business owner or label the current amount as gross collected. Use payment dates for cash reporting. Reconcile a booking created in one month and paid in the next, with deposit and discount.

### 15. Deleted listings can appear as pending approvals

[backend/src/controllers/listingController.js](backend/src/controllers/listingController.js)

deleteListing sets isActive=false. AdminDashboard filters pending rows using that same flag and approveListing simply sets it true. Public getListing returns inactive listings by ID or slug.

**Repair and acceptance.** Separate deletion from moderation status. Preserve history for bookings while applying public visibility in detail and search. Test owner deletion, admin queues and authorized preview; handle ambiguous legacy rows conservatively.

### 16. Search availability disagrees with checkout

[backend/src/controllers/listingController.js](backend/src/controllers/listingController.js)

The date filter in getListings omits disputed from its conflicting statuses. checkAvailability and createBooking include it.

**Repair and acceptance.** Share the reserved-status list and half-open date predicates across all readers and writers. A disputed booking must produce matching search, calendar and booking outcomes.

### 17. Nearby search can fail while counting results

[backend/src/controllers/listingController.js](backend/src/controllers/listingController.js)

getListings passes the same $near query to find and countDocuments. MongoDB countDocuments does not support $near. Sorting the resulting documents by the default sort also conflicts with a nearest-first expectation.

**Repair and acceptance.** Use compatible geo aggregation/counting and define the ordering explicitly. Verify results, count and pagination against a geospatial fixture with listings inside and outside the radius.

### 18. Search pagination and literal input are inconsistent

[backend/src/controllers/listingController.js](backend/src/controllers/listingController.js)

getListings caps only the upper limit. Zero becomes an unbounded Mongo limit, while fractional or invalid values reach skip/limit. City and fallback search strings are treated as regular expressions. ListingsPage presents request errors as empty results.

**Repair and acceptance.** Parse positive integer paging values once and bound them. Escape literal search input and render an error/retry state. Verify default and boundary pages, punctuation in product names and a simulated backend failure.

### 19. QR confirmation records duplicate handovers and promises a payout

[backend/src/services/qrHandover.js](backend/src/services/qrHandover.js)

verifyHandoverQR accepts active as well as confirmed bookings and appends a new handover event on each scan. The success text promises release of payment while this path only saves the booking.

**Repair and acceptance.** Persist one handover timestamp through a conditional update and return the same result on retry. Describe the actual handover outcome; only announce a payout based on an actual settlement record. Test duplicate scans and a concurrent status change.

### 20. Legacy review writes can diverge from public ratings

[backend/src/controllers/bookingController.js](backend/src/controllers/bookingController.js)

addReview saves booking.review first and swallows an error creating the canonical Review. A subsequent retry sees the embedded review and refuses. The public rating uses the other collection.

**Repair and acceptance.** Share one transactional review writer between both routes. Preserve existing embedded-only reviews with an idempotent repair path. Verify an interrupted write, a retry and the displayed rating/count.

### 21. Booking completion can permanently miss the rental counter

[backend/src/controllers/bookingController.js](backend/src/controllers/bookingController.js)

updateBookingStatus commits completed before incrementing Listing.totalRentals. If the second operation fails, the booking is complete and a retry cannot repeat the transition.

**Repair and acceptance.** Commit both updates together or derive the counter from completed bookings. Test failure between writes, then retry and check that the counter increments once.

### 22. Account model rejects valid addresses accepted by signup

[backend/src/models/User.js](backend/src/models/User.js)

The model email regex restricts domain suffix length and excludes plus addressing. registerSchema accepts common addresses that fail only when User.create runs.

**Repair and acceptance.** Use consistent validation and normalization through form, API and storage. Verify a plus-address and a long top-level domain through signup, lookup and login.

### 23. Chat can display the previous thread after switching

[frontend/src/pages/ChatPage.jsx](frontend/src/pages/ChatPage.jsx)

The activeConvId effect installs every getMessages response into the same state. A slower response from the previous conversation can replace the current messages.

**Repair and acceptance.** Guard completion, errors and loading state by selected conversation or abort the old request. Test two rapid selections with responses resolving in reverse order.

### 24. Starting a new chat can lose the selected recipient

[frontend/src/pages/ChatPage.jsx](frontend/src/pages/ChatPage.jsx)

The conversation-list effect replaces userId in the URL with id and seeds an unsaved conversation. The dependency changes, triggering another list fetch that can replace the seeded row before the first message.

**Repair and acceptance.** Separate list loading from recipient selection and merge the pending conversation until it exists on the server. Test first contact and refresh with an existing conversation.

### 25. Message history can mark unseen messages as read

[backend/src/controllers/messageController.js](backend/src/controllers/messageController.js)

getMessages fetches a snapshot and then marks every unread incoming message in the conversation read. A message arriving between operations is acknowledged without appearing in the response. History also loads without a bound.

**Repair and acceptance.** Page history with stable ordering and acknowledge only returned message IDs or a snapshot cursor. Verify an arrival between read and update stays unread until displayed.

### 26. Compose can erase the Groq credential

[docker-compose.yml](docker-compose.yml)

backend.env_file supplies the key, but environment also sets GROQ_API_KEY from Compose interpolation. If only backend/.env defines it, the explicit empty value overrides it.

**Repair and acceptance.** Use one source of truth for this key. Validate provider selection with a dummy value defined only in the backend env file; avoid printing credentials.

### 27. Frontend lint fails outside the current CI gate

[frontend/package.json](frontend/package.json)

npm run lint --prefix frontend reported 47 errors and 5 warnings. The workflow builds the frontend but omits its lint script.

**Repair and acceptance.** Run the command for the complete current file/line inventory. Resolve unused bindings and dependency problems, preserving effect behavior. Add the passing check to the workflow and rerun the production build.

## Verification baseline and limits

The production frontend build passed. Backend tests reported five passes and one skip. The skipped test exercises competing reservations, retries and adjacent dates and needs an isolated MongoDB replica set through `TEST_MONGO_URI`. The local Docker daemon was unavailable. Frontend lint failed as described above. After repairs, run `npm test --prefix backend` against the isolated replica set, `npm run lint --prefix frontend` and `npm run build:frontend`.

The inventory covered the Express API, MongoDB models, React application, realtime and background services, deployment files and tests. Findings are source-level unless a command result or supplied production log is cited. Browser/device behavior, MongoDB interleavings, provider delivery, payment settlement and production configuration were not exercised end to end. This list records findings identifiable in this checkout, not a guarantee of exhaustive defect discovery.
