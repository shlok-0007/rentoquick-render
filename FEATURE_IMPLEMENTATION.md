# RentoQuick marketplace implementation brief

Implement the four features below in the existing Express, Mongoose and React application. Start with pricing because the assistant and earnings screens need the same backend answers. Use **5% owner commission and 3% renter service fee**. The detailed ₹1,000 example supersedes the earlier 6% / 4% figures. Ownership and renting are relationships to individual listings and bookings. Keep the existing user/admin account model and the self-booking check.

## 1. Two-sided commission

**Current integration points.** In `backend/src/controllers/bookingController.js`, `calcPricing` chooses daily, weekly or monthly pricing, rounds the rental subtotal and applies `PLATFORM_FEE_RATE` from `backend/src/config/constants.js`. Extensions reuse it and remove the second deposit. Independently, `frontend/src/pages/ListingDetailPage.jsx` calculates a 10% fee. Replace both sources of fee arithmetic with one backend service and a read-only checkout quote. Keep quote requests free of reservations, coupon redemptions and referral-credit writes.

| Amount | Rule for new bookings | Example |
|---|---|---:|
| Rental subtotal | Existing duration and tier pricing | ₹1,000 |
| Owner commission | Rental subtotal × 5% | ₹50 |
| Owner net earnings | Rental subtotal less owner commission | ₹950 |
| Renter service fee | Rental subtotal × 3% | ₹30 |
| Renter charge before deposit, taxes or credits | Rental subtotal plus renter fee | ₹1,030 |
| Platform gross revenue when eligible | Sum of the two fees | ₹80 |
| Checkout with ₹500 refundable deposit | ₹1,030 plus deposit | ₹1,530 |

- Use integer paise for money arithmetic. Round each fee once to the nearest paise, then sum. Keep existing rupee API/storage fields compatible and preserve the Razorpay paise boundary. Calculate both fees on the tier-priced rental subtotal before existing coupon and referral deductions, following the current discount order. Keep discounts visible and bounded, and apply them once. Exclude deposits, fees, taxes and delivery from the fee base. Only show taxes if already implemented.
- Add validated configurable `ownerCommissionRate` and `renterServiceFeeRate`, defaulting to 0.05 and 0.03. Extend `backend/src/models/Booking.js` with a versioned pricing snapshot containing both rates, `rentalSubtotal`, `ownerCommission`, `renterServiceFee`, `ownerNetEarnings`, `platformGrossRevenue`, deposit and final total. For existing readers of new records, `pricing.subtotal` and `pricing.platformFee` may alias rental subtotal and renter fee. Never add an alias to the total twice.
- Build creation and extension quotes with the same service. Revalidate price and availability inside the existing reservation transaction. If the accepted quote changes, show a refreshed breakdown before commitment. Save one immutable snapshot per booking or extension. Preserve the unique renter/requestId retry path, extension safeguards and coupon/credit transaction. Return stored amounts on retries even after a rate change. Never calculate a second commission when verifying payment, refreshing a dashboard or processing a webhook.
- Preserve actual Razorpay order creation, capture verification and reconciliation in `razorpayController.js`. Charge the stored payable. With missing credentials, allow applicable quote/booking flows and surface payment unavailability. Never mark a payment, payout or refund successful without evidence. Delivery integrations and delivery commission are outside this change.
- Use one recognition rule in owner analytics, admin totals, CSV and assistant tools. Suggested policy: show valid open rentals as pending projections. Recognize both fees and owner earnings only on completed, verified-paid rentals clear of disputes and reconciliation. Applied paid extension rows carry their own amounts and inherit the parent completion gate. Count their money once and their parent as one rental. Exclude cancelled, rejected, fully refunded and unresolved transactions from earned totals even if an earlier capture exists.
- In `disputeController.js`, distinguish a refund decision from a confirmed refund. Persist confirmed adjustments idempotently using the provider reference and component amounts. Reconcile supported refund events against the original payment and cap cumulative refunds at captured amounts. Separate deposit returns from rental and fee refunds. Reverse only affected earned components for a confirmed partial refund, using the original snapshot rates for a reversed rental portion. Hold ambiguous partial refunds for reconciliation. Keep the original quoted amounts available for audit.
- Wire the server quote into `ListingDetailPage.jsx` through `frontend/src/api/index.js`. Show subtotal, renter fee with actual rate, refundable deposit, applicable discounts/taxes and total payable. Use the saved breakdown on booking detail/cards. Extend `analyticsController.js` and `AnalyticsPage.jsx` with owner subtotal, commission with rate, and pending/completed net earnings. Extend `adminController.js` and `AdminDashboard.jsx` with total rental value, owner commission revenue, renter fee revenue, gross platform revenue, cancellations and refund counts/amounts. Label reporting periods and recognition basis. Show the active commission settings and their source. If editable in-app, restrict writes to admins and apply changes prospectively.
- Existing bookings without a pricing version retain their recorded totals, deposit and legacy platform fee, including outstanding payment orders. Report identifiable legacy fees separately and mark unavailable owner splits as historical/unknown. Avoid schema defaults that make historical records appear to carry the new rates. Use additive schema changes without repricing or reseeding production data.

