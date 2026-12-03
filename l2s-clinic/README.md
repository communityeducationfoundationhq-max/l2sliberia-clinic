# L2SLiberia Digital Mental Health Clinic & Clinic Management System

**Letters to Strangers Liberia** — Phase 1: Foundation

One healthcare system with two connected interfaces:

- **Digital Mental Health Clinic** (patients): register with a phone code, complete the confidential patient form, get a patient number, get help now (9898).
- **Clinic Management System** (staff): admin dashboard, patient search and walk-in registration, staff accounts, roles & permissions, audit log.

Both use **one database**. A patient who registers online in Grand Kru and a walk-in at Congo Town are the same kind of record.

Everything runs on **Netlify**: the website on Netlify's CDN, the API as one Netlify Function, the data in **Netlify Database** (serverless Postgres).

---

## What is in this folder

```
netlify/database/migrations/   Database schema. Netlify applies these automatically on every deploy.
netlify/functions/api.mjs      The API (all /api/* requests).
server/                        API code: sign-in, sessions, permissions, patients, staff, audit, dashboard.
shared/consents.js             Consent and privacy wording shown to patients (REVIEW BEFORE LAUNCH).
src/                           The website (React): patient app and staff screens.
tests/                         20 automated tests that run the API against a real Postgres database.
scripts/local-server.mjs       Optional: run everything on your computer without a Netlify account.
../netlify.toml                Netlify build settings, security headers, page routing.
```

---

## Deploy to Netlify

> Netlify's drag-and-drop "Drop" upload only publishes static files. It does **not** build the API or create the database. Use option A or B.

### A. From GitHub (recommended: every change deploys itself)

1. Keep `netlify.toml` at the repository root and the app in `l2s-clinic/` (without `node_modules`).
2. In Netlify: **Add new project → Import an existing project → GitHub**, and choose the repository.
   The root `netlify.toml` sets `l2s-clinic` as the base directory. The build command installs dependencies from the lockfile, including Vite and its plugins, before building. Netlify then publishes `l2s-clinic/dist` and deploys `l2s-clinic/netlify/functions`.
3. Before the first deploy, open **Project configuration → Environment variables** and add the variables in the table below.
4. Click **Deploy**. Netlify creates the database and runs the migrations before the site goes live.
5. Check **Data & Storage → Database** in your Netlify project. If Netlify asks you to connect the database to a Neon account, do it so the data is kept permanently.

### B. From your computer with the Netlify CLI

Run these commands from the repository root:

```bash
npm --prefix l2s-clinic install
npm install -g netlify-cli
netlify login
netlify init                # create or link the Netlify project
netlify env:set APP_SECRET "<long random text>"
netlify env:set SETUP_TOKEN "<another random text>"
netlify deploy --build --prod
```

### Environment variables

| Name | Required | What it is |
|---|---|---|
| `APP_SECRET` | Yes | At least 32 random characters. Encrypts staff two-step secrets. Never change it after launch, or staff must set up two-step again. |
| `SETUP_TOKEN` | Yes (first setup) | At least 16 random characters. Needed once, to create the first Super Administrator at `/setup`. You can delete it afterwards. |
| `TWILIO_ACCOUNT_SID` | For SMS | From your Twilio console. |
| `TWILIO_AUTH_TOKEN` | For SMS | From your Twilio console. Mark it as a secret in Netlify. |
| `TWILIO_FROM` or `TWILIO_MESSAGING_SERVICE_SID` | For SMS | The sender number, or a Twilio Messaging Service. |

Without the Twilio variables, the site works but patients cannot receive registration or password-reset codes. They are told to call 9898 instead.

Tip for random values: run `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

### After the first deploy

1. Open `https://<your-site>.netlify.app/setup`, enter the `SETUP_TOKEN`, and create the first **Super Administrator**. This page works only once.
2. Sign in, scan the QR code with an authenticator app (Google Authenticator, Microsoft Authenticator or similar), and enter the code. Every staff account must do this.
3. Go to **Staff** and add your team. Each person gets a one-time temporary password; give it to them in person.
4. Check **Roles & permissions** and adjust what each role may do.

### Data location

Netlify places the database next to its Functions. The default region is **US East (Ohio)**. To use an EU region (Frankfurt, London, Ireland), change **Cloud compute → Functions → Region** before going live. This needs a paid Netlify plan. Decide this as part of your data protection review.

---

## Run it on your computer

Needs Node.js 20 or newer.

```bash
npm install
npm test          # 20 tests against a real, throwaway Postgres
```

**Option 1: with Netlify's tooling** (closest to production; uses a local Netlify Database)

```bash
npm run dev       # Vite + Netlify plugin; open the address it prints
```

**Option 2: no Netlify account needed**

```bash
npm run build
npm run local     # http://localhost:8888, data kept in .localdb/
```

In local mode, SMS codes are shown on the screen instead of being sent. This only ever happens on `localhost`; it is switched off on any real deploy.
The local setup token is printed in the terminal.

---

## Security and privacy built in

- Passwords hashed with bcrypt; session tokens stored only as hashes; cookies are `HttpOnly`, `Secure`, `SameSite=Lax`.
- Two-step sign-in (TOTP) required for **all** staff; secrets encrypted with AES-256-GCM.
- Staff sessions end after 60 minutes without activity (12 hours maximum); patients after 7 days (30 days maximum).
- Rate limits on sign-in, SMS codes, two-step codes and password resets.
- Asking for a code never reveals whether a phone number is registered.
- Confidential patients are invisible to staff without the "View confidential patients" permission.
- Every sign-in, search, record opened or changed, and permission change goes to an **append-only audit log**. The database refuses edits and deletes.
- Reports show grouped numbers only; groups smaller than 5 appear as "<5".
- Strict security headers (Content Security Policy, HSTS, no framing).
- Patient form drafts are kept in the browser tab only (cleared when the tab closes), so nothing is left on a shared phone.

## Before launch: checklist

- [ ] Clinical lead and legal adviser review `shared/consents.js`. Change the version if the wording changes.
- [ ] Decide the minimum age for registering without an adult present.
- [ ] Choose the data region (see above).
- [ ] Set up the SMS provider and send yourself a test code.
- [ ] Create staff accounts and confirm everyone has two-step sign-in working.
- [ ] Test on a low-end Android phone on mobile data.

## What comes next (Phase 2: Digital Clinic)

Screening (PHQ-9, GAD-7 and others, reviewed by a clinician), appointment booking for online and in-person sessions, video/voice/chat consultations, secure messages, the resource centre, and the urgent-contact crisis request. Each arrives with its own migration, API routes, permissions and tests.

---

Letters to Strangers Liberia · Congo Town, adjacent the new Chinese Embassy, Tubman Boulevard, Monrovia · 0778901256 · liberia@letterstostrangers.org · mentalhealthliberia.org
