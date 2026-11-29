# Deploying RentoQuick to Render

One Render **Web Service** runs the whole app: the build compiles the Vite
frontend, and Express serves `frontend/dist` alongside `/api` on the same
origin (`server.js` does this when `NODE_ENV=production`). No separate static
site, no CORS split.

| | |
|---|---|
| Build command | `npm install && npm run build` |
| Start command | `npm start` |
| Health check | `/api/health` |
| Node version | 22 |

---

## 0. Rotate the leaked keys first

`backend/.env` in this project contains **live** Cloudinary, Razorpay, Groq,
Gemini, SerpAPI and Google OAuth credentials. They have been sitting in a
shared zip, so treat them as compromised: regenerate each one before going
live, and put the new values only in Render's environment settings.
`.gitignore` now excludes `.env`, so a fresh `git init` will not commit it —
but if you push an existing repo that already tracked it, purge it from
history first.

## 1. MongoDB Atlas

Render has no managed MongoDB.

1. Create a free **M0** cluster at <https://cloud.mongodb.com>.
2. Database Access → add a user with a strong password.
3. Network Access → allow `0.0.0.0/0` (Render's outbound IPs are dynamic on
   free/starter plans).
4. Copy the `mongodb+srv://...` string — that is `MONGO_URI`.

Seed data afterwards, if you want it, with
`MONGO_URI="<atlas-uri>" npm run seed`.

## 2. Push to GitHub

```bash
git init
git add .
git commit -m "Prepare RentoQuick for Render deployment"
git branch -M main
gh repo create rentoquick --private --source=. --push
```

Confirm `.env` is absent from `git status` before committing.

## 3. Create the service on Render

**Blueprint (uses `render.yaml`):** Dashboard → **New → Blueprint** → pick the
repo → Apply. Render reads the service definition and prompts for every
`sync: false` variable.

**Or manually:** New → Web Service → connect the repo, then set Runtime
`Node`, Build `npm install && npm run build`, Start `npm start`, Health check
path `/api/health`.

## 4. Environment variables

Set these in Render (Blueprint prompts for them; otherwise Service →
Environment). Values come from your rotated keys.

Required for the app to boot:

- `NODE_ENV=production` — without it Express will not serve the frontend
- `MONGO_URI` — the Atlas string
- `JWT_SECRET` — generate a long random value

Set after the first deploy, once you know the URL:

- `CLIENT_URL=https://<service>.onrender.com`
- `FRONTEND_URL=https://<service>.onrender.com`
- `GOOGLE_CALLBACK_URL=https://<service>.onrender.com/api/auth/google/callback`

Feature keys — the app degrades gracefully without them (uploads fall back to
local disk, AI features return null, email is skipped):

`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`,
`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `GROQ_API_KEY`, `GEMINI_API_KEY`,
`SERP_API_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

### Email (required for registration OTPs)

**Render free web services block outbound SMTP traffic on ports 25, 465 and
587.** Gmail/nodemailer therefore hangs until the TCP timeout (2–3 minutes) and
the OTP is never delivered. Because the old code waited for that send before
responding, the frontend's 15s axios timeout fired first and showed
"Registration failed" even though the account had already been created.

Set **one** of these HTTPS email providers in Render:

For Gmail delivery over HTTPS, enable the Gmail API in Google Cloud and authorize the sender mailbox with the `https://www.googleapis.com/auth/gmail.send` scope and offline access. Set `GMAIL_SENDER`, `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET` and `GMAIL_REFRESH_TOKEN` in the Render service. Gmail takes precedence when its refresh token is set. Save and deploy, then verify delivery from the sender to another inbox. [Gmail API setup](https://developers.google.com/workspace/gmail/api/guides/sending) ? [Google OAuth offline access](https://developers.google.com/identity/protocols/oauth2/web-server#offline)

Late payment captures on closed bookings appear in the admin reconciliation count. The admin bookings API accepts `?reconciliation=true` to return the affected records. A dispute refund decision records an amount for review. Settlement must be reconciled with the payment provider.

- `RESEND_API_KEY` — from <https://resend.com> (free tier available), plus
  `EMAIL_FROM="RentoQuick <no-reply@yourdomain.com>"`. For testing,
  `onboarding@resend.dev` only delivers to the Resend account owner.
- `BREVO_API_KEY` — from <https://brevo.com>, plus a verified sender in
  `EMAIL_FROM_ADDRESS` (a Gmail address works once verified in Brevo).

SMTP (`EMAIL_USER`/`EMAIL_PASS`) still works locally and on paid Render
instances. The server now also caps the email wait at 8s
(`EMAIL_RESPONSE_BUDGET_MS`), so registration responds even if the provider is
down; the user can retry the OTP from the verification page.

Build-time (Vite inlines them into the bundle, so a change needs a redeploy):

`VITE_GOOGLE_CLIENT_ID`, `VITE_VAPID_PUBLIC_KEY`, `VITE_RAZORPAY_KEY_ID`.

**Leave `VITE_API_URL` unset.** The frontend calls its own origin in
production; setting it points the app at a different host.

## 5. Post-deploy

- **Google OAuth:** in Google Cloud Console add
  `https://<service>.onrender.com` as an authorised JavaScript origin and
  `https://<service>.onrender.com/api/auth/google/callback` as a redirect URI.
- **Razorpay:** add the Render URL to your allowed domains.
- **Redeploy** after setting `CLIENT_URL` — it is baked into the CSP
  `connect-src` for websockets, so socket.io notifications need it.
- Verify: `curl https://<service>.onrender.com/api/health`.

## Checkout and release verification

Review existing inactive listings before any reactivation. Older deletions used only the inactive flag, so those rows require manual classification. Retrying an embedded-only review through the booking or item-review flow restores the original review in the canonical collection.

Checkout and rental extensions use MongoDB transactions. Use MongoDB Atlas or a
replica set for these flows. The local Docker Compose configuration initializes
a single-member development replica set. The regression suite uses a disposable
database when `TEST_MONGO_URI` points at a test replica set.

For automatic payment reconciliation, configure Razorpay to send
`payment.captured` to `https://<service>.onrender.com/api/payments/webhook`.
Set the same webhook secret as `RAZORPAY_WEBHOOK_SECRET` on Render. In staging,
close a checkout tab after completing a test payment and confirm that its
booking updates. Also request a verification code and open a password-reset
link from another device before releasing the account changes.

## Free-tier caveats

- The service **sleeps after 15 minutes idle**; the next request takes ~50s to
  wake it. Socket.io connections drop while asleep.
- **Outbound SMTP is blocked on free instances** (ports 25/465/587). Use
  `RESEND_API_KEY` or `BREVO_API_KEY` for email — see section 4.
- The filesystem is **ephemeral** — anything written to
  `backend/public/uploads` disappears on redeploy. Keep Cloudinary configured
  so uploads go off-box.
- Without `REDIS_URL` the app uses an in-memory cache and the background
  product-verification queue is disabled (verification then only runs inline).
  Add a Render **Key Value** instance and wire `REDIS_URL` to re-enable it —
  see the commented block in `render.yaml`.
- One free web service per account, and free instances have 512 MB RAM.

## Changes made for deployment

- `.gitignore` — keeps `.env`, `node_modules`, `dist` out of git.
- `render.yaml` — the blueprint.
- `package.json` — frontend installs with `--include=dev` so Vite is present
  when Render sets `NODE_ENV=production`; backend installs `--omit=dev`.
- `server.js` — loads `.env` by absolute path (`npm start` runs from the repo
  root, so the old cwd-relative lookup silently found nothing); CSP now allows
  Razorpay checkout, Google sign-in and same-origin websockets instead of
  hardcoded `localhost:5000`.
- `AuthContext.jsx` — socket.io connects to the current origin in production
  rather than falling back to `localhost:5000`.
- `aiSuggestService.js`, `grokVerifyService.js` — the Groq client is built
  lazily; it was constructed at import time and **crashed the server on boot**
  whenever `GROQ_API_KEY` was unset.
- `redisCache.js`, `verificationQueue.js` — skip Redis cleanly when
  `REDIS_URL` is absent instead of retrying `redis://redis:6379` forever.
