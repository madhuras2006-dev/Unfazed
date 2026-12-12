# Unfazed

A SaaS platform for therapists in India to run a private practice from **one branded link**
(for example `unfazed.in/dr-meera-iyer`): booking, intake and consent, payments and packages,
clinical notes, real-time chat, reminders, plans and analytics.

**Status: all 7 modules are built and tested.**

| # | Module | Status |
|---|---|---|
| 1 | Auth, therapist profile, branded link | Done, tested |
| 2 | Scheduling | Done, tested |
| 3 | Client CRM and intake | Done, tested |
| 4 | Payments and packages | Done, tested. **Real Razorpay needs your keys** (practice mode works without) |
| 5 | Clinical notes (private / shared) | Done, tested |
| 6 | Chat and notifications | Done, tested. Email needs SMTP details; WhatsApp is a stub by design |
| 7 | Plans, entitlements, analytics | Done, tested |

Two experiences: the **Therapist Dashboard** (`/dashboard`) and the **Client Portal** (the therapist's
public page `/:slug`, plus a private page for each client at `/:slug/portal/:token`).

---

## 1. Quick start (beginner steps)

You need **Node.js 18 or newer**, and a database. Choose ONE database option:

* **A. MongoDB Atlas (free, recommended):** create a free cluster at mongodb.com/atlas, make a database user,
  allow your IP, copy the connection string, and paste it as `MONGO_URI` in `unfazed-backend/.env`.
* **B. MongoDB on your computer:** install MongoDB Community and use `MONGO_URI=mongodb://127.0.0.1:27017/unfazed`.
* **C. No account at all (demos only):** leave `MONGO_URI` empty. The server starts a temporary in-memory MongoDB
  (the first start downloads a MongoDB binary, so it needs internet). Data is wiped on every restart and demo data is reloaded.
  *This option was not tested in the environment where the project was built.*

```bash
# Terminal 1 - backend
cd unfazed-backend
npm install
cp .env.example .env          # then open .env: set JWT_SECRET (any long random text) and MONGO_URI
npm run seed                  # loads fictional demo data (skip this for option C)
npm run dev                   # API on http://localhost:5000

# Terminal 2 - frontend
cd unfazed-frontend
npm install
cp .env.example .env
npm run dev                   # app on http://localhost:5173
```
Open http://localhost:5173. To check the API: http://localhost:5000/api/health.

### Demo logins (all fictional). Password for all: `Demo@12345`

| Email | Plan | Public page | Good for trying |
|---|---|---|---|
| meera.demo@unfazed.test | Starter (free) | `/dr-meera-iyer` | Plan limits and upgrade prompts, clients, notes, chat |
| arjun.demo@unfazed.test | Professional | `/arjun-nair` | Note templates, longer analytics |
| kabir.demo@unfazed.test | Practice | `/dr-kabir-sen` | Advanced analytics with ten weeks of data |

Pages that need no login:
* Book a session: `/dr-meera-iyer/book`
* Intake form: `/dr-meera-iyer/intake/demo-intake-token-isha`
* Client page with a package, invoices, a shared note and chat: `/dr-meera-iyer/portal/demo-portal-token-tara`
* Another client page (his *private* note is NOT visible there): `/dr-meera-iyer/portal/demo-portal-token-rohan`

---

## 2. What you must supply (credentials)

Nothing is required to run the project. These switch on the real services:

| Service | Variables | Without it |
|---|---|---|
| **Razorpay** (payments) | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (backend) and `VITE_RAZORPAY_KEY_ID` (frontend, the *public* id only) | A built-in **practice gateway** (clearly labelled "Practice mode") runs the same flow with no real money. On a production server it is OFF unless `ALLOW_DEMO_PAYMENTS=true`. |
| **Email** (Nodemailer) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Emails are built and recorded in the **Notifications** screen with status "Logged". Nothing is delivered. |
| **WhatsApp** | none | Stub only: messages are queued and logged. Real delivery needs WhatsApp Business API approval. |
| **File storage** (S3) | `STORAGE_DRIVER`, `AWS_*` | The app does not store uploaded files yet (no feature needs it), so nothing is used. |