## 2. Database-grounded Gemini assistant

Add a dedicated rental assistant entry point in the existing React navigation, with optional listing or booking context. Keep peer messages and AI listing generation as separate existing flows. Add a backend assistant route and server-only Gemini configuration in `backend/.env.example`. Validate structured tool arguments, enforce access in each query and send only the fields needed for that answer. Give the assistant read-only operations. Resolve returned listing/booking IDs and render prices, dates and links from backend results.

| User request | Data and expected answer |
|---|---|
| “Find me a laptop for 5 days under ₹3,000.” | Search active marketplace Listing records. Apply duration pricing and renter fees, show the refundable deposit and total payable separately, and state which total fits the budget. If dates are missing, show candidates and ask for pickup date before claiming availability. |
| “Can I rent this camera from Friday to Sunday?” | Resolve concrete local dates, display pickup and return dates, and use the booking flow's start-inclusive/end-exclusive overlap rule. Check owner blocks, rental limits, availability flags and reserved statuses from `utils/reservations.js`. Booking creation still rechecks availability. |
| “Which product is better for my college project?” | Compare actual listing features, price and availability against project needs. Ask for the missing requirement when it affects the choice. Link to the compared listings. |
| “What should I charge for my DSLR?” | Use comparable local marketplace listings and available rental history. Distinguish asking rates from booked rates and show the sample size. |
| “How much can I earn this month?” | For the signed-in owner's listings, use the same monthly pending and completed net figures as the dashboard. Label any occupancy assumption separately. |
| “Why is my product not getting bookings?” | Check ownership, listing visibility, blocked dates, recorded views, bookings and comparable prices. Separate observed facts from possible explanations. |
| Policies, booking summaries and rental problems | Use actual published marketplace policy/FAQ content, the participant's authorized booking snapshot and timeline, and the existing dispute path. Say when a policy or answer is unavailable. |

Reuse listing queries and booking eligibility logic from `listingController.js` and `bookingController.js`. Product suggestions used during listing creation are a different data source. A provider failure, empty search or insufficient evidence should produce an explicit unavailable/no-match answer. Never invent a product, policy, booking, damage claim or availability result. Keep credentials, contact details and other users' private booking data out of model context.

## 3. AI condition inspection and dispute evidence

Extend `Booking.conditionReports`, the condition endpoints in `routes/bookings.js` and `bookingController.js`, and `frontend/src/components/bookings/BookingHandover.jsx`. The app already accepts pickup/return photos, enforces one submission per stage and supports counterparty acknowledgement. Let the renter upload photos at receipt and return through this flow. Preserve participant access, stage checks, original photos, submitter, timestamps and acknowledgement.

Save evidence before calling Gemini vision. For pickup, describe visible condition and identifiable accessories. For return, compare with the saved pickup photos for the same booking. Store structured observations, stage/photo references, possible new scratches, damage or missing parts, and uncertainty. Distinguish pre-existing marks and non-comparable views. If an accessory or angle is absent from a photo, report insufficient evidence unless the comparison supports a finding.

Store analysis status, model, analysis time and evidence version with the result. Make retries idempotent per evidence set. A timeout or missing key should leave the evidence viewable and analysis retryable. Serve evidence through participant-authorized access and allow authorized dispute admins to inspect it. Use stored upload identifiers, including the local-upload fallback, as model inputs. Show both stages side by side with findings linked to photos in the booking and existing dispute UI. Deposit decisions stay with the human dispute process.

## 4. Trust profile for both sides of one account

Extend the profile API and `frontend/src/pages/ProfilePage.jsx`. Expose the public trust summary from the listing/booking counterpart view. Use `models/Review.js` and `reviewController.js`, which already distinguish item, owner and renter reviews. Compute owner and renter averages and counts independently by reviewee and type. Keep item reviews in the listing rating. Derive author, subject and review direction from a completed booking. Preserve one review per eligible reviewer, booking and type.

- Count distinct completed parent rentals separately as owner and renter. Show cancellation history as counts by side, attributing cancellations via `cancellation.cancelledBy`. Someone else's cancellation should not count against the user.
- Use verified email/phone flags backed by the actual verification flow. Show badges only. A populated contact field alone does not establish verification.
- Record an immutable actual return timestamp through the confirmed return flow. Compare it with the effective agreed return deadline, including applied extensions, using the booking's date semantics. Show on-time returns divided by eligible confirmed returns, alongside the sample count. For historical rentals without reliable return evidence, show insufficient history. Photo upload and record-edit times can differ from actual return time.
- Derive these aggregates from booking/review facts or update idempotently. Show empty histories explicitly. Expose only summary fields to counterparties and keep cancellation notes, private contact data and evidence within authorized views.

