# RentoQuick usability redesign prompt

Act as the product designer and frontend engineer for the existing RentoQuick marketplace. Start with the live local UI, App routes, shared navigation, search and filter state, rental detail, bookings and owner workflows. Read the UI masterplan and retain the existing photography, identity, dark mode and motion preferences.

Walk through three tasks as a first-time visitor, a returning renter and an owner.

1. Find an item within a budget for specific dates, adjust one constraint, and return from details without losing context.
2. Locate saved items, messages, search alerts, support and an upcoming booking. Understand which actions require sign-in.
3. List a product, manage it, find incoming booking requests and review earnings. Keep administrative tools role-specific.

Identify duplicated controls, hidden options, unnecessary steps, misleading labels and accessibility issues. Prioritize navigation, action placement and useful feedback. For each change document the observed problem, exact new layout, interaction, small-screen fallback, affected files and a reproducible acceptance check. Include compact wireframes and a route map. Save the plan as RENTOQUICK_UX_PLAN.md before editing application code.

Implement the plan with the existing React components and dependencies. Preserve deep links, dates, authentication redirects, API parameters, booking and payment rules. Use real data only. Test light and dark themes, keyboard operation, browser history, guest and signed-in navigation, responsive widths from 320 to 1920 and the production build. Record what passed and any remaining limits. Keep the work local.
