# RentoQuick UI masterplan

**13 December 2026 · Design and engineering specification · Local working tree**

## Executive summary

A renter should be able to answer three questions before paying. Is this the right item? Can I have it on my dates? How much will I pay and how much is refundable? An owner needs to see the next handover, outstanding requests and recognized earnings. Give those decisions more space than promotional content.

Keep the existing mountain photograph, orange jacket, pine brand and mint italic headline. Invest first in **continuity from search to receipt**. Restore a renter’s place in results, retain dates through verification, handle quote changes explicitly and make a pending payment recoverable. Follow with the gallery, owner workspace and accessible motion. Ship a working photo-led experience before considering 3D.

**Read in order** — [audit](#audit-and-boundaries) · [stack](#technology-decisions) · [tokens](#design-system) · [home](#discovery-story) · [motion](#motion-score) · [components](#component-contracts) · [routes](#route-playbook) · [transactions](#transaction-and-workspace-details) · [images](#asset-production) · [migration](#delivery-sequence) · [tests](#release-evidence).

## Audit and boundaries

Baseline includes uncommitted local work. [App.jsx](frontend/src/App.jsx) has 21 named routes and a wildcard redirect. [UI_REDESIGN.md](UI_REDESIGN.md) describes both a photographic hero and an earlier split layout. Follow the implemented photographic composition. The split sign-in layout, date popover, featured filter tabs, mobile filter dialog, safe-area dock, checkout quotes and motion preferences already exist. Extend them. Preserve the URL contract and role guards. All proposed modules, experiments and acceptance checks below are future work.

| Evidence in the current tree | Consequence | First correction |
|---|---|---|
| Layout keys main by pathname. ScrollToTop and ListingDetailPage both reset position. | A return trip can strand shoppers at the first result. | Give history restoration to one owner. Cache scroll and focused item by location key, restore after results settle on POP, reset on PUSH and honor fragments. |
| Hero uses separate native dates while detail computes calendar-day differences. A same-day interval can reach search. | Search and checkout can disagree. | Share local date-only parsing, require return after pickup for a full range, explain incomplete dates and revalidate on the server. |
| Categories uses a six-up JPEG and a special camping search. Featured listings filter a fetched subset. | Crops share one download. Local tabs cannot describe all inventory. | Use independent crops and label scope. Retain camping keyword behavior until inventory taxonomy is reconciled. |
| ListingCard reads the first photo. Detail fetches item, reviews and protected dates together. | A review failure can send the user away from a valid product. | Split optional requests and retry controls. A failed availability request must leave dates unknown. |
| Page-level toasts coexist with embedded errors. Account and listing forms repeat label and error markup. | Errors can disappear or lack a field association. | Keep inline messages until corrected, link via IDs and focus a summary after submit. |
| index.css mixes semantic variables, legacy glass and coral names, utility overrides and remote fonts. App.jsx owns toast colors. | Brand, contrast and motion changes require multiple edits. | Move tokens first, migrate one family at a time and remove overrides only after a usage scan. |
| Navbar has desktop notifications, mobile menu and an unread conversation counter. Footer contains real routes. | Small-screen users need equal access to account actions. | Add a mobile notification entry, preserve language controls, push opt-in and admin checks. |
| HostCTA, StatsBar, Testimonials and WhyChooseUs remain on disk outside HomePage. data/content.js includes fallback inventory. | Reintroducing old sections risks fabricated evidence. | Keep dormant content disconnected. Use live APIs, label estimates, omit unsupported sections. |

### System map

```mermaid
flowchart TD
  A[React Router and guards] --> B[Layout and account shells]
  B --> C[Search URL and listings]
  C --> D[Detail and server quote]
  D --> E[Booking and Razorpay]
  E --> F[Bookings and condition reports]
  F --> G[Returns, reviews and disputes]
  A --> H[Owner and admin workspaces]
  C --> I[Axios API client]
  D --> I
  E --> I
  F --> I
  G --> I
  H --> I
  I --> J[Express middleware and controllers]
  J --> K[MongoDB and reservation services]
  J --> L[Payment, media, email and AI adapters]
  J --> M[Optional Redis and BullMQ]
  J --> N[Socket.IO and notification services]
  N --> B
```

Paths below use **F = frontend/src**, **B = backend/src**, **C = frontend/src/components**, **P = frontend/src/pages**. Keep controller and data contracts in place. Read [server mounts](backend/src/server.js), [client methods](frontend/src/api/index.js) and [route modules](backend/src/routes) together before changing UI calls.

| Service boundary under B | Existing responsibilities | UI invariant |
|---|---|---|
| routes/auth.js, middleware/auth.js, models/User.js, services/trust.js | Password and Google login, email verification, recovery, avatar, wishlist, public reputation | AuthContext owns session. Clear private caches on account switch. Public trust uses the public projection. |
| listings.js, products.js, ai.js, rentability.js in routes | Search, geocoding, owner inventory, uploads, suggestions, verification and imports | Use server category names and returned moderation state. Redis or provider failure must leave manual input usable. |
| routes/bookings.js, services/availability.js, utils/reservations.js, utils/transaction.js | Quotes, status changes, watches, extensions, protected dates, condition evidence | Server arbitrates conflicts. No speculative success. Distinguish read failures from empty ranges. |
| routes/payments.js, routes/coupons.js, services/commission.js, services/refunds.js | Orders, verification, status, credits, fee snapshots and refunds | Keep request identity and booking association. Show status from the API. |
| routes/handover.js, services/qrHandover.js, services/conditionInspection.js | Code generation and verification, protected evidence, analysis and acknowledgement | Display stage and role. Keep private photos behind authorized requests. |
| routes/messages.js, chat.js, notifications.js, push.js | Conversation history, guardrails, read state, subscriptions | Merge events by stable ID. Unsubscribe on unmount. Request notification permission on explicit intent. |
| routes/reviews.js, disputes.js, savedSearches.js | Replies, likes, resolutions, saved filters and alerts | Keep actor permissions and case history. Restore failed edits. |
| routes/analytics.js, admin.js, services/earnings.js | Owner statements, platform revenue, approvals and reconciliation | Separate owner and platform money. Gate privileged actions at both existing layers. |
| services/assistant.js, assistantFallback.js, policies.js | Contextual help, fallback responses and FAQ content | Label fallback answers and link only returned records. Policy copy stays server-driven. |

## Technology decisions

Keep the checked-in dependency graph for the first release. The lock resolves React/DOM 19.2.4, Tailwind 3.4.19, Router 7.18.7, Radix Dialog 1.1.17, Popover 1.1.17, Lucide 0.575.0 and Zod 4.6.7. Keep JSX, existing Axios interceptors, Socket.IO, date-fns, react-hot-toast, cmdk, CVA and clsx. Use native scrolling, CSS, IntersectionObserver and Radix. **The baseline needs no additional runtime dependencies.**

The table records publisher metadata retrieved 13 December 2026. Version and date describe the latest tag and its publication, a maintenance signal only. React ranges are declared peers. A dash means no direct React peer declaration. A compatible range still requires build and browser verification. Each name links to the project and each version to its package record. All sampled latest tags had no deprecation message. Review terms again when pinning.

| Library | Latest · published | License | React peer | Decision and cost |
|---|---|---|---|---|
| [react](https://react.dev/) | [19.3.1](https://registry.npmjs.org/react/19.3.1) · 2026-10-14 | MIT | — | Keep React 19 and matched DOM. Use lazy boundaries. |
| [vite](https://vite.dev) | [8.4.2](https://registry.npmjs.org/vite/8.4.2) · 2026-12-08 | MIT | — | Keep Vite 8, split by route and inspect build chunks. |
| [tailwindcss](https://tailwindcss.com) | [4.3.5](https://registry.npmjs.org/tailwindcss/4.3.5) · 2026-11-06 | MIT | — | Keep v3 utilities. A v4 migration changes configuration and deserves separate visual tests. |
| [motion](https://github.com/motiondivision/motion#readme) | [15.0.2](https://registry.npmjs.org/motion/15.0.2) · 2026-12-08 | MIT | ^18.0.0 or ^19.0.0 | Optional Motion for React, formerly Framer Motion. Consider LazyMotion only for interruptible gallery gestures. CSS covers entrances. |
| [gsap](https://gsap.com) | [3.15.1](https://registry.npmjs.org/gsap/3.15.1) · 2026-11-04 | [GSAP Standard](https://gsap.com/standard-license/) | — | Defer GSAP and ScrollTrigger. Timeline orchestration adds lifecycle work. Use one observer for reveals. |
| [lenis](https://github.com/darkroomengineering/lenis) | [1.3.30](https://registry.npmjs.org/lenis/1.3.30) · 2026-12-01 | MIT | >=17.0.0 | Skip Lenis. Native scroll preserves history, keyboard and nested sheets. |
| [three](https://threejs.org/) | [0.187.0](https://registry.npmjs.org/three/0.187.0) · 2026-10-30 | MIT | — | Defer WebGL engine. Use a poster until a measured 3D case exists. |
| [@react-three/fiber](https://github.com/pmndrs/react-three-fiber#readme) | [9.8.2](https://registry.npmjs.org/@react-three/fiber/9.8.2) · 2026-10-14 | MIT | >=19 <19.4 | Only pair Fiber 9 with React 19 and compatible Three in an isolated viewer. |
| [@react-three/drei](https://github.com/pmndrs/drei) | [10.7.9](https://registry.npmjs.org/@react-three/drei/10.7.9) · 2026-09-25 | MIT | ^19 | Load specific helpers only with Fiber. Avoid environment downloads on landing. |
| [@react-spring/web](https://github.com/pmndrs/react-spring#readme) | [10.1.2](https://registry.npmjs.org/@react-spring/web/10.1.2) · 2026-06-24 | MIT | ^16.8.0 or ^17.0.0 or ^18.0.0 or ^19.0.0 | Skip spring runtime. CSS easing covers button feedback. |
| [@radix-ui/react-dialog](https://radix-ui.com/primitives) | [1.3.4](https://registry.npmjs.org/@radix-ui/react-dialog/1.3.4) · 2026-12-07 | MIT | ^16.8 or ^17.0 or ^18.0 or ^19.0 or ^19.0.0-rc | Keep controlled dialog for sheets, destructive actions and previews. |
| [shadcn](https://ui.shadcn.com) | [4.24.1](https://registry.npmjs.org/shadcn/4.24.1) · 2026-12-04 | MIT | — | Use patterns selectively. Generated component source brings styling and dependency ownership. |
| [lucide-react](https://lucide.dev) | [1.91.0](https://registry.npmjs.org/lucide-react/1.91.0) · 2026-12-12 | ISC | ^16.5.1 or ^17.0.0 or ^18.0.0 or ^19.0.0 | Reuse named imports. Keep license and applicable Feather notices. |
| [embla-carousel-react](https://www.embla-carousel.com) | [8.6.0](https://registry.npmjs.org/embla-carousel-react/8.6.0) · 2025-04-04 | MIT | ^16.8.0 or ^17.0.1 or ^18.0.0 or ^19.0.0 or ^19.0.0-rc | Optional carousel adapter if native snap fails drag tests. Load on gallery interaction only. |
| [swiper](https://swiperjs.com) | [14.5.0](https://registry.npmjs.org/swiper/14.5.0) · 2026-11-27 | MIT | — | Defer Swiper modules and theme CSS. Native snap plus controls suffice. |
| [lottie-web](https://github.com/airbnb/lottie-web#readme) | [5.13.0](https://registry.npmjs.org/lottie-web/5.13.0) · 2025-05-21 | MIT | — | Defer vector player and JSON. Use CSS or a short SVG stroke. |
| [@rive-app/react-canvas](https://github.com/rive-app/rive-react#readme) | [4.43.0](https://registry.npmjs.org/@rive-app/react-canvas/4.43.0) · 2026-12-10 | MIT | ^16.8.0 or ^17.0.0 or ^18.0.0 or ^19.0 | Defer canvas runtime and artboards. No interactive rig required. |
| [recharts](https://github.com/recharts/recharts) | [3.11.3](https://registry.npmjs.org/recharts/3.11.3) · 2026-11-29 | MIT | ^16.8.0 or ^17.0.0 or ^18.0.0 or ^19.0.0 | Optional analytics-only chunk with textual table fallback. Check react-is alignment. |
| [react-day-picker](https://daypicker.dev) | [10.0.2](https://registry.npmjs.org/react-day-picker/10.0.2) · 2026-09-30 | MIT | >=16.8.0 | Optional range picker behind existing date interface. Native fields remain fallback. |
| [sonner](https://sonner.emilkowal.ski/) | [2.0.8](https://registry.npmjs.org/sonner/2.0.8) · 2026-08-09 | MIT | ^18.0.0 or ^19.0.0 or ^19.0.0-rc | Keep existing toast host to avoid duplicate announcements. |
| [react-hook-form](https://react-hook-form.com) | [7.93.0](https://registry.npmjs.org/react-hook-form/7.93.0) · 2026-12-05 | MIT | ^16.8.0 or ^17 or ^18 or ^19 | Keep current controlled forms. Pilot only if measured rerender cost warrants a migration. |
| [zod](https://zod.dev) | [4.6.7](https://registry.npmjs.org/zod/4.6.7) · 2026-10-12 | MIT | — | Reuse existing form schemas and field maps. Keep server validation authoritative. |
| [@tanstack/react-query](https://tanstack.com/query) | [5.108.7](https://registry.npmjs.org/@tanstack/react-query/5.108.7) · 2026-12-08 | MIT | ^18 or ^19 | Defer cache layer. If adopted, begin with read-only listing queries, user-scoped keys and abort signals. |
| [@radix-ui/react-popover](https://radix-ui.com/primitives) | [1.3.4](https://registry.npmjs.org/@radix-ui/react-popover/1.3.4) · 2026-12-07 | MIT | ^16.8 or ^17.0 or ^18.0 or ^19.0 or ^19.0.0-rc | Reuse portal positioning and dismissal on dates. |
| [tailwind-merge](https://github.com/dcastil/tailwind-merge) | [3.7.3](https://registry.npmjs.org/tailwind-merge/3.7.3) · 2026-12-01 | MIT | — | Resolve v3 helper versus Tailwind 3 compatibility before relying on conflict merging. |


Use browser View Transitions as progressive enhancement on a supported same-document navigation. Feature-detect document.startViewTransition, respect reduced motion and skip the snapshot if the destination image is missing. Browser feature support varies. No package license applies. Use a plain Router link elsewhere. [Platform reference](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API) · [Router transitions](https://reactrouter.com/how-to/view-transitions)

The current merge helper documents v2.6 for Tailwind 3. Test conflicting padding, backgrounds, rings and breakpoint modifiers in F/lib/utils.js. Prefer explicit non-conflicting variants until a separate compatibility change. For GSAP, review license scope before commercial reuse. Lucide includes attribution terms. Check any downloaded animation or model separately. [Merge support](https://github.com/dcastil/tailwind-merge) · [GSAP terms](https://gsap.com/community/standard-license/) · [Lucide license](https://lucide.dev/license) · [Motion setup](https://motion.dev/docs/react-installation) · [Fiber compatibility](https://r3f.docs.pmnd.rs/react-three-fiber/getting-started/installation)

Commands for a future implementation checkout, from repository root. Use Node 22.12+ on the 22 line. Start each dev process in its own terminal with the existing development configuration. Optional experiments are mutually independent. Review the lock diff and remove any rejected pilot.

```sh
npm ci --prefix frontend --include=dev
npm ci --prefix backend --include=dev
npm run dev:frontend
npm run dev:backend
# Only where a specific test justifies the pilot
npm install --prefix frontend --save-exact embla-carousel-react@8.6.0
npm install --prefix frontend --save-exact motion@15.0.2
npm install --prefix frontend --save-exact react-day-picker@10.0.2
npm install --prefix frontend --save-exact recharts@3.11.3 react-is@19.2.4
```

## Design system

| Direction | Foundation / action / accent | Assessment |
|---|---|---|
| **Western Ghats · selected** | #FBFCF9 / #006653 / #C3F9D7 | Works with the existing outdoor photography and establishes a consistent color for irreversible attention points such as the payment amount. |
| Monsoon studio | #F5F7FC / #243B78 / #FFBD78 | Clear for electronics and charts, cooler than the current lifestyle direction. |
| Jaipur workshop | #FFF7EB / #883E25 / #EBB5A2 | Good for fashion and craft, harder to separate destructive and promotional actions. |

Use the first column of colors in light mode and the second in dark mode. Dark mode is proposed. Respect the OS until the user chooses a preference. Apply before paint, set color-scheme, keep product photography true to source and leave QR backgrounds white.

| Semantic role | Light | Dark |
|---|---|---|
| Canvas / raised surface | #FBFCF9 / #FFFFFF | #0D1916 / #172923 |
| Ink / secondary text | #142824 / #50635F | #F3FAF6 / #B7CEC6 |
| Primary / on primary | #006653 / #FFFFFF | #91E8BF / #10251C |
| Hover / pressed | #005446 / #003E34 | #B2F2D1 / #72D4A7 |
| Secondary surface / ink | #DDF4E9 / #004C40 | #214437 / #CCF8DE |
| Accent / ink | #FFB276 / #382009 | #F7A766 / #271604 |
| Separator / field edge | #DCE4DF / #71857E | #344940 / #829D91 |
| Focus / shadow | #006653 / #102A221A | #C3F9D7 / #00000052 |
| Success / surface | #11613F / #E1F6EB | #97E4BB / #103629 |
| Warning / surface | #805000 / #FFF2D2 | #FFDC96 / #462F12 |
| Error / surface | #A52A32 / #FFF0F1 | #FFB5B9 / #441C24 |
| Disabled ink / fill | #586861 / #E7ECE9 | #A0B5AC / #293C34 |

Use separators for decoration and field edges for actionable boundaries. Verify actual rendered pairs including overlays. Require 4.5:1 normal text, 3:1 large text and meaningful graphics, a visible focus indicator and redundant status text. Put white hero copy on a locally darkened area with a solid pine fallback. [WCAG 2.2](https://www.w3.org/TR/WCAG22/)

### Type and geometry

Keep **Plus Jakarta Sans** for headings and **Inter** for interface copy, with Georgia italic for the two-word hero accent. Instrument Serif can replace Georgia after a crop test. Manrope and DM Sans overlap the existing friendly sans role. Geist is a strong numeric alternative. Sora, Space Grotesk and Bricolage Grotesque introduce stronger character at the cost of more variable title widths. Avoid additional font downloads. Self-host licensed WOFF2 subsets, preload one above-fold face and supply system and Devanagari fallbacks. Allow Hindi line boxes to grow.

| Style | Phone → wide size / line height | Weight / tracking |
|---|---|---|
| Hero | 42 → 92 px / 1.04 | 800 / −0.045em, italic 400 |
| H1 | 28 → 40 / 1.16 | 750 / −0.035em |
| H2 | 22 → 32 / 1.22 | 700 / −0.025em |
| Card and H3 | 16 → 20 / 1.35 | 650 / −0.012em |
| Body and input | 16 / 24 | 400–500 / normal |
| Label and button | 14 / 20 | 600 / normal |
| Metadata | 13 / 18 | 500 / normal |
| Total | 22 → 30 / 1.2 | 700 / tabular numerals |

Use 4, 8, 12, 16, 20, 24, 32, 48 and 64 px spacing. Max width 1320, working forms 640, account 448, reading 720. Use 4 columns below 768, 8 at 768 and 12 from 1024. Gutters 16/24/40, gaps 12/16/24. At 1280 enable compact header search only if actions fit. At 1536 cap content. Radius 10 fields, 14 buttons, 18 cards, 24 sheets and 28 hero. Shadows 0 flat, 0 4px 12px for hover, 0 14px 40px for floating panels. Icons 16 inline, 20 actions, 24 navigation. Targets at least 44 × 44. Reserve dock height plus env(safe-area-inset-bottom). Use 100dvh and scroll-padding for the keyboard.

```css
:root {
  --rq-bg: #fbfcf9;
  --rq-ink: #142824;
  --rq-action: #006653;
  --rq-on-action: #fff;
  --rq-fast: 160ms;
  --rq-enter: 280ms;
  --rq-out: cubic-bezier(.2,.8,.2,1);
}
[data-theme="dark"] {
  --rq-bg: #0d1916;
  --rq-ink: #f3faf6;
  --rq-action: #91e8bf;
  --rq-on-action: #10251c;
}
:focus-visible { outline: 3px solid var(--rq-action); outline-offset: 3px; }
```

```js
// Merge into theme.extend in frontend/tailwind.config.js
const extension = {
  colors: {
    canvas: 'var(--rq-bg)', ink: 'var(--rq-ink)',
    action: 'var(--rq-action)', onAction: 'var(--rq-on-action)'
  },
  borderRadius: { control: '14px', tile: '18px' },
  transitionTimingFunction: { reveal: 'var(--rq-out)' }
}
```

## Discovery story

**Selected hero — a still photograph with optional scene changes.** Position the photographer at 74% x and 35% y. Preserve “Rent more. Own less.” Use “Choose a city and dates to find gear for your next trip.” Let a shopper switch between camera, tent and music stories via three labeled buttons. Only after interaction, decode one subsequent scene and crossfade. A separate “Explore cameras” link applies the relevant search. Never replace typed input. On mobile render one optimized crop. The alternative interactive 3D showcase burdens input and first paint. Reserve the editorial collage for an occasion collection where three separate objects help comparison.

1. Header 64 px. Draw a small two-corner frame around the existing bolt once on deliberate focus. Keep the wordmark static. After the search exits view, reveal a compact search, selected city and List an item. Use IntersectionObserver to replace the fixed scroll threshold. Keep the signed-in avatar, assistant, unread counters, language and notification menus. Restore trigger focus on Escape. Mark current routes including home in the dock.
2. Compose What, Where and When as one labeled form. Debounce suggestions 250 ms, abort stale requests, use a category match or location endpoint, offer manual city entry. Arrows navigate suggestions, Enter selects, Escape closes. Dates open a draft with Apply, Clear and Cancel. No geolocation prompt before a user action.
3. Present six real category links and View all. Keep 3 × 2 on compact phones when names fit, otherwise two columns. Support native horizontal swipe rails for optional collections with visible previous/next buttons. Maintain existing category strings from F/data/categories.json. Do not use demo counts.
4. Featured uses the featured response. A proposed weekend link calculates upcoming local dates and invokes existing filters. Occasion tiles can use explicit category searches. Recently viewed requires local consent-aware history, a clear action, account scoping and rehydration of active IDs. Trending nearby needs an approved geo/time aggregate. Personalized ranking requires a recommendation source. Hide each absent feed. Use real review permissions and public data before showing excerpts.
5. Follow inventory with a compact three-step guide, a link to list, server policies and footer. Show verification only per returned attribute. An optional estimator labels days × daily rate as hypothetical gross, with separate current fees only if supplied. No earnings guarantee.

## Motion score

Timing tokens in ms. **Out** = cubic-bezier(.2,.8,.2,1), **both** = cubic-bezier(.45,0,.25,1), **linear** = constant. Default engine CSS. IO = IntersectionObserver triggering CSS. VT = native View Transitions. Low cost means a small opacity or transform layer, medium means a decoded image, snapshot or multiple layers. **Reduced** always means final state immediately, no autoplay, smooth scroll, parallax or delayed input. A static icon and live status replace moving progress. Phone follows desktop unless overridden.

| Element and trigger | Start → end | ms / easing / engine | Phone and cost |
|---|---|---|---|
| Logo focus, hamburger open | corners 3px out → aligned, bars → X | 180 out CSS | tap, low |
| Header crossing sentinel | compact form opacity 0, y −6 → 1,0 | 200 out IO | show search icon, low |
| Hero first paint | photo scale 1.03 → 1, copy y 10 → 0 | 680 / 480 out CSS | copy only, medium |
| Optional scene and matching keyword | outgoing 1 → 0, incoming 0 → 1 | 420 both CSS, 9000 hold | manual only, medium |
| Pointer depth on hero | center → ±5 px, return on leave | 220 out CSS plus rAF | off, medium |
| Category focus and hover | y 0 → −3, product 1 → 1.04, arrow x +3 | 220 out CSS | press only, low |
| Rail enters viewport | opacity .6 → 1, y 8 → 0, 35 stagger capped at 4 | 420 out IO once | no stagger, low |
| Route push / back | opacity .85 → 1, x ±6 → 0 | 260 out CSS | fade only, low |
| Product open | active thumb bounds → gallery box | 300 both VT | skip on data saver, medium |
| Gallery image decoded | preview → full opacity | 180 out CSS | snap on swipe, medium |
| Sticky story / progress | pinned two panels → natural flow, scaleX 0 → 1 | scroll linked, linear IO + rAF | stacked, medium |
| Statistics on first successful load | label fixed, value fades in | 240 out CSS | identical, low |
| CTA hover / down | icon follows pointer ≤2 px, press scale 1 → .98 | 160 / 100 out CSS | press only, low |
| Field focus and floating label | label y 0 → −6, ring on | 150 out CSS | label always visible, low |
| Tab, filter, toggle, optional quantity | indicator x → selected, chip opacity 0 → 1 | 180 both CSS | same, low |
| Save confirmed / checkmark | heart 1 → 1.18 → 1, tick draws once | 280 out CSS | same, low |
| Tooltip, menu, notification | opacity 0 → 1, y 4 → 0 | 160 out CSS | tap disclosure, low |
| Dialog, drawer, date panel | backdrop 0 → .4, panel y 16 → 0 | 220 out CSS, exit 160 | bottom sheet, medium |
| Skeleton and empty illustration | low contrast sweep twice, illustration y 4 → 0 once | 1200 linear / 360 out CSS | static skeleton, low |
| Verified booking success | check 0.92 → 1 and short stroke | 400 out CSS | single check, low |

An optional automatic story requires a visible Pause/Play button, persisted preference, focus and hover pause, hidden-tab suspension and a static accessible title. Default to manual. Animate one foreground object at a time. Do not auto-advance a gallery. Use one passive pointer listener with frame coalescing and cleanup. Render all useful content if observers fail. Skip motion on stale or interrupted navigation. Never key an entire active checkout by query.

**3D experiment only.** Test a rotatable camera or headphones on an opt-in preview. A controller model or 360° turntable needs an accurate matching product and permission. Use a poster until activation, lazy-load the viewer, cap DPR at 1.5, render on demand, release textures on close and provide keyboard Rotate and Reset. Fall back to stills for low memory, reduced motion, data saving or lost context. Reject a viewer exceeding 1 MB compressed scene or impairing gallery interaction.


## Component contracts

Create C/ui/Action.jsx, Field.jsx, Panel.jsx and AsyncState.jsx. Use the same interaction policy across all variants. Default geometry below uses height × horizontal padding in px, radius after slash. Unless overridden use 14/20 semibold, icon 20 left with 8 gap, ink on surface and one-pixel field edge. Height is a minimum. Wrap translations. All controls inherit focus, busy, disabled, success, error and motion rules below.

- **Rest → hover → press**. Primary uses action → hover → pressed with on-action text. Secondary, ghost and outline use low emphasis fill → secondary surface → stronger selected border. Destructive uses error surface → error ink fill with contrasting text. Press follows motion score. No touch-only hover dependency.
- **Focus and disabled**. Two-tone ring with 3 px outer boundary, 2 px offset. Disabled uses disabled tokens, suppress events and include the reason in adjacent text. Read-only summaries remain selectable.
- **Async**. Keep width and accessible name, disable repeat mutations, set aria-busy and expose a sibling status. Show a confirmed label and check only on server success. On error restore the prior value, retain drafts and show actionable inline recovery. Use an alert only for blocking errors. For display-only elements busy means placeholder, success means resolved content, error means replacement status and optional retry. Keep decorative content outside the focus order.

| Component | Geometry | Variant, behavior and accessible contract |
|---|---|---|
| Primary / secondary | 48 × 20 / 14 | Action or secondary. One dominant action per region. Native button, explicit type. |
| Outline / ghost | 44 × 16 / 12 | Edge or transparent. Use anchors for navigation. Underline text links on focus. |
| Icon / floating | 44 square / 22, 56 / 28 | Center icon, named action. Place floating control 16 above dock, hide beside keyboard. |
| Search | 60 × 28 / 16 | 16 bold, magnifier left, submit on Enter outside suggestion list. Announce result count. |
| Wishlist | 44 / 22 | White photo overlay, dark outline, saved heart filled. aria-pressed, separate from link. |
| Booking / payment | 52 × 20 / 14 | Include INR amount from valid quote. Explain pending state. Verify before retry. |
| Destructive | 48 × 16 / 12 | Verb plus object, named confirmation dialog, initial focus Cancel. |
| Loading / social | 48 × 16 / 12 | Preserve text and provider branding. Render Google’s own control when available. |
| Segments / tabs | 44 × 16 / 12 | Secondary selected. Use pressed buttons for filters and arrow-key tabs for panels. |
| Toggle | 44 × 44 target, 40 × 24 track / 12 | Switch role, checked state, external label and rollback on failure. |
| Input / dropdown | 48 × 14 / 10 | Body 16, persistent label, suffix chevron. Combobox active option, Escape and typed fallback. |
| Date picker | 48 × 12 / 10, panel 336 | Calendar left, min dates and field-level guidance. Native typing and clear action. |
| Range / slider | 44 high, 20 thumb | Expose value text, arrow keys and numeric alternatives. Keep min ≤ max. |
| Dialog / sheet | 480 max, padding 24 / 20 | Title, description, close 44. Modal focus scope. Sheet ≤90dvh, internal scroll and sticky controls. |
| Toast / tooltip | 360 / 240 max, padding 12 / 10 | Body 14, status icon. Polite toast, persistent errors. Tooltip opens on focus and hover, dismiss via Escape. |
| Breadcrumb / pagination | 44 × 12 / 10 | Named nav, current page, real URLs, disabled ends. Collapse middle crumbs on phones. |
| Skeleton / progress | Match final ratio, bar 6 / 3 | Skeleton aria-hidden, one loading label. Progress with measured value or indeterminate status. |

```jsx
export function Action({ busy, children, disabled, type = 'button', ...props }) {
  return (
    <button {...props} type={type} disabled={busy || disabled}
      aria-busy={Boolean(busy)}
      className="inline-flex min-h-12 items-center justify-center gap-2 rounded-control bg-action px-5 font-semibold text-onAction">
      {busy && <span aria-hidden="true">…</span>}
      {children}
    </button>
  )
}

export function Field({ id, label, error, ...props }) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input {...props} id={id} aria-invalid={Boolean(error)}
        aria-describedby={error ? id + '-error' : undefined} />
      {error && <p id={id + '-error'}>{error}</p>}
    </div>
  )
}
```

In production attach variants with CVA, expose busy messages beside the action, forward refs and separate links from buttons. Test the current F/lib/utils.js merge helper before combining caller classes. Wrap C/ui/popover.jsx and command.jsx for suggestions. Reuse C/common/CustomDropdown.jsx when it already exposes keyboard navigation.

## Route playbook

Each card below is also a migration row. Paths are relative to P for existing pages and C for proposed modules. ASCII boxes show parent-to-child order, with adjacent boxes sharing a row and → indicating the next region. On tablet and phone apply the explicit overrides. All use canvas, ink, H1/H2/body tokens, primary actions and the motion score. Use natural keyboard order, one H1, route focus on PUSH, persistent input labels, a polite loading region and errors referenced by ID. Each acceptance test includes both themes, back navigation, reduced motion and slow-network recovery. Priorities P0 = transaction or access, P1 = core usability, P2 = enhancement.


### HomePage · `/`

**Current** — Date and city fields live inside Hero. Category art shares one sprite. **P1** · [HomePage.jsx](frontend/src/pages/HomePage.jsx) → proposed `C/site/DiscoverySearch.jsx`.

```text
[Hero → Search] → [Categories] → [Featured] → [Guide FAQ]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Overlay search on landscape, six tiles | 3 × 2 tiles, shrink copy | Portrait crop, stacked search, dock |

Use mint serif accent and hero-01. Extract Hero form, connect location suggestions, apply dates to results. Keep focus while featured content loads.

**Loading / empty / error** — Four skeletons / browse all when no featured items / retry just featured fetch.

**Pass** — Submit city and dates by keyboard and verify query after Back.

### ListingsPage · `/listings`

**Current** — URL includes price limits but FilterPanel lacks numeric price fields. Search and draft sheet have separate update paths. **P0** · [ListingsPage.jsx](frontend/src/pages/ListingsPage.jsx) → proposed `C/listings/FilterSummary.jsx`.

```text
[Count Sort Save] → [Filters][Chips → Results → Pages]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 248 px rail plus three columns | Two columns and sheet | One column and sticky Apply |

Use 4:3 photos. Add labeled min and max INR inputs. Serialize search, city, category, condition, minPrice, maxPrice, startDate, endDate, sort and page through one function. Abort stale fetches.

**Loading / empty / error** — Card skeletons / remove a single constraint / keep filters and retry.

**Pass** — Cancel discards edits. Apply resets page. Back restores focus and grid position.

### ListingDetailPage · `/listings/:id`

**Current** — Mobile quote links to an anchor. A failed parallel request redirects to results. **P0** · [ListingDetailPage.jsx](frontend/src/pages/ListingDetailPage.jsx) → proposed `C/listing/BookingPanel.jsx`.

```text
[Gallery][Receipt] → [Specs Owner Calendar Reviews]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Two-thirds gallery and sticky summary | Inline summary below title | Rate bar opens accessible sheet |

Keep real owner images and ink totals. Separate reviews, item and dates fetches. Reuse ImageLightbox, AvailabilityCalendar and PriceSummary. Restore focus to thumb on close.

**Loading / empty / error** — Reserve gallery box / missing item links back / dates unavailable disables checkout with retry.

**Pass** — Change dates during quote, reject stale response and retain selection through login.

### TrustPage · `/trust/:id`

**Current** — Compact preview and summary request reputation separately. Preview omits failed state. **P1** · [TrustPage.jsx](frontend/src/pages/TrustPage.jsx) → proposed `C/account/TrustBreakdown.jsx`.

```text
[Identity] → [Owner][Renter] → [Evidence]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Role columns | Equal halves | Stack role headings |

Use initials and explicit verification text. Share read by user ID and cancel stale requests. Preserve missing versus retry states. Explain count and rating in text.

**Loading / empty / error** — Summary skeleton / no ratings yet / 404 versus service retry.

**Pass** — A profile change never shows a previous person's history.

### LoginPage · `/login`

**Current** — Password and Google redirects share destination logic but verification transitions can lose context. **P0** · [LoginPage.jsx](frontend/src/pages/LoginPage.jsx) → proposed `C/account/AuthShell.jsx`.

```text
[Camp photo][Brand → Form → Google]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 44% photo, 448 form | Centered form | No photo download, keyboard-safe submit |

Use auth-01, ink labels and explicit email/current-password autocomplete. Bind labels. Validate internal return destination and pass through OTP. Keep provider error separate.

**Loading / empty / error** — Auth resolving / empty credentials show hint / preserve email on retry.

**Pass** — Protected booking link returns after verification with dates intact.

### RegisterPage · `/register`

**Current** — Long form shares duplicated brand shell with login. Referral and password controls compete for space. **P0** · [RegisterPage.jsx](frontend/src/pages/RegisterPage.jsx) → proposed `C/account/RegistrationFields.jsx`.

```text
[Camp][Identity → Credentials → Referral → Submit]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Single form beside photo | Group inputs into sections | Stack with visible progress on submit |

Reuse AuthShell. Keep referral capture, phone, consent where present and Google flow. Label optional code and announce validation summary.

**Loading / empty / error** — Pending submit / optional code absent / retain safe fields on validation failure.

**Pass** — Paste referral link, complete keyboard registration and reach verification once.

### ForgotPasswordPage · `/forgot-password`

**Current** — Single email flow uses separate layout and translated account recovery copy. **P0** · [ForgotPasswordPage.jsx](frontend/src/pages/ForgotPasswordPage.jsx) → proposed `C/account/RecoveryStatus.jsx`.

```text
[Brand → Email → Send → Back]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Centered 448 card | Same with 24 gutters | Full width with 16 gutters |

Use quiet key icon. Provide linked label, neutral confirmation, resend state and Back to login. Keep existing endpoint response privacy.

**Loading / empty / error** — Sending / blank email hint / retry network failure.

**Pass** — Submission is single-flight and confirmation is announced.

### ResetPasswordPage · `/reset-password/:token`

**Current** — Token-bearing route and masked inputs need recovery without displaying the token. **P0** · [ResetPasswordPage.jsx](frontend/src/pages/ResetPasswordPage.jsx) → proposed `C/account/PasswordFields.jsx`.

```text
[Rules → New → Confirm → Save]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 448 form | Centered | Stack fields and visibility buttons |

Use no imagery. Announce matching rules, new-password autocomplete and named show controls. Keep token out of analytics and rendered copy.

**Loading / empty / error** — Saving / absent token directs to recovery / expired link requests another.

**Pass** — Expired URL and mismatched passwords have different recovery actions.

### VerifyEmailPage · `/verify-email`

**Current** — Successful verification navigates home directly. **P0** · [VerifyEmailPage.jsx](frontend/src/pages/VerifyEmailPage.jsx) → proposed `C/account/CodeInput.jsx`.

```text
[Masked address → Code → Verify → Resend]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Compact centered card | Same | Numeric keyboard with single paste target |

Use tabular code, one-time-code autocomplete and resend cooldown. Carry validated return state from login. Announce availability once.

**Loading / empty / error** — Verifying / missing destination routes to login / invalid code retains retry.

**Pass** — Paste code, resend after cooldown and return to selected listing.

### CreateListingPage · `/listings/new`

**Current** — Step labels hide on phones. Smart suggestions and upload state share the long page. **P0** · [CreateListingPage.jsx](frontend/src/pages/CreateListingPage.jsx) → proposed `C/listing/EditorShell.jsx`.

```text
[Steps → Fields][Live preview] → [Back Next]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 640 form plus preview | Collapsible preview | Step name with count, sticky actions |

Use uploaded photos. Keep schemas/listingForm.js, SmartProductSuggestion and category picker. Show proposed changes before accepting suggestions. Focus first invalid field.

**Loading / empty / error** — Per-photo progress / manual start / retry failed uploads and retain draft.

**Pass** — Disable AI and complete a valid manual listing. Pending approval is visible.

### EditListingPage · `/listings/:id/edit`

**Current** — Existing image URLs and new files use a separate editing layout. **P0** · [EditListingPage.jsx](frontend/src/pages/EditListingPage.jsx) → proposed `C/listing/PhotoEditor.jsx`.

```text
[Summary → Editor → Photos → Save]
```

| Desktop | Tablet | Phone |
|---|---|---|
| EditorShell with change preview | One-column sections | Photo strip with move controls |

Use original thumbnails, distinguish retained and removed images, reuse schemas where compatible. Show unsaved changes before exit. Handle missing permission.

**Loading / empty / error** — Hydrate skeleton / no photos add action / preserve edits on failure.

**Pass** — Edit one price and verify unchanged photos and legacy fields survive.

### BookingsPage · `/bookings`

**Current** — Renting and Hosting use local status and page state. BookingCard contains multiple secondary workflows. **P0** · [BookingsPage.jsx](frontend/src/pages/BookingsPage.jsx) → proposed `C/bookings/BookingTimeline.jsx`.

```text
[Role Status] → [Item Dates Status Action → Timeline]
```

| Desktop | Tablet | Phone |
|---|---|---|
| List and expandable details | Full-width rows | Stacked summary, action first |

Use item thumb and status labels. Persist role and filters in history. Split timeline from BookingCard while retaining eligibility, review, dispute, extension and handover callbacks.

**Loading / empty / error** — Row skeleton / role-specific browse or list CTA / retry current tab.

**Pass** — Switch roles during fetch. Only correct actions and totals appear.

### MyListingsPage · `/my-listings`

**Current** — Native delete confirmation and estimated rental volume can obscure actual recognized earnings. **P1** · [MyListingsPage.jsx](frontend/src/pages/MyListingsPage.jsx) → proposed `C/owner/InventoryRow.jsx`.

```text
[Inventory metrics] → [Photo Name State Actions]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Compact table rows | Two-line rows | Vertical card and overflow menu |

Use real photos. Keep moderation separate from availability. Rename estimated volume descriptively. Link to analytics. Confirm by title in a focus-trapped dialog.

**Loading / empty / error** — Rows loading / create first item / inline load retry separate from empty.

**Pass** — Cancel deletion and restore trigger focus. Narrow rows wrap long prices.

### WishlistPage · `/wishlist`

**Current** — IDs fetch in sequential batches of 50 and sort by listing creation date. **P1** · [WishlistPage.jsx](frontend/src/pages/WishlistPage.jsx) → proposed `C/listings/SavedGrid.jsx`.

```text
[Count Sort] → [SavedGrid]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Four columns | Two columns | One wide card |

Label order correctly. Keep cancellation, add progressive batch display, preserve focus on removal and mark unavailable inventory explicitly.

**Loading / empty / error** — Card skeleton / browse rentals / preserve completed batches on retry.

**Pass** — Test 51 IDs, a missing item and rejected remove. No duplicate cards.

### AssistantPage · `/assistant`

**Current** — Examples, timeline and latest response occupy one view. **P1** · [AssistantPage.jsx](frontend/src/pages/AssistantPage.jsx) → proposed `C/assistant/AnswerPanel.jsx`.

```text
[Questions][Exchange → Sources → Prompt]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Suggested tasks beside answer | Horizontal suggestions | Single exchange with pinned composer |

Use text-first presentation. Keep listing context and fallback answers, expose returned sources and links. Announce response once. Prevent duplicate send.

**Loading / empty / error** — Thinking status / example prompts / preserve question on retry.

**Pass** — Provider failure shows a useful fallback or recoverable error without invented inventory.

### ProfilePage · `/profile`

**Current** — Personal information, reviews, referral and password forms share a long page. **P1** · [ProfilePage.jsx](frontend/src/pages/ProfilePage.jsx) → proposed `C/account/SettingsNav.jsx`.

```text
[Avatar Nav][Section → Save]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Anchor rail and 640 content | Section select | Disclosure groups |

Use uploaded avatar or initials. Separate profile, reviews, security, referrals and preferences. Keep individual dirty and save states. Preserve clipboard and sharing behavior.

**Loading / empty / error** — Profile skeleton / partial profile prompts / local error by form.

**Pass** — Avatar failure leaves text intact. Save one group without resetting another.

### ChatPage · `/messages`

**Current** — Conversation list, older-page fetches, socket events and composer share one component. **P0** · [ChatPage.jsx](frontend/src/pages/ChatPage.jsx) → proposed `C/chat/ThreadPane.jsx`.

```text
[Threads][Item → Messages → Composer]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 320–384 rail plus thread | Narrow rail | One pane, Back restores row |

Keep listing thumbnail and unread text. Key drafts by thread, dedupe IDs, maintain scroll anchor on prepend. Show jump-to-latest when reading history.

**Loading / empty / error** — History skeleton / start from listing / reconnect and retry failed send.

**Pass** — Simulate reconnect and older-page race. A message appears once and focus stays in composer.

### DisputesPage · `/disputes`

**Current** — Case list, selection, replies and refund information share the same surface. **P0** · [DisputesPage.jsx](frontend/src/pages/DisputesPage.jsx) → proposed `C/bookings/CaseHistory.jsx`.

```text
[Cases][Status → Evidence → Responses]
```

| Desktop | Tablet | Phone |
|---|---|---|
| List plus chronology | Collapsible list | Case screen with return link |

Use warning and text status. Keep private evidence authorized. Present refund components and historical unknowns distinctly. Retain reply draft per case.

**Loading / empty / error** — Case skeleton / no cases link to bookings / per-response retry.

**Pass** — Only eligible actors see resolution. Switching cases cannot leak a draft.

### SavedSearchesPage · `/saved-searches`

**Current** — Removal uses window.confirm. Alert state and saved filter details share a row. **P1** · [SavedSearchesPage.jsx](frontend/src/pages/SavedSearchesPage.jsx) → proposed `C/listings/SearchRule.jsx`.

```text
[Query summary → Alerts Open Remove]
```

| Desktop | Tablet | Phone |
|---|---|---|
| One line per rule | Two-line summary | Stacked actions |

Use text chips and a named switch. Rebuild URL from stored keys including legacy filters. Confirm removal with query text and roll back failed toggles.

**Loading / empty / error** — Short skeleton / save from results / retry failed list separately.

**Pass** — Open saved filters and compare query. Failed toggle returns to previous state.

### AdminDashboard · `/admin`

**Current** — Overview, users, listing approvals, finance and reconciliation rely on wide tables. **P0** · [AdminDashboard.jsx](frontend/src/pages/AdminDashboard.jsx) → proposed `C/admin/OperationsTable.jsx`.

```text
[Admin rail][Metrics → Queue → Record]
```

| Desktop | Tablet | Phone |
|---|---|---|
| 216 rail and table | Tabs and fewer columns | Named rows and detail drawer |

Use dense ink labels, status icons and tabular INR. Preserve AdminRoute, page controls and self-action restrictions. Require explicit target confirmation. Surface server denial.

**Loading / empty / error** — Metrics skeleton / clear queue / retry failed section.

**Pass** — Direct non-admin navigation blocked. Confirm named record and refresh after action.

### AnalyticsPage · `/analytics`

**Current** — Monthly UTC data, all-time totals and statement export use distinct periods. **P1** · [AnalyticsPage.jsx](frontend/src/pages/AnalyticsPage.jsx) → proposed `C/owner/StatementChart.jsx`.

```text
[Period Export] → [Recognized net → Chart → Breakdown]
```

| Desktop | Tablet | Phone |
|---|---|---|
| Metric strip and comparison grid | Two columns | Stack and show table toggle |

Use teal net series and patterned adjustments. Label UTC month, preserve statement export and expose numeric rows with captions and accessible names.

**Loading / empty / error** — Chart frame / no completed rentals / independent export retry.

**Pass** — Compare a month with exported statement and verify deposit-only refunds separately.

## Transaction and workspace details

### Card, preview and gallery

Keep C/listings/ListingCard.jsx as the single grid renderer. Structure as article with a genuine title link, adjacent favorite toggle and separate gallery controls. Avoid nested interactive markup. Keep 4:3 thumbnails, object-fit cover for overview and contain in full detail. Show city, rate, unit, deposit and available evidence of rating including count. Label blocked or unavailable states. Only show distance with a legitimate origin and distance value. Render verification from an explicit field. Do not derive it from an avatar.

For multiple photos, reveal controls on focus or hover and keep them visible on touch. Use scroll-snap, 44 px controls, numbered position, left/right arrows and a final non-looping slide. Pause gestures during zoom. Open a Radix preview with the chosen photo, city, rate, full-detail link and close target. Mount enlarged assets on demand. Use C/common/ImageLightbox.jsx for full-screen navigation and add keyboard zoom/reset, pinch support and escape restoration. Carry dates through every link. Fetch related items by known category and city, exclude current ID, omit the row on empty or failed requests.

### Checkout, extensions and handover

```mermaid
sequenceDiagram
    participant U as Renter
    participant UI as Booking panel
    participant API as Express
    participant R as Razorpay
    U->>UI: Choose local dates and coupon
    UI->>API: Authenticated quote
    API-->>UI: Server pricing or conflict
    U->>UI: Accept displayed total
    UI->>API: Create booking with existing request identity
    API-->>UI: Booking ID or availability failure
    UI->>API: Create associated order
    UI->>R: Launch existing checkout
    R-->>UI: Provider callback or dismissal
    UI->>API: Verify callback or reconcile status
    alt Confirmed by server
      UI-->>U: Confirmed receipt and booking link
    else Pending or interrupted
      UI-->>U: Existing booking and check status
    end
```

- Bind each quote to user, item, dates, coupon and request generation. Invalidate on edits, cancel obsolete reads, reject stale responses. Use C/bookings/PriceSummary.jsx and F/lib/marketplaceFormat.js unchanged for financial semantics. A changed quote needs fresh consent. Conflicts keep dates editable and offer availability alerts when supported.
- Show subtotal, service fee, refundable deposit, coupon, referral credit and payable amount. Preserve historical platform fees and unavailable historical owner splits. On extension use additional payable and additional deposit. Retain commission and booked net in the owner view only. Keep money in the API’s units through the existing formatter.
- During payment prevent duplicate submits. Bind retries to the existing booking and order, keep F/lib/razorpay.js in charge of the provider UI. Reconcile status after interruption before offering retry. Close the booking sheet before transferring focus to provider checkout. Never animate an unverified success.
- C/bookings/BookingCard.jsx owns role and status actions. Display the actual status timeline, approval, cancellation, extension, item and participant reviews, owner replies, dispute actions and any existing payment recovery only when allowed. Preserve rating, like and reply errors beside their controls. Keep history inside Bookings.
- In C/bookings/BookingHandover.jsx retain authenticated photo loading, progress, analysis states, polling cancellation, acknowledgement and retry. Show separate pickup and return panels. When exposing the existing handover API through a proposed code panel, derive presenter, verifier and expiry from backend rules. Keep quiet zones clear. Provide manual entry only if supported. If camera permission fails explain recovery. Verification failure leaves the stage unchanged. No sensitive images or codes in public caches.

### Workspaces and communications

Create a reusable WorkspaceNav with an active indicator and separate owner/admin link sets. Preserve Overview, Users and Listings. Within eligible admin screens group platform revenue, adjustments, pending refunds and moderation separately. Existing endpoints alone do not establish a working UI. Treat additional flagged conversation, pending import and coupon queues as future, permission-dependent integrations. Never expose them in owner navigation.

Each chart begins with a period, unit and numeric total, then an optional bar chart and equivalent table. Keyboard selection exposes month and amount. Do not merge UTC statement months into local calendar buckets. Explain owner commission, recognized earnings, pending bookings and deposits separately. On phones prioritize title, status, amount and detail disclosure. Keep column headers on horizontally scrollable comparisons.

Notifications list unread first only if user-selected. Preserve server ordering otherwise. Mark read with the current methods and restore on error. Keep browser push, in-app read state and chat receipts distinct. Present opt-in, denied, unsupported and subscribed states. Use socket IDs for deduplication. Do not announce every historic message on hydration.

## Asset production

All paths below are relative to **frontend/public/media/**. Generate in a later implementation phase. Each prompt is the art direction for one image. Apply this common finish to each: natural material texture, precise anatomy, believable shadows, no signage, lettering, watermark, logo or simulated interface. Verify rights, provenance and category accuracy before export. The alt column gives the fallback for informative placement. Set alt="" beside an equivalent link label or for decorative account imagery.

Use existing mountain.jpg, camp.jpg and categories.jpg as immediate references and fallbacks. Re-export approved source assets into individual crops. Supply AVIF first, WebP fallback, width/height and sizes. A phone picture source must prevent a simultaneous wide download. Preload only the selected LCP image. Decode swaps offscreen. For C/listings/ListingCard.jsx and detail use F/lib/cloudinary.js with genuine owner data. Make thumbnails 640 × 480 ≤90 KB and gallery 1600 × 1200 ≤260 KB when transformation is available. Preserve originals. Never use generated work as proof of condition.

| Destination | Pixels · ratio | Max KB | Placement | Alt | Generation prompt |
|---|---|---:|---|---|---|
| hero/ridge.avif | 2000×800 · 5:2 | 260 | Hero desktop | Photographer overlooking a Himalayan valley | Frame an adult Indian photographer in a burnt-orange shell at x75%, camera at eye level, morning haze between mountain layers. Keep the left half dark forest for white type. |
| hero/ridge-phone.avif | 900×1100 · 9:11 | 135 | Hero mobile | Photographer on a mountain trail | Use the approved ridge reference. Crop vertically with camera and profile high right, deep green lower-left shadow and a clear strip below for the overlapping form. |
| hero/camp.avif | 2000×800 · 5:2 | 245 | Alternate story | Camp beside a lake | At dawn on a forest lake in Uttarakhand, frame two adult friends clipping a flysheet to a tent at far right. Let soft pine silhouettes fill the left, low mist behind. |
| hero/music.avif | 2000×800 · 5:2 | 245 | Alternate story | Guitarist preparing for rehearsal | On a Bengaluru terrace at blue hour, an adult musician tunes a honey acoustic guitar at right under one amber bulb. Leave shaded plaster wall at left, city lights soft. |
| account/lake.avif | 1200×1500 · 4:5 | 185 | Authentication | Orange tent near a pine lake | Match camp.jpg, camera knee high, warm tent at lower right, teal rucksack, pale mist and layered hills. Keep edges calm for tall desktop crops. |
| category/camera.avif | 800×800 · 1:1 | 65 | Photography | Mirrorless camera | Three-quarter silver and black camera, textured grip, short prime lens with green glass reflection, seamless apricot studio, 16% edge room. |
| category/audio.avif | 800×800 · 1:1 | 65 | Electronics | Over-ear headphones | Brushed silver over-ear headphones upright, one cup slightly angled, powder-blue seamless paper, softbox at upper left, gentle contact shadow. |
| category/gaming.avif | 800×800 · 1:1 | 65 | Gaming | Game controller | Original unbranded graphite game controller, two thumbsticks, pale lime buttons, lavender cyclorama. Shoot diagonally from above with soft rim light. |
| category/scooter.avif | 800×800 · 1:1 | 75 | Two-wheelers | Red scooter | Full-size cherry red scooter on its stand, entire wheels and mirrors visible, dusty pink studio floor, slight front angle, real rubber texture. |
| category/car.avif | 800×800 · 1:1 | 75 | Cars | Compact city car | Unbranded compact ivory hatchback in front three-quarter view, pastel blue floor, diffuse window reflections, space around both bumpers. |
| category/furniture.avif | 800×800 · 1:1 | 70 | Furniture | Green lounge chair | Sage linen lounge chair with oak feet on warm sand paper, visible weave, front-left angle, broad grounded shadow and uncluttered frame. |
| category/tent.avif | 800×800 · 1:1 | 70 | Outdoor gear | Dome tent | Orange dome tent, taut seams and dark poles on pale sage studio paper. Keep all corners visible and zipper facing camera. |
| category/music.avif | 800×800 · 1:1 | 65 | Instruments | Acoustic guitar | Maple acoustic guitar laid diagonally from lower left to upper right on lavender paper, include all tuning pegs and clean wood grain. |
| category/fashion.avif | 800×800 · 1:1 | 70 | Fashion | Embroidered jacket | Indigo embroidered occasion jacket styled flat on pale peach, clean collar, subtle woven motifs and relaxed cuffs, even overhead light. |
| category/fitness.avif | 800×800 · 1:1 | 65 | Fitness | Pair of dumbbells | Two matte teal hex dumbbells offset on pale yellow backdrop, angled knurled grips, diffuse daylight from camera left. |
| category/books.avif | 800×800 · 1:1 | 60 | Books | Stack of books | Three unmarked clothbound books in muted pine, ivory and ochre, imperfectly stacked on a sky blue surface, crisp tactile page edges. |
| category/drill.avif | 800×800 · 1:1 | 65 | Tools | Cordless drill | Yellow cordless drill standing on its battery, short steel bit, clean dark grip, butter-yellow backdrop and realistic base shadow. |
| owner/workbench.avif | 1200×800 · 3:2 | 145 | Owner invitation | Owner photographing tools | An adult Indian maker in a sunlit Pune workshop uses a phone to photograph a drill on a cleared workbench. Natural candid posture, warm wood and pine apron. |
| owner/first-item.avif | 800×600 · 4:3 | 75 | Empty inventory | Camera ready to list | Quiet overhead editorial still life of a lens cloth, camera and open carry case on cream, soft window shadows and generous margins. |
| guide/exchange.avif | 1200×800 · 3:2 | 150 | Handover guide | Two adults exchanging a camera case | Two adults meet in a busy daylight café courtyard in Lucknow and exchange a closed camera case. Emphasize handles and hands, believable grip, private screens turned away. |
| cutouts/lens.webp | 800×800 · 1:1 | 90 | Optional product depth | Camera lens | Transparent background, isolated black camera lens, three-quarter view, crisp alpha around ridged barrel, restrained mint reflection, no cast shadow. |
| empty/saved.webp | 640×480 · 4:3 | 40 | Wishlist empty | Empty tote | Flat editorial illustration of an open natural canvas tote and tiny heart-shaped tag, pine linework, cream fill, transparent surround, separate tag silhouette for one entrance. |
| empty/chat.webp | 640×480 · 4:3 | 40 | Messages empty | Two speech bubbles | Paper-cut illustration of two offset mint and peach speech shapes on transparent background, two solid layers, no lettering, subtle contact shadow. |
| booking/confirmed.webp | 640×480 · 4:3 | 40 | Verified receipt | Checkmark inside a calendar | Minimal editorial calendar outline with a single bold green check, pale mint backing and two restrained orange marks. Leave the stroke separate for hand tracing. |

Trace the approved calendar check and brand corners as original inline SVG in C/ui/StatusMark.jsx and C/layout/BrandMark.jsx, 24 × 24 viewBox, 2 px rounded stroke, ≤3 KB each. Mark decorative icons hidden, label the parent action. Reuse Lucide elsewhere. Keep empty art static until intersection, then reveal once. Provide 400 and 800 px square variants for cards and a poster for every animated scene.


## Delivery sequence

Keep F/components organized by domain. Common owns image and status primitives, ui owns controls, layout owns shell and navigation, site owns discovery, listing owns a single item and listings owns collections. Keep financial formatting in F/lib, reusable effects in F/hooks, tokens and motion in F/styles. Use F/i18n for matching English and Hindi keys. Use the media paths above for marketing, empty, owner and confirmation art. Share one reveal hook across components. Keep the existing backend as the contract boundary.

```mermaid
flowchart LR
  Tokens --> Controls
  Controls --> Motion
  Controls --> Forms
  Motion --> Discovery
  Discovery --> Detail
  Forms --> Detail
  Detail --> Receipt
  Receipt --> Workspaces
  Workspaces --> Validation
```

File lists inherit the last explicit directory within each cell. New modules are proposals. A later phase may edit a file introduced earlier. The route playbook supplies the exact existing failure or constraint for every page. Gates are prospective. Leave each unchecked until observed.

| Phase | Existing file or input | Current problem | Proposed change | New component or destination | Priority | Dependencies | Risk |
|---|---|---|---|---|---|---|---|
| 1. Audit | F/App.jsx, UI_REDESIGN.md | Earlier brief conflicts with local hero | Record route, viewport and task outcomes before edits. Map guards, mutations and callbacks. | Baseline captured in this plan | P0 | Existing roles | High |
| 2. Tokens and type | F/index.css, frontend/tailwind.config.js, F/App.jsx | Legacy colors and utilities | Unify toast and page colors. Map old utilities to semantic tokens and introduce theme preference. | F/styles/tokens.css | P0 | 1 | Medium |
| 3. Shared controls | C/ui/command.jsx, C/ui/popover.jsx, C/common/CustomDropdown.jsx, C/common/Skeleton.jsx | Duplicated states | Build state variants and port one search and one account form before wider use. | C/ui/Action.jsx, Field.jsx, Panel.jsx, AsyncState.jsx | P0 | 2 | Medium |
| 4. Motion foundation | C/common/ScrollToTop.jsx, C/layout/Layout.jsx, F/index.css | Competing scroll resets | Centralize history, reduced motion and reveal timing. Remove duplicate detail scroll reset. | F/styles/motion.css, F/hooks/useReveal.js, F/lib/historyFocus.js | P1 | 3 | Medium |
| 5. Navigation and home | C/layout/Navbar.jsx, Footer.jsx, C/site/Hero.jsx, HowItWorks.jsx, FAQ.jsx, P/HomePage.jsx | Different mobile menus | Replace threshold with observer, share mobile actions and connect the unified form to URL keys. | C/layout/BrandMark.jsx, NotificationsMenu.jsx, C/site/DiscoverySearch.jsx | P1 | 3–4 | Medium |
| 6. Art direction | C/site/Categories.jsx, Hero.jsx, F/lib/cloudinary.js | One wide source and sprite | Generate crops, compress, declare sizes, reserve ratios and choose the LCP source. | C/common/Picture.jsx, frontend/public/media/ assets above | P1 | 5 | Medium |
| 7. Search and inventory | P/ListingsPage.jsx, WishlistPage.jsx, SavedSearchesPage.jsx, C/listings/ListingCard.jsx, C/site/FeaturedListings.jsx, C/LocationAutocomplete.jsx | URL and draft divergence | Consolidate URL serialization, add price inputs, preserve filters, split card controls and wire preview. | C/listings/FilterSummary.jsx, SearchRule.jsx, SavedGrid.jsx, QuickPreview.jsx, F/lib/searchParams.js | P0 | 3–6 | High |
| 8. Detail and checkout | P/ListingDetailPage.jsx, C/common/ImageLightbox.jsx, C/listing/AvailabilityCalendar.jsx, C/bookings/PriceSummary.jsx | Optional data blocks detail | Share date validation and isolate optional reads. Reuse quote, coupon and Razorpay handlers. | C/listing/BookingPanel.jsx, Gallery.jsx, F/hooks/useRentalDates.js | P0 | 7 | High |
| 9. Access and profile | P/LoginPage.jsx, RegisterPage.jsx, ForgotPasswordPage.jsx, ResetPasswordPage.jsx, VerifyEmailPage.jsx, ProfilePage.jsx, TrustPage.jsx, F/context/AuthContext.jsx | Duplicated account shells | Share fields, preserve safe return path and separate private profile and public history. | C/account/AuthShell.jsx, RegistrationFields.jsx, RecoveryStatus.jsx, PasswordFields.jsx, CodeInput.jsx, SettingsNav.jsx, TrustBreakdown.jsx | P0 | 3,8 | High |
| 10. Renter and owner | P/BookingsPage.jsx, MyListingsPage.jsx, CreateListingPage.jsx, EditListingPage.jsx, AnalyticsPage.jsx, DisputesPage.jsx, C/bookings/BookingCard.jsx, BookingHandover.jsx, C/listing/SmartProductSuggestion.jsx | Coupled cards and financial states | Migrate forms and role panels independently. Preserve review, condition, availability, statement and extension actions. | C/listing/EditorShell.jsx, PhotoEditor.jsx, C/bookings/BookingTimeline.jsx, CaseHistory.jsx, C/owner/InventoryRow.jsx, StatementChart.jsx, C/layout/WorkspaceNav.jsx | P0 | 8–9 | High |
| 11. Conversation and AI | P/ChatPage.jsx, AssistantPage.jsx, F/context/AuthContext.jsx, C/layout/Navbar.jsx | History and socket races | Isolate drafts, history anchors and live subscriptions. Keep answer source context. | C/chat/ThreadPane.jsx, C/assistant/AnswerPanel.jsx | P1 | 9 | High |
| 12. Administration | P/AdminDashboard.jsx, F/App.jsx | Dense privileged actions | Reuse workspace rail, split finance and queues, preserve authorization and action gates. | C/admin/OperationsTable.jsx, RecordDialog.jsx | P0 | 9–10 | High |
| 13. Mobile pass | C/layout/Layout.jsx, Navbar.jsx, P/ChatPage.jsx, C/listing/BookingPanel.jsx | Fixed bar collisions | Resolve sticky collisions, dynamic viewport and safe areas. Collapse long actions into named menus. | F/styles/responsive.css | P1 | 5–12 | Medium |
| 14. Performance and inclusion | F/main.jsx, App.jsx, index.css, F/context/LanguageContext.jsx, F/i18n/en.json, hi.json, frontend/index.html | Mixed language and feedback | Split optional chunks, localize messages, manage headings, focus and status. Measure before and after. | F/hooks/useRouteFocus.js, C/common/LiveRegion.jsx | P0 | 13 | High |
| 15. End-to-end and polish | All changed UI files above, backend/test/marketplace.test.js as regression reference | Cross-flow regressions | Run critical journeys, compare screenshots and repair regressions. Keep a reversible commit per phase. | Proposed frontend/e2e/marketplace.spec.js | P0 | 14 | High |

### Phase exit checklist

- [ ] **1. Audit** — Compare the 21 paths with App and confirm wildcard behavior.
- [ ] **2. Tokens and type** — Check light, dark, Hindi and 200% zoom. All meaningful pairs pass contrast.
- [ ] **3. Shared controls** — Keyboard and screen reader exercise every control state. Repeated submits produce one mutation.
- [ ] **4. Motion foundation** — POP restores item, hash lands below header and motion-off exposes all content.
- [ ] **5. Navigation and home** — Keyboard reaches each menu, notification and CTA. Direct and cross-route FAQ anchors work.
- [ ] **6. Art direction** — Network trace shows one correct hero variant. Broken photos fall back without a loop.
- [ ] **7. Search and inventory** — Exercise every filter, clear one, save, reload, switch pages, undo a failed favorite and return from detail.
- [ ] **8. Detail and checkout** — Check conflict, stale quote, dismissal and delayed verification with test credentials. One booking per intent.
- [ ] **9. Access and profile** — Verify email, Google when configured, expired link, logged-out redirect and account switch.
- [ ] **10. Renter and owner** — Use both parties, a legacy receipt and failed media upload. Reconcile exports with server data.
- [ ] **11. Conversation and AI** — Reconnect, switch threads, deny push, simulate assistant provider outage. No duplicate messages.
- [ ] **12. Administration** — Unauthorized entry fails. Check user activation, listing approval and reconciliation with test records.
- [ ] **13. Mobile pass** — Run width matrix and physical keyboard tests. Last control remains reachable.
- [ ] **14. Performance and inclusion** — Meet release budgets, keyboard and bilingual checks below. Record deviations.
- [ ] **15. End-to-end and polish** — All release checks signed off with browser, build and fixture details.

## Release evidence

### Baseline measured during planning

The development server was offline. Headless Edge loaded the existing frontend/dist bundle via in-memory responses, blocking external fonts and API requests. The homepage rendered its 1983 px-wide source image. At a viewport height of 840 CSS px the following widths had document scroll width equal to viewport width. This checks the static shell only. The lower edge of Search is approximate during entry motion. No Lighthouse scores, authenticated outcomes or production performance are inferred.

| Width | Search bottom (px) | Follow-up inspection |
|---|---:|---|
| 320 | 535 | Date labels, Hindi, keyboard and dock |
| 360 | 535 | Last chip and three-column art |
| 390 | 535 | Modal focus and camera crop |
| 430 | 535 | Thumb reach and long place names |
| 768 | 572 | Three-column categories and menu |
| 1024 | 572 | Signed-in header and filter rail |
| 1280 | 591 | Search reveal and gallery rail |
| 1440 | 637 | Full hero crop and table density |
| 1920 | 637 | Capped container and photo sharpness |

### Measurement protocol

Measure production output on home, results, detail and one authenticated dashboard with a controlled test dataset. Record browser version, device, network, cache, commit and provider configuration. Run three cold mobile Lighthouse passes and report the median plus worst trace. Repeat warm navigation and profile scrolling, filtering and gallery gestures on a midrange Android phone. Use real-user p75 over a representative period by mobile and desktop for field metrics. Lab interaction traces are provisional. [Web Vitals definitions](https://web.dev/articles/vitals)

| Gate | Target | First investigation if missed |
|---|---|---|
| Lighthouse | Performance ≥90, accessibility, best practices and public SEO each ≥95 | Identify blocking CSS, naming, landmarks, image sizing and metadata. Private screens stay private. |
| LCP | <2.5 seconds | Inspect hero discovery, prioritization, font blocking and server latency. |
| CLS | <0.1 | Reserve photo, skeleton, header, consent and error space. |
| INP | <200 ms | Profile filtering, expensive rerenders, provider code and event handlers. |
| Motion | Near 60 FPS on a 60 Hz device | Aim for 16.7 ms frames. Remove layout reads in loops, oversized shadows and extra layers. |
| Transfer | Proposed initial JS ≤180 KB gzip, hero within asset table, zero 3D on initial route | Split analytics, lightbox, AI, payment and admin code. Audit duplicate libraries. |

```sh
npm run lint --prefix frontend
npm run build:frontend
npm test --prefix backend
npm run preview --prefix frontend
```

Vite preview validates static assets. For real account and payment tests use the configured development proxy or the existing Express production-like setup against isolated test data. Record skipped database tests explicitly. Never seed a shared database for visual checks.

### Final acceptance checklist

- [ ] Capture home, results, detail, editor, account, booking, chat and both dashboards at all nine widths. Test all named routes, wildcard, browser Back, direct reload, long names, empty media, 200% zoom and 320 CSS px reflow.
- [ ] Tab through menus, date selection, gallery, forms, sheets, errors and confirmations. Verify focus return, Escape, live status, touch equivalents, contrast, reduced motion and screen-reader output with NVDA or VoiceOver.
- [ ] Exercise guest → search → save → sign in → verification → original dates. Test Hindi strings, Google cancellation, expired reset token, logout and a second account.
- [ ] Check owner creation and edits including saved photos, rejected suggestions, blocked dates, pending approval and upload retries. Validate admin-only access with a separate role.
- [ ] Compare server quote with visible receipt for normal, coupon, referral, deposit, extension and historical cases. Simulate competing bookings, callback duplication, cancellation, refund and delayed verification in sandbox.
- [ ] Complete both handover stages with authorized roles. Check expired codes, failed condition analysis, inaccessible evidence, review eligibility, disputes and resolution.
- [ ] Disconnect and restore chat, push and AI. Confirm unread counts, draft isolation and fallback behavior. Verify statement exports, period labels and financial visibility.
- [ ] Confirm every optional feed has provenance, all new images have rights and responsive sizes, no dead links remain and failure states offer useful recovery.
- [ ] Attach lint, build, backend results, skipped checks, visual diffs and measured performance to the implementation review. Roll back any phase that changes transaction semantics before continuing.
