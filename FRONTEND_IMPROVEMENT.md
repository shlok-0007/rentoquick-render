# RentoQuick frontend improvement brief

Improve the four existing marketplace features in the React frontend. Work in `frontend/src` and use the existing routes, API helpers, Tailwind styles, icons, dialogs, and layout components. [FEATURE_IMPLEMENTATION.md](./FEATURE_IMPLEMENTATION.md#implementation-handoff) records the current backend behavior and configuration.

## 1. Checkout, booking prices, and dashboards

**Listing detail and checkout** · `pages/ListingDetailPage.jsx`

- Keep dates and availability next to the quote. Show the pickup and return dates, the rental duration, and the item title before payment. Place the itemized quote above the primary action. Use a compact checkout card on desktop and a single-column summary on mobile that leaves room for the calendar.
- Display the server-provided rental subtotal, renter fee with the quoted rate, refundable security deposit, applied discounts and credits, and total payable. Show taxes only when the quote supplies them. Use consistent INR formatting with Indian digit grouping and paise precision where needed. Distinguish a known zero from missing data.
- Give loading, blocked dates, invalid coupons, and network errors their own inline messages. Offer the relevant next action, such as editing dates, removing the coupon, or retrying the quote. If a quote changes, show the new breakdown and let the renter review it before submitting again. Keep the existing quote key, booking request ID, and payment retry flow.

**Booking details and extensions** · `components/bookings/BookingCard.jsx`

- Reuse the same summary layout for saved amounts and extension quotes. Label the refundable deposit and make the zero additional deposit explicit on extensions. Keep payment state beside the next available action, such as **Pay now**, **Retry payment**, or **Confirm item returned**.
- Show the saved commission rate and booked owner net in the owner view. Keep quoted earnings distinct from recognized earnings and payouts. Use a clear historical label for unavailable owner splits and show the recorded total for older bookings.

**Owner analytics and admin reporting** · `pages/AnalyticsPage.jsx`, `pages/AdminDashboard.jsx`

- Lead owner analytics with completed net earnings and pending estimates. Keep all-time figures distinct from the current UTC month. Follow with rental subtotal, recorded commission, current settings for new bookings, and the existing CSV download.
- Group admin figures under revenue, refunds and reconciliation, and commission settings. Give gross platform revenue visual priority. Show rental value and both fee components, with legacy fees, deposit totals, and refund amounts clearly labeled. Surface pending decisions and unallocated partial refunds beside the existing dispute or reconciliation entry point. Commission settings are read-only in the current API.

## 2. Rental assistant

**Files** · `pages/AssistantPage.jsx`, `components/layout/Navbar.jsx`, `pages/ListingDetailPage.jsx`, and `components/bookings/BookingCard.jsx`

- Make **Rental assistant** easy to find in desktop and mobile navigation. Keep it distinct from peer messages. From a listing or booking, display a context label with a way to clear the context. Use an authorized title when available and a generic label otherwise.
- Offer a few actionable starter prompts for finding an item, checking dates, and asking about earnings or policies. Let a prompt fill the composer so the user can edit dates or budget before sending. Preserve the typed question and last successful reply when a request fails, and provide a retry action. Cancel or ignore stale requests when the page or context changes.
- Replace generic field-name formatting for common responses with readable listing cards, booking summaries, and earnings sections. Use the API's listing links, dates, price, deposit, availability, and budget result. A budget match should say whether it includes the deposit. An availability result without concrete dates should prompt for dates.
- Handle no matches, missing booking context, rate limits, and temporary service failures visibly. The current endpoint accepts one question with optional context. Keep any on-screen history local to the page and avoid implying that the server remembers past questions.

## 3. Condition reports and dispute evidence

**Files** · `components/bookings/BookingHandover.jsx` and `pages/DisputesPage.jsx`

- Use one evidence layout in Bookings and Disputes. On desktop, place pickup and return side by side. On mobile, stack them in chronological order. Label the stage, timestamp, photo number, and acknowledgement so users can compare the same angles. Reuse the existing image lightbox if it supports authenticated blob URLs and keyboard navigation.
- Before upload, show thumbnail previews with remove and retake options. Validate the existing limits of three JPEG, PNG, or WebP files of up to 2 MB each. Track upload progress where available and keep the selection after a recoverable failure. After submission, show when photos are saved and when AI inspection is still running.
- Show possible new damage, possible missing parts, and insufficient evidence as distinct text labels. Link each finding to its photo and keep original photos visible when AI is unavailable. Explain that the findings support human review. Make counterparty acknowledgement and dispute resolution separate actions.
- Use the authenticated photo endpoint and clean up blob URLs after use. Provide clear processing, retry, unavailable-photo, and permission-denied states. Respect the server's booking stages, participant permissions, and admin dispute access.

## 4. Trust profiles

**Files** · `pages/TrustPage.jsx`, `pages/ProfilePage.jsx`, `pages/ListingDetailPage.jsx`, and `components/bookings/BookingCard.jsx`

- Use a compact trust preview near the owner name on listing details and next to the relevant counterparty on a booking. Keep a link to the full public trust profile. Reuse the same trust summary on the signed-in user's profile.
- Label the panels **As an owner** and **As a renter**. Place rating and review count together, then completed rentals and cancellations attributed to the account. Show the on-time return percentage with the sample count. Use **No ratings yet** and **Insufficient return history** where appropriate.
- Render email and phone verification badges only when the API supplies verified flags. Keep public displays limited to summary data. Describe the relevant rental side without presenting it as a permanent account role.

## Shared UI and verification

- Use existing RentoQuick typography, colors, and component styles. Share currency formatting and price-summary markup where it removes duplication. Keep primary actions visible without covering fields on small screens. Use visible focus states, descriptive controls, text labels alongside status colors, and appropriate live announcements for quote, assistant, and upload results.
- Continue to use `frontend/src/api/index.js`. Render server amounts, dates, access checks, and statuses directly. Keep booking confirmation, Razorpay verification, earnings recognition, and refund decisions governed by the existing API.
- Run `npm run build:frontend` and lint the touched frontend files. Do one short desktop and mobile walkthrough with two accounts or API fixtures. Verify a ₹1,000 rental with a ₹500 deposit shows ₹1,530 payable, then check a stale quote, a grounded assistant response, pickup/return evidence with an AI failure, and an empty trust profile. Keep the existing verification scripts and record any flows that require live credentials.