## Short verification and handoff

Keep automated coverage small. Reuse `backend/test/marketplace.test.js` and the existing Node test runner. Focus new assertions on two regressions:

1. A table-driven pricing test for the ₹1,000 example above, a fractional fee, and a discounted rental or extension. Verify deposit exclusion and that quote and stored payable agree.
2. A booking/reporting regression covering retry after a rate change, one earned entry on completion, cancellation/full refund exclusion, and a deposit-only return with zero fee reversal. Reuse existing fixtures and payment stubs.

Run the focused backend checks and `npm run build:frontend` from the repository root. Use one short manual walkthrough with two accounts: compare a known available and blocked listing through the assistant, inspect checkout and both dashboards, upload pickup/return photos, view the comparison from both accounts, and inspect role-specific ratings. Confirm a nonparticipant cannot open the private booking/evidence. Record any live Gemini or Razorpay checks skipped for missing credentials.

Finish the implementation handoff with the actual files changed, MongoDB fields/indexes and legacy behavior, environment settings, commands and observed results. Include the ₹1,000 example so a reviewer can reproduce the commission check without a live payment.

## Implementation handoff

### Files and database

- Checkout and earnings use `backend/src/services/commission.js`, `availability.js`, `earnings.js` and `refunds.js`. Booking, payment, dispute, analytics and admin controllers and routes use those services. React shows the results in Listing Details, Booking Cards, Analytics and the Admin Dashboard.
- The assistant uses `services/assistant.js`, `gemini.js` and `policies.js`. The assistant and homepage FAQ read the same policy content. Listing and booking links open the assistant with context. The Gemini response selects the operation and, for comparisons, references actual listed features.
- `services/conditionInspection.js`, `models/ConditionPhoto.js` and the booking routes store pickup and return images, run analysis, and serve images through authorized routes. Booking Handover and Disputes show both stages and the observations. Legacy uploads still use their original storage location. Previously public image URLs have their existing access rules.
- `services/trust.js` provides the public summary used by the profile page and counterpart links. Existing Review records supply separate owner and renter ratings. The completion action records `returnedAt`, and on-time scoring compares local calendar dates in Asia/Kolkata using the agreed return date after extensions.
- The additive MongoDB changes are versioned booking pricing fields, `returnedAt`, refund records and the decision hold, and photo/analysis fields on condition reports. The new condition photo collection stores one private blob per document and indexes `booking`. Booking adds a sparse lookup index on `paymentDetails.paymentId`. Existing historical bookings retain their amounts. Historical owner splits and returns without timestamps remain unavailable.

### Configuration and accounting

- Set `OWNER_COMMISSION_RATE` and `RENTER_SERVICE_FEE_RATE` on the backend for future bookings. Defaults are `0.05` and `0.03`. Coupons and referral credits reduce the renter's checkout total after fees are calculated.
- Set `GEMINI_API_KEY` and optionally `GEMINI_MODEL` on the backend. The default model is `gemini-3.5-flash-lite`. If Gemini is unavailable, the rental assistant still handles common search, availability, booking, earnings, and policy questions using the existing marketplace data. The assistant uses Google Gemini REST and condition inspection sends the submitted images to Gemini. See the [Google Gemini API reference](https://ai.google.dev/api/generate-content).
- Keep the existing Razorpay credentials and subscribe the signed `/api/payments/webhook` to `payment.captured` and `refund.processed`. Operators issue refunds through Razorpay. The marketplace records confirmed refunds and keeps deposit refunds separate from earned fees. Use refund notes `depositPaise`, `rentalPaise` and `renterFeePaise` or allocate a confirmed partial refund in the dispute view. The admin API also accepts the same fields at `PUT /api/admin/bookings/:id/refunds/:providerId`. Unallocated partial refunds stay out of earned totals during reconciliation. See [Razorpay refund APIs](https://razorpay.com/docs/api/refunds/).
- Owner and platform earnings require verified payment and completion. Paid applied extensions use the parent completion date. Pending monthly estimates use the expected return month. Reports use UTC months and show historical platform fees separately from the new fee split.

### Verification

`npm test --prefix backend` passed 10 tests. The MongoDB booking regression was skipped because `TEST_MONGO_URI` was unavailable. `npm run build:frontend` passed. A mocked HTTP walkthrough verified the ₹1,530 checkout quote, available and reserved date results, and denied a nonparticipant access to a private booking summary and condition photo. The live walkthrough requires a MongoDB replica set and Gemini and Razorpay test credentials. It remains unrun here.

To reproduce without a live payment, check the ₹1,000 case in the backend pricing test. The expected result is ₹50 owner commission, ₹30 renter fee, ₹950 owner net, ₹80 gross platform revenue, and ₹1,030 payable before deposit. Add ₹500 refundable deposit to reach ₹1,530. Use a separate replica-set test URI to also exercise booking retry after a rate change and completion reporting.