**Razorpay test mode:** (1) Create a free account and switch the dashboard to *Test Mode*, then Settings > API Keys > Generate.
Put the key id and secret in the backend `.env`, and the key id in the frontend `.env`. **Never put the secret in the frontend.**
(2) Settings > Webhooks > Add: URL `https://<your-backend>/api/payments/webhook`, events `payment.captured`, `order.paid`,
`payment.failed`, choose a secret and put it in `RAZORPAY_WEBHOOK_SECRET`. Locally, use a tunnel such as ngrok.
(3) Restart the backend. `GET /api/payments/config` will report `"mode": "razorpay"`.

---

## 3. What each module does

**1. Auth, profile, branded link.** Register and log in (bcrypt password hashing, JWT). Edit your profile: title, introduction, about,
specializations, languages, session types with length (30/45/60/90 min) and fee. A unique link is generated from your name, editable
with a live availability check, and words like `login` or `dashboard` are blocked. The public page `/:slug` shows hero, about,
specializations and service cards, with Open Graph tags (plus `/share/:slug` on the API for social apps that do not run JavaScript).

**2. Scheduling.** Weekly hours, one-time exceptions (block a day, block some hours, add extra hours), break between sessions,
start-time spacing, minimum notice, how far ahead clients may book. Clients pick a day and time on a calendar shown in **their**
timezone; booking confirms instantly. **Double booking is impossible**: the server re-checks every slot and the database itself refuses
overlapping sessions with unique lock keys, even for simultaneous requests (tested with 10 at once, and with overlapping times).
Waitlist: clients join when nothing is free and are notified when a session is cancelled. Therapist calendar (month/week/day) with cancel,
completed and no-show.

**3. Client CRM and intake.** Searchable, filterable, sortable client list (statistics come from a MongoDB aggregation). Client profile
with sessions, payments, notes, intake answers and consent record. The intake form (about you, concern, history) is reached by a private
link and needs a consent checkbox. Consent is saved as an **append-only** record: exact wording, version, server timestamp and IP.
A therapist can never see another therapist's clients (tested).

**4. Payments and packages.** Advance payment when booking (you choose the share, 0 to 100%). An unpaid booking holds its slot for
15 minutes. Amounts are always decided by the server. Each payment stores the transaction id, platform fee, net amount and status;
the fee percentage comes from the plan configuration in the database. A payment is confirmed by the browser callback **and** the
Razorpay webhook, both signature-checked; if both arrive together only one is processed. Late payments are restored or flagged for
refund. GST-style invoice PDF (CGST/SGST when you enter a GSTIN), refunds, and packages of 3, 6 or 12 sessions with per-session rate,
expiry and credits that cannot be overspent.

**5. Clinical notes.** Private notes (the default) are visible only to you; shared notes appear in the client's page. Sharing needs an
explicit confirmation. The rule is enforced **on the server**: the only code that reads notes for clients forces `type = shared`,
uses a whitelist serializer that refuses private notes, and no client route can fetch a note by id. One test searches every public and
client-facing response for a private note's text. TipTap rich-text editor, SOAP and DAP templates, server-side sanitising.

