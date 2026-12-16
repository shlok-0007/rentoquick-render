# RentoQuick • Finding, renting and managing items

This pass applies [the usability prompt](RENTOQUICK_UX_PROMPT.md) to the existing [visual masterplan](RENTOQUICK_UI_MASTERPLAN.md). Keep the photography, motion preferences, forest palette, theme tokens and component library. The goal is to make the next useful action visible on each screen. The observations below come from local code and browser inspection, without user research or conversion estimates.

## 1. Search where results change

At 390 px the sort control and Save Search occupy the first row, Filters wraps below and the search field is inside the drawer. At 1280 px there are two search boxes with different URL behavior. The sidebar uses a second scrollbar for categories, truncates names and pushes price and dates down.

Desktop at 1024 px and above

~~~
Browse rentals                             [Save search]
[ Search rentals                   | City        ] [Sort]
---------------------------------------------------------
Filters             [Budget x] [Dates x] [Clear all]
Category selector   8 rentals
Daily rate          [photo]      [photo]      [photo]
Pickup / Return     title        title        title
Condition           rate         rate         rate
~~~

Mobile and tablet

~~~
Browse rentals                  [Save]
[ Search rentals                    ]
[ City                 ] [ Filters 2 ]
8 rentals                [ Newest   v ]
[Dates x] [Max ₹900 x] [Clear all]
[              photo                ]
~~~

- In ListingsPage and Navbar, give the results page one visible search field. Keep city next to it on wide screens. Suppress the duplicate header search on this route. Keep the existing 300 ms debounce and URL-driven API. Provide visible labels or accessible names, 44 px controls and a live count with correct singular and loading states.
- Put category in a native selector. Keep rate, dates and condition controls together. Below 1024 px show a filter count and use the Radix sheet with explicit Apply, Reset and Cancel. Reset only the drawer fields. Keep text and city intact. Escape restores focus. Allow the keyboard and safe area room.
- Show removable category, condition, budget and date chips. Treat pickup and return as one range. Clear all resets the entire search. Keep sorting independent. Offer save only for fields the current save API receives. Explain the date exclusion when relevant. Guest save opens login with the complete results URL and requires a deliberate save after return.
- Pass when searching Sony in Mumbai, setting a maximum and dates, removing dates and reloading retains all other fields. Cancel a drawer edit and confirm the original query remains. Check zero matches and failed requests.

## 2. Return to the comparison

ListingDetailPage currently has no visible return to results. ListingCard and QuickPreview pass dates but omit the source page. Carry a router state marker from results through both links. Show a Back to results link above the gallery. Use browser Back for the marked entry and provide a real URL for opening a new tab. Direct visits offer Browse rentals. Keep the sticky checkout action untouched.

~~~
< Back to results
[ Gallery and item information ] [ Booking panel ]
~~~

Pass when direct and preview navigation return to the same query, order and page. Verify the dates in the booking sheet before and after login.

## 3. One account menu across devices

Navbar currently maintains different link lists. Mobile omits disputes and saved searches. Desktop buries the inbox in a long dropdown. Share one grouped account component, keep the mobile messages button and add direct desktop inbox access with the unread count. Retain the assistant, language, theme, notifications, guest sign-in and listing CTA. Keep the existing mobile dock and workspace shortcuts. Use an internally scrolling menu on short screens.

| Group | Destination | Route |
| --- | --- | --- |
| Renting | Bookings, wishlist, search alerts | /bookings, /wishlist, /saved-searches |
| Hosting | My listings, incoming requests, earnings | /my-listings, /bookings?role=received&status=pending, /analytics |
| Account | Profile, disputes, admin for admins only | /profile, /disputes, /admin |
| Direct | Inbox, assistant, list an item | /messages, /assistant, /listings/new |

Pass when the same signed-in user can reach each destination with either menu, Escape restores focus and a renter has no admin entry. Check that inbox access does not clip the header at 1024 px.

## 4. Owner decisions and booking status

MyListingsPage presents daily rate times lifetime rentals, which can be mistaken for earnings. Replace it with an actual inventory count. Exclude unrated items from the displayed mean. Put the pending requests shortcut beside listing creation and link to earnings from the owner area. Preserve the existing listing actions and moderation state.

~~~
My listings                   [Requests] [List an item]
[Listed] [Available] [Average rating]    View earnings
[Photo | title, price and status | View Edit Delete]
~~~

BookingsPage reports the current page length as a total, uses a generic empty state for filtered results and separates status from role. Keep URL parameters. Put renting and hosting in a single segmented control, use a compact status selector on phones and labeled buttons on desktop. Display the page count only after loading. Empty filtered results offer a one-click return to all statuses for the same role. Empty inventories link to their appropriate next task. Keep BookingCard, checkout and all server eligibility rules intact.

Pass when incoming requests opens Hosting with Pending selected, clearing status keeps Hosting, and a renter can switch back to Renting. Verify both an existing paid fixture and an empty result.

## Validation

Use the isolated preview with sample data. Exercise 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px. Check keyboard escape, long labels, text contrast on hover, horizontal overflow, and dark and light appearance. Run frontend lint, build and whitespace checks. Do not submit real payments, change moderation decisions or deploy.

### Local implementation results

The implemented results toolbar keeps sorting alongside the live result count at all widths. Search and city share the row above on desktop. The mobile drawer resets only its own fields. The shared account links live in `frontend/src/components/layout/AccountLinks.jsx`. Layout rules are in `frontend/src/workspace.css`.

| Local check | Result |
| --- | --- |
| Edge viewport sweep across all nine widths | No page or header overflow detected on home, filtered results, inventory, incoming requests and renter bookings |
| Guest and renter | Both card and preview returned to the original results URL. Removing the date chip cleared both dates. Search, city and maximum survived sign-in. |
| Filter and account keyboard checks | Escape returned focus to Filters and Account menu. Cancel preserved the prior price. |
| Empty and failed search | Cleared a zero-result search. Retried a simulated 503 with the same query. |
| Owner and admin | Requests opened pending hosting bookings. Clearing status retained Hosting. Switching to Renting revealed the existing fixture. The admin account had the dashboard link and the renter account did not. |
| Mobile quote | Two selected dates survived sign-in. The preview API returned ₹2,400 rental, ₹72 service fee and ₹5,000 refundable deposit. |
| Static checks | Frontend lint, production build and Git whitespace checks passed. |

These are local browser checks with seeded inventory. Physical devices, assistive technology, live payments and external alert delivery remain unverified.
