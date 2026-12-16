# RentoQuick • Visual design and interaction guide

## First impression

Open with one wide travel photograph, an orange-jacketed photographer against the mountains. Keep the subject on the right, let the forest provide contrast for the headline, and carry the image onto phones. Pair a bold sans-serif first line with an italic mint second line. The promise is simple. Rent equipment locally for the days you need it.

Give search the strongest visual weight. A white segmented control groups the item, city and date range beside one dark green Search button. Use permanent field labels. Open the date picker on demand with clear and done actions. Show the selected dates in the trigger. On small screens stack the fields below the photograph and keep the search action full width.

## Photography and navigation

Place six pastel product photographs directly below the hero. A camera, headphones, tent, drill, scooter and guitar lead to a relevant inventory search. Keep the full category list one action away. Crop product art consistently and reserve its dimensions before loading. Use owner photos for live listings and a labeled fallback if a photo fails. Avoid decorative badges and unverified statistics.

Use a restrained white header with the brand on the left and distinct actions for browsing, listing and account access. Use a compact mobile dock for frequent destinations. End the page with a short rental guide, an owner invitation, policy questions and a footer linking to working routes.

## Motion and controls

| Interaction | Timing | Feedback |
| --- | --- | --- |
| Home entrance | 480–700 ms | Reveal copy in sequence and settle the photo from a slight zoom. Keep search usable immediately. |
| Category hover or keyboard focus | 240 ms | Lift the tile slightly, enlarge the product and move the arrow toward its destination. |
| Press | 100 ms | Compress enabled buttons slightly. Restore on release. |
| Save | 280 ms | Fill the heart and give it a single pulse when the saved state changes. |
| Filters, menus and dates | 180–240 ms | Fade the overlay and slide the panel a short distance. Escape dismisses and returns focus. |
| New route or results | 220 ms | Fade content into place without shifting navigation or breaking fixed controls. |

Use CSS transitions and the existing Radix primitives. Animate transforms and opacity. Honor reduced motion, provide visible focus, keep hover effects optional and use text for errors. Keep motion away from prices, payment confirmation and QR codes.

## Acceptance

Check the page at 360, 390, 768 and 1366 px. Confirm that the photograph stays visible, search accepts keyboard input, dates can be changed or cleared, category links return relevant results, and back navigation works. Test sign-in, the wishlist, mobile filters, and a server-priced booking quote. Run frontend lint, production build and backend tests.

## Route reference

### Discover and book

| Route | Layout and behavior |
| --- | --- |
| `/` | Build a split hero with “What do you need to rent?” above item, city and optional date fields. Use one editorial photograph of real equipment in use to the right. On phones lead with search, then categories and listings. Move How it works, owner CTA and FAQ below inventory. Show statistics only when verifiable. |
| `/listings` | Put the result count, sort and Save search above a grid. Use a 248 px filter rail on wide screens and a mobile filter sheet with Apply and Reset. Show removable active filters. Adapt from one to four columns while keeping cards legible. Preserve the query and scroll position on return from a listing. |
| `/listings/:id` | Lead with a gallery and accessible full-screen viewer. Put title, location, condition, owner trust, description and reviews alongside a sticky booking panel. On phones show the rate or selected total and one action opening the calendar and cost breakdown. Show unavailable dates and explain why submission is disabled. |
| `/wishlist` | Reuse the results grid. Show unavailable items explicitly, allow removal and provide a route back to browsing when empty. |
| `/saved-searches` | Summarize each saved query in readable text. Reopen the matching results with filters intact and offer a clearly labeled removal action. |
| `/trust/:id` | Lead with public identity, verification indicators and review history. Explain each trust signal using available evidence. Keep private contact data out of the public view. |

Preserve the [results page](frontend/src/pages/ListingsPage.jsx) URL keys `search`, `city`, `category`, `minPrice`, `maxPrice`, `condition`, `sort`, `page`, `startDate` and `endDate`. Reset pagination when filters change. In a mobile sheet, Cancel discards draft edits. A zero-result screen should offer to clear one constraint while keeping the rest.

### Owner and rental workspace

| Route | Layout and behavior |
| --- | --- |
| `/listings/new` and `/listings/:id/edit` | Share a form shell. Use the existing [step definitions and validation](frontend/src/schemas/listingForm.js). Show progress, field errors, photo previews and a compact listing preview. Preserve input on Back and failed submissions. Preload saved values during editing. Distinguish Publish from Save changes. |
| `/my-listings` | Pair the item thumbnail and rate with availability, status and the next permitted action. Move secondary actions into a labeled menu. Confirm destructive changes using the listing title. |
| `/bookings` | Separate renter and owner views. Lead each row with item, dates, status and the next permitted action. Expand to show the timeline, payment details, extensions, handover and eligible review or dispute actions. Make pending and failed payments distinguishable. |
| `/analytics` | Lead with recognized earnings. Label time periods, explain commission and distinguish booked amounts from recognized income. Provide numeric summaries alongside charts and a helpful first-listing state. |
| `/disputes` | Associate each case with the item and booking. Show current status, evidence, dated updates and available next actions. Keep drafts after upload errors. |

Keep [PriceSummary](frontend/src/components/bookings/PriceSummary.jsx) as the shared receipt. Display subtotal, applicable fees, refundable deposit, discounts, credits and total payable in that order. Preserve legacy pricing, owner-only commission details and extension amounts. Use the values returned by the server. A payment callback still awaiting confirmation should show a pending state and a way to check status before retrying.

In [BookingHandover](frontend/src/components/bookings/BookingHandover.jsx), label pickup and return prominently. Show who presents the code and who confirms it. Keep the code high contrast with clear space around it. Include recovery for expired codes and denied camera access where scanning is available. Announce success after server confirmation.

### Accounts, communication and administration

| Route | Layout and behavior |
| --- | --- |
| `/login` and `/register` | Use a centered, single-column form with persistent labels, password visibility, autofill and a clear switch between flows. Show Google sign-in when configured. |
| `/forgot-password` and `/reset-password/:token` | Reuse the account shell. Show request confirmation, password requirements, expired-link recovery and a clear return to sign-in. |
| `/verify-email` | Show the masked destination, a paste-friendly verification field, resend availability and inline feedback for invalid or expired codes. |
| `/profile` | Group identity, contact details, security, referral and notification controls. Make saved, unsaved and failed changes easy to distinguish. |
| `/messages` | Use a conversation list and active thread on desktop. On phones open one thread at a time with Back restoring the list. Keep item context visible, preserve drafts and avoid forced scrolling while reading earlier messages. |
| `/assistant` | Start with example questions about finding an item or understanding a booking. Render supported listing links, a cancel or retry action where available, and a clear service-unavailable state. |
| `/admin` | Keep Overview, Users and Listings. Use compact totals and scannable rows with explicit action labels. On narrow screens show the essential fields first and expand the rest. Preserve admin authorization and confirm consequential actions against the named record. |