**6. Chat and notifications.** Real-time chat (Socket.IO) between therapist and client with typing indicators and read receipts.
Messages are stored; connections are authenticated (therapist JWT or the client's private link token); rate limited; shown as plain text.
One **NotificationService** turns events (booking confirmed, 24-hour reminder, post-session follow-up, cancellation, payment, package,
waitlist, enquiries, chat) into email and WhatsApp-stub messages, stored in a log/queue. Reminders are scheduled rows sent by a worker,
claimed atomically so they go out once. Private links are emailed but never stored in the log. A failing email provider never breaks a booking.

**7. Plans, entitlements, analytics.** Plans (name, price, platform fee, limits, feature flags) live in the `SubscriptionTierConfig`
collection. **One** `canAccess(therapistId, featureKey)` service decides everything; routes use it through `requireFeature(...)`; no
route or component compares plan names (a test scans the source for this). Gated features: active-client cap, SOAP/DAP templates,
analytics history length, advanced analytics, and receiving client enquiries. The upgrade prompt shows the limit, your usage, and the
cheapest plan that fixes it, with its price from the database. Upgrading is paid through the same gateway and takes effect when payment
is confirmed. Analytics (revenue trend, active clients, no-show rate; advanced: revenue by session type, busiest weekdays, no-show trend,
client retention) are all **MongoDB aggregation pipelines**, charted with Recharts. Enquiries: a contact form on each page, and a
"find me a therapist" form on the home page whose matches are shared fairly by the lead distribution service.

---

## 4. Folder structure

```
Unfazed/
├── README.md
├── e2e-tests/                    optional browser tests (Python + Playwright)
├── unfazed-backend/
│   ├── server.js                 entry point (HTTP + Socket.IO + workers)
│   ├── scripts/seed.js           fictional demo data
│   ├── tests/                    106 automated tests (node:test)
│   └── src/
│       ├── app.js                Express app
│       ├── config/               db, razorpay, features registry, default plans, notification timings, platform settings
│       ├── models/               Therapist, Client, Session, SessionNote, Availability, Payment, Package, ClientPackage, Lead,
│       │                         SubscriptionTierConfig + Consent, Waitlist, Message, Notification, Counter, WebhookEvent
│       ├── controllers/          auth, therapist, client, scheduling, payment, note, analytics + portal, chat, subscription, lead
│       ├── routes/               one file per controller area
│       ├── middleware/           authMiddleware, entitlementMiddleware, errorHandler, validate, rateLimit
│       ├── services/             entitlementService, notificationService, invoiceService, leadDistributionService,
│       │                         paymentService, paymentGateway, noteService, slotService, tierConfigService, clientService
│       ├── sockets/chatSocket.js
│       └── utils/                generateSlug, tokens, time
└── unfazed-frontend/
    ├── vite.config.js, vercel.json
    └── src/
        ├── api/axiosInstance.js, context/ (Auth, Entitlement), hooks/ (useEntitlement, useChat), routes/AppRoutes.jsx
        ├── components/ common, profile, scheduling, crm, payments, notes, chat, analytics
        └── pages/ therapist (Dashboard, Schedule, Clients, ClientProfile, Messages, Notes, Billing, Analytics, Leads,
                    Notifications, Subscription, Profile), client (ClientPortal, BookingPage, Intake, Payment, PortalHome,
                    BuyPackage), auth (Login, Register), Landing
```
Raw files and folders match the structure in the project PDF; extra files were added only where a feature needed them.

---

## 5. Tests

```bash
cd unfazed-backend
npm test                                                     # uses a temporary in-memory database (needs internet once)
TEST_MONGO_URI=mongodb://127.0.0.1:27017/unfazed_test npm test    # or against your own MongoDB (the test database is wiped)
cd ../unfazed-frontend && npm run build                      # compiles the frontend
```
**106 backend tests** cover: auth and slugs; availability, slots, timezones and simultaneous bookings; CRM, intake, consent immutability
and cross-therapist isolation; payment signatures, webhooks, duplicate and simultaneous confirmation, late payments, invoices, refunds
and package credits; the private-note leak sweep; notifications, reminders, chat over real sockets; entitlements, plan changes,
analytics numbers checked against known data, and lead distribution. **127 browser checks** (see `e2e-tests/`) drive the real screens
including phone-width layouts.

---

## 6. API summary

Public means no login. "JWT" means `Authorization: Bearer <token>`. "Link token" is a client's private link.

| Area | Endpoints |
|---|---|
| Health | `GET /api/health` |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` (JWT) |
| Therapist | `PUT /api/therapists/me` (JWT), `GET /api/therapists/slug/:slug`, `GET /api/therapists/slug-check/:slug`, `GET /share/:slug` |
| Scheduling | public: `GET /api/scheduling/public/:slug/slots`, `POST .../book`, `POST .../waitlist`. JWT: `GET/PUT /api/scheduling/availability`, `GET /sessions`, `PATCH /sessions/:id`, `GET/DELETE /waitlist` |
| Clients | JWT: `GET/POST /api/clients`, `GET/PATCH /api/clients/:id`, `POST /api/clients/:id/intake-link` |
| Client portal | link token: `GET /api/portal/:token`, `POST .../intake`, `GET .../notes` (shared only), `.../payments`, `.../payments/:id/invoice`, `.../packages`, `.../messages` |
| Payments | public: `GET /api/payments/config`, `POST /verify`, `POST /webhook`, `GET /public/:id?rt=`, `GET /public/:id/invoice?rt=`, `GET /public/:slug/packages`, `POST /public/:slug/packages/:id/purchase`, `POST /demo/pay` (practice mode only). JWT: `GET /api/payments`, `/summary`, `/:id/invoice`, `POST /:id/refund`, `GET/PUT /settings`, `GET/POST/PATCH /packages`, `GET /packages/sold` |
| Notes | JWT: `GET/POST /api/notes`, `GET/PUT /api/notes/:id` |
| Chat | JWT: `GET /api/chat/conversations`, `GET /api/chat/:clientId/messages`. Socket.IO events: `conversation:join`, `message:send`, `typing`, `messages:read` (server sends `message:new`, `typing`, `messages:read`, `inbox:update`) |
| Notifications | JWT: `GET /api/notifications` |
| Plans | public: `GET /api/subscription/tiers`. JWT: `GET /api/subscription`, `GET /entitlements`, `POST /change` |
| Analytics | JWT: `GET /api/analytics/overview?months=`, `GET /advanced?months=` |
| Enquiries | public: `POST /api/leads/public` (platform match), `POST /api/leads/public/:slug`. JWT: `GET /api/leads`, `PATCH /:id`, `POST /:id/convert` |

Plan-limit errors return HTTP 403 with `{ "code": "ENTITLEMENT_REQUIRED", "upgrade": { feature, message, limit, used, currentPlan, requiredPlan } }`.

---

## 7. Deployment (MongoDB Atlas + Render/Railway + Vercel)

**1. Database (MongoDB Atlas).** Create a free cluster, a database user, and Network Access "allow from anywhere" (or your host's IPs).
Copy the connection string (with a database name, e.g. `.../unfazed`). Run `npm run seed` once from your computer with this `MONGO_URI`
if you want the demo data (do NOT seed a database holding real data: it wipes the collections).

**2. Backend (Render, using `unfazed-backend/render.yaml`; Railway works the same).**
Create a Web Service from your GitHub repo with root directory `unfazed-backend`, build `npm install`, start `npm start`.
Set: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (long random), `FRONTEND_URL` (your Vercel URL, no trailing slash; several allowed,
comma separated), and the Razorpay and SMTP variables if you have them. The server needs a long-running process for Socket.IO chat and the
reminder worker, so use a web service (not a serverless function). On Render's free tier the server sleeps when idle: reminders and
chat wait until it wakes, so use a paid instance for real use.

**3. Frontend (Vercel).** Import the repo, root directory `unfazed-frontend` (framework: Vite). Set `VITE_API_BASE_URL=https://<your-backend>/api`
and `VITE_RAZORPAY_KEY_ID`. `vercel.json` already makes every route load the app (needed for `/:slug` links).

**4. Finish.** Set `FRONTEND_URL` on the backend to the final Vercel URL. In Razorpay add the webhook URL
`https://<your-backend>/api/payments/webhook`. Open `https://<your-backend>/api/health`, then register a therapist and book a test session.

---

## 8. Design decisions worth knowing

* **Money** is stored in paise (integers). Prices, fees, plan caps and feature flags live in the database, not in code.
* **Times** are stored in UTC and shown in the viewer's timezone.
* **Private links** for clients contain a secret token; only its hash is stored. A client can have up to 5 active links, so emailing a new
  one never breaks an old one. An existing client's link is never returned to someone who merely knows their email: it is emailed.
* **Notes cannot be deleted** (they are clinical records). They can be edited and moved between private and shared.
* **Plan changes**: moving to a plan that costs the same or less is immediate; moving up is paid first. Existing data is never deleted
  when a plan changes; limits only stop *new* additions.

## 9. Known limitations (honest list)

* **Not tested with real services:** Razorpay (checkout window, live orders, webhooks), a real SMTP server, MongoDB Atlas, and the
  in-memory database option. The signature and webhook logic is unit-tested with independent calculations, and everything else runs
  through the practice gateway and a real local MongoDB. Please run one Razorpay test payment and one test email before relying on them.
* **No password reset, email verification or two-factor login.** Add these before real use.
* **Rate limiting is in memory** (single server). Use Redis if you run several servers.
* **Chat:** the conversation list refreshes every 10 seconds; the open conversation is live. No file attachments.
* **Notifications:** WhatsApp is a stub. Reminders depend on the server being awake (see Render's free tier above).
* **Therapist-side client rescheduling** is not built (cancel and rebook). Clients cannot cancel by themselves yet.
* **Real patient data:** this is a learning project. Before handling real clinical data you need a security and legal review
  (India's DPDP Act, encryption at rest, backups, audit logging, hosting location).
