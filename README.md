# Ironside Barber Company

A full booking website for a (fictional) barbershop, built as a **static React app with no backend of its own**. Everything that needs a server (content, sign-in, booking logic, payments, photo uploads, owner permissions) runs on **[Weegloo](https://weegloo.com)**.

Customers can browse services and barbers, pick a time slot, sign in with Google, pay with Stripe, and cancel later for a refund. The shop owner gets a private portal to see appointments, block days off, change prices and upload new photos.

> **Payments run in Stripe test mode.** No real money is charged. Use card `4242 4242 4242 4242`, any future expiry date (e.g. `12/34`) and any 3-digit CVC.

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Architecture](#architecture)
4. [Weegloo resources](#weegloo-resources)
5. [How booking works](#how-booking-works)
6. [Owner portal](#owner-portal)
7. [Project structure](#project-structure)
8. [Running locally](#running-locally)
9. [Configuration](#configuration)
10. [Deploying](#deploying)
11. [Security notes](#security-notes)
12. [Known limits](#known-limits)
13. [Build it yourself: prompts for Claude Code + Weegloo](#build-it-yourself-prompts-for-claude-code--weegloo)

---

## Features

### For customers

| Page | Route | What it does |
|---|---|---|
| Home | `#/` | Full-screen hero with two videos that scrub frame by frame as you scroll (desktop) or play on a loop (mobile). A black panel slides up with a scattered photo gallery, and the page ends with a big "book" button. |
| Services | `#/services` | The price list, grouped by category (Haircuts, Beard, Combos), with photo, price, length and a "Book this" link. |
| Barbers | `#/barbers` | One card per barber with photo, role, bio and specialty, plus a "Book with …" button. |
| Visit | `#/visit` | Address, contact details and opening hours (loaded from Weegloo). |
| Book | `#/book` | A 4-step booking flow: service, barber (or "whoever is free"), day and time, then contact details. Payment happens on Stripe. |
| My bookings | `#/bookings` | The signed-in customer's own bookings, with their status. They can release an unpaid hold, or cancel and get a refund up to 24 hours before the appointment. |

### For the shop owner

| Page | Route | What it does |
|---|---|---|
| Portal | `#/portal` | Only for the owner's Google account. Shows today's and upcoming appointments with customer details, lets the owner block or unblock days off, edit each service's name, price, length and description, and upload new service and barber photos. Changes go live on the public site straight away. |

### Other details

- **No double booking.** A time slot is reserved on the server for 10 minutes while the customer pays. Two people can't hold the same chair at the same time.
- **The shop runs on New York time.** Days and times are shown and stored in `America/New_York`, whatever time zone the visitor is in. Summer/winter clock changes are handled.
- **Your booking survives sign-in.** If a visitor fills in the form before signing in, their choices and details are saved and filled back in after Google sends them back.
- **Accessible and responsive.** Keyboard-friendly menu (Esc closes it), `aria-pressed` on choice buttons, `role="alert"` on errors, respects "reduce motion", and works from phone to desktop.

---

## Tech stack

| Layer | Tool |
|---|---|
| UI | React 19, TypeScript |
| Build | Vite 8 |
| Styling | Tailwind CSS v4 (`@tailwindcss/vite`), Inter Tight font from Google Fonts |
| Lint | oxlint |
| Routing | Hash routes (`#/book`, `#/portal`, …), no router library |
| Backend | Weegloo: content (CDA / ACDA / ACMA), Google sign-in (ServiceLogin), server logic (Scripts), file uploads |
| Sign-in SDK | [`weegloo-service-user`](https://www.npmjs.com/package/weegloo-service-user) |
| Payments | Stripe Checkout, test mode, called from Weegloo Scripts |
| Hosting | Weegloo WebHosting (static files only) |

The only runtime dependencies are `react`, `react-dom` and `weegloo-service-user`.

---

## Architecture

The browser talks to Weegloo directly. Each Weegloo API is used for one job:

```mermaid
flowchart LR
  B[Browser<br/>React app]

  subgraph Weegloo
    CDA[CDA<br/>public read]
    AUTH[Auth<br/>Google sign-in]
    SCRIPT[Script<br/>hold / confirm / cancel / claim]
    ACDA[ACDA<br/>signed-in read]
    ACMA[ACMA<br/>owner edits]
    UP[Upload<br/>photo files]
  end

  STRIPE[Stripe Checkout<br/>test mode]

  B -- "services, barbers, hours, taken slots<br/>(Delivery token)" --> CDA
  B -- "sign in with Google" --> AUTH
  B -- "book, pay, cancel<br/>(customer token)" --> SCRIPT
  SCRIPT -- "create checkout, verify, refund" --> STRIPE
  B -- "my bookings / owner's appointments" --> ACDA
  B -- "edit services, days off, photos" --> ACMA
  B -- "upload image" --> UP
```

| Weegloo API | Host | Who calls it | Used for |
|---|---|---|---|
| CDA | `cda.weegloo.com` | Everyone, with a read-only Delivery token | Services, barbers, opening hours, which slots are taken |
| Auth | `auth.weegloo.com` | Visitors | Google sign-in (via the `weegloo-service-user` SDK) |
| Script | `script.weegloo.com` | Signed-in customers | Holding a slot, confirming payment, cancelling, claiming owner access |
| ACDA | `acda.weegloo.com` | Signed-in users | A customer's own bookings; the owner's appointment list |
| ACMA | `acma.weegloo.com` | The owner | Editing services/barbers, blocking days, creating photo Media, `GET /v1/me` |
| Upload | `upload.weegloo.com` | The owner | Uploading a photo file before it becomes a Media |

All of this is in one file: [app/src/weegloo.ts](app/src/weegloo.ts).

---

## Weegloo resources

These live in the Weegloo Space (ID `wZUvMgaw`), not in this repo. Their IDs are hard-coded at the top of [app/src/weegloo.ts](app/src/weegloo.ts).

### Content types

All money is stored in **cents** (`priceMinor`, `amountMinor`) and all times of day in **minutes after midnight** (`600` = 10:00).

| Content type | Fields | Notes |
|---|---|---|
| **Service** | `slug`, `name`, `category`, `priceMinor`, `durationMin`, `blurb`, `photo` (link to Media), `image` (fallback URL), `position` | Seeded from [services.csv](services.csv). `position` sets the order on the page. |
| **Barber** | `slug`, `name`, `role`, `specialty`, `bio`, `picture` (link to Media), `photo` (fallback URL), `position` | |
| **Hours** | `weekday` (0 = Sunday), `opensMin`, `closesMin`, `closed` | One row per weekday. |
| **Slot** | `barber` (link to Barber), `day` (`YYYY-MM-DD`), `startMin`, `endMin`, `startAt` (exact time), `blockedUntil`, `status` | A reserved piece of a barber's day. `status` is `held`, `confirmed`, `cancelled` or `blocked` (a day off). |
| **Booking** | `orderId`, `slot` (link to Slot), `service` (link to Service), `amountMinor`, `customerName`, `phone`, `email`, `notes` | One per order. Only the customer who made it and the owner can read it. |

**How a slot stops counting as taken.** A slot only blocks the calendar while `blockedUntil` is in the future:

- **Held:** 10 minutes from now. If payment doesn't finish, the slot frees itself with no clean-up job needed.
- **Confirmed:** the end of the appointment.
- **Blocked day:** `2999-12-31`.

### Scripts (server logic)

| Script | Called from | What it does |
|---|---|---|
| `hold` | Book page | Checks the chair is still free, creates a `held` Slot (10 min) and a Booking, and returns a Stripe Checkout URL. Returns **409** if someone else just took the slot. |
| `confirm` | My bookings, after Stripe | Checks the payment with Stripe. Marks the slot `confirmed`, or reports `expired` (and refunds the money) if the 10-minute hold ran out first. |
| `cancel` | My bookings | Releases an unpaid hold, or cancels a paid booking and refunds it (only more than 24 hours before the appointment). |
| `claim` | Portal | Gives the owner's account the Owner role. It only does this for the owner's email address. |

The Stripe secret key is stored in the Scripts on Weegloo. It is never sent to the browser.

### Sign-in and roles

| Resource | Purpose |
|---|---|
| **ServiceLogin** (Google) | Customer and owner sign-in. Its default role is the customer role. |
| **Customer role** (ServiceUserRole, default) | Can read only the Bookings they created themselves, and run the booking Scripts. |
| **Owner role** (ServiceUserRole) | Can read all Bookings and Slots, edit Services and Barbers, create and delete blocked-day Slots, and upload Media. It is given to one account by the `claim` script. |
| **"Public site read" role + Delivery token** | Read-only access to Services, Barbers, Hours and Slots for the public pages. |

---

## How booking works

```mermaid
sequenceDiagram
  actor C as Customer
  participant App as React app
  participant CDA as Weegloo CDA
  participant S as Weegloo Scripts
  participant Stripe

  C->>App: Pick service, barber, day
  App->>CDA: Taken slots for that day (blockedUntil > now)
  App-->>C: Free 30-min start times (worked out in the browser)
  C->>App: Pick a time, fill in details
  alt not signed in
    App->>App: Save choices in sessionStorage
    App->>C: Google sign-in, then back to #/book
  end
  App->>S: hold(orderId, service, barber, day, start, contact details)
  S-->>App: Stripe Checkout URL (or 409 if just taken)
  App->>Stripe: Redirect to pay
  Stripe-->>App: Back to /?order=…
  App->>S: confirm(orderId)  (or cancel if the customer cancelled on Stripe)
  S-->>App: confirmed / still processing / expired + refunded
  App-->>C: Status message and the My bookings list
```

**Working out free times.** The browser builds a 30-minute grid inside the day's opening hours. A start time is free for a barber when the whole service length fits before closing and doesn't overlap any of that barber's taken slots. With "whoever is free", it picks the first barber who has the time open. This logic is in `slotsFor()` in [app/src/lib.ts](app/src/lib.ts) and is tested in [app/src/lib.check.ts](app/src/lib.check.ts).

**The server has the final say.** The browser's view of free times is only a preview. The `hold` script checks again before saving anything, so a slow page can't double-book a chair.

---

## Owner portal

Open `#/portal` and sign in with Google.

1. The app reads your email from ACMA `GET /v1/me`. If it isn't the owner's email (`OWNER_EMAIL` in `weegloo.ts`), the page says "owner only".
2. If it is, the app runs the `claim` script. This gives your account the Owner role on the server.
3. The portal then loads:
   - **Appointments:** today and upcoming, grouped by day, showing time, customer, phone, email, notes, service, barber and whether it's paid.
   - **Days off:** pick a date to block it for every barber. Existing bookings on that day stay booked, and the app warns you to contact those customers. Click Unblock to open the day again.
   - **Services & prices:** edit name, price (at least $0.50), length (5 to 240 minutes, in steps of 5) and description. Saving sends a JSON Patch to ACMA, which publishes the change straight away.
   - **Photos:** upload a new photo for a service or barber. The file goes to the Upload API and becomes a Media. The app waits until it has finished processing and is published, then links it to the service or barber.

Checking the email in the browser only decides what the page shows. **The real protection is the Owner role on the server.** Anyone else who signs in only gets the customer role, so ACMA and ACDA refuse their owner requests.

---

## Project structure

```
ironside/
├── README.md            ← this file
├── design.md            ← design spec for the home page (scroll phases, hero, gallery)
├── services.csv         ← starting price list used to seed the Service content type
├── public/              ← site assets (Vite's publicDir points here)
│   ├── favicon.svg
│   ├── images/          ← hero poster, gallery photos, barber photo
│   └── videos/          ← hero-left.mp4, hero-right.mp4
└── app/
    ├── index.html
    ├── package.json
    ├── vite.config.ts   ← React + Tailwind plugins, publicDir: '../public'
    └── src/
        ├── main.tsx     ← React entry point
        ├── App.tsx      ← hash router; handles return trips from Stripe and Google
        ├── Home.tsx     ← scroll-driven hero, video scrubbing, gallery, outro
        ├── ui.tsx       ← Logo, Header, Menu, Page layout, SignOutButton, button style
        ├── lib.ts       ← types and pure helpers: slot grid, NY time, gallery layout
        ├── lib.check.ts ← assert-based tests for lib.ts
        ├── weegloo.ts   ← every Weegloo call: CDA, sign-in, Scripts, ACDA, ACMA, Upload
        ├── index.css
        └── pages/
            ├── Info.tsx     ← Services, Barbers, Visit
            ├── Book.tsx     ← 4-step booking flow
            ├── Bookings.tsx ← My bookings, Stripe return, cancel/refund
            └── Portal.tsx   ← owner portal
```

---

## Running locally

You need **Node 22.18 or newer**, because `npm run check` runs a `.ts` file directly in Node.

```bash
cd app
npm install
npm run dev       # dev server at http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the Vite dev server with hot reload |
| `npm run build` | Type-checks, then builds the static site into `app/dist/` |
| `npm run preview` | Serves the built `dist/` locally |
| `npm run lint` | Runs oxlint |
| `npm run check` | Runs the logic tests in `src/lib.check.ts` (slot grid, overlaps, DST, gallery layout) |

The local site uses the same live Weegloo Space as production, so the shop data you see is real.

**Google sign-in and Stripe only work on addresses Weegloo knows about.** If you sign in or pay from `localhost`, add that address to the ServiceLogin callback URLs and the Stripe return URL in the Scripts, or test those parts on the deployed site.

---

## Configuration

Everything is set in constants at the top of [app/src/weegloo.ts](app/src/weegloo.ts). There is no `.env` file, because a static site can only use values that are built into it.

| Constant | Meaning |
|---|---|
| `SPACE_ID` | The Weegloo Space everything lives in |
| `DELIVERY_TOKEN` | Read-only CDA token tied to the "Public site read" role. Safe to have in the browser. |
| `CT` | Content type IDs: `service`, `barber`, `hours`, `slot`, `booking` |
| `SCRIPT` | Script IDs: `claim`, `hold`, `confirm`, `cancel` |
| `OWNER_EMAIL` | The Google account the `claim` script promotes to owner |
| `MAX_UPLOAD` | Biggest photo the portal accepts (20 MB) |

Shop-specific text (address, phone, the "since 2009" caption, the "The Works" promo on the home page) is written directly in `Home.tsx`, `Info.tsx` and `ui.tsx`.

---

## Deploying

The site is static, so it runs on **Weegloo WebHosting**.

1. `cd app && npm run build`
2. Zip the **contents** of `app/dist/` so that `index.html` is at the top level of the zip (not inside a folder).
3. Upload the zip and create or update the WebHosting resource. This is easiest by asking Claude Code with the Weegloo plugin: *"Deploy app/dist to Weegloo WebHosting"*.

WebHosting limits to keep in mind:

- Static files only. There is no server and no server-side rendering.
- At most 300 files in the zip, counting folders. This build has about 20.
- Every redeploy clears the CDN cache, so only redeploy when you mean to.

---

## Security notes

- **The Delivery token can only read.** It is tied to a role that reads Services, Barbers, Hours and Slots. It can't write anything and can't read Bookings, so customer contact details aren't public.
- **Customers only see their own bookings.** The default customer role only allows reading rows the customer created.
- **Prices are set on the server.** `hold` takes the Service ID and looks up the price on Weegloo. It doesn't trust a price sent from the browser.
- **Secret keys never reach the browser.** The Stripe secret key is only used inside the Weegloo Scripts.
- **Owner access is checked twice.** The browser check only hides the portal UI. The Owner role is what actually protects the data.
- **Uploads are checked before sending.** Only images under 20 MB are accepted. The server applies its own size limit too.

---

## Known limits

These were left out on purpose to keep the app small:

- **Hash routing** (`#/book`) instead of a router library. Switch to `react-router` if you need nested routes.
- **Blocking a day doesn't cancel existing bookings.** The owner gets a warning and has to contact those customers.
- **One owner account**, set by `OWNER_EMAIL`. Adding staff accounts would mean more Owner role assignments in the `claim` script.
- **Text is only in English** (`en-US`), and the shop is fixed to New York time.
- **Photo upload waits for processing** by checking that one Media about 8 times over roughly 30 seconds, waiting a little longer each time. A very large file may need another try.
- **Stripe is in test mode.** Switching to real payments means putting live keys in the Scripts.

---

## Build it yourself: prompts for Claude Code + Weegloo

These five prompts rebuild this app step by step with **Claude Code** and the **Weegloo plugin** (`npx weegloo@latest --agent claude`). Each prompt builds on the one before. Run them in order in the same project folder, and check the result before moving on.

**Before you start:**

- Sign in to the Weegloo MCP in Claude Code (`/mcp`).
- Put your hero videos and photos in `public/videos` and `public/images`, the home-page spec in `design.md`, and your price list in `services.csv`. Claude uses your own files and won't generate images.
- Replace `<your-google-email>` in prompt 4 with your own address.

### Prompt 1: Basic setup, content model and public pages

```text
Build a website for a barbershop called "Ironside Barber Company" with Weegloo.

Setup:
- Create a new Weegloo Organization and Space for it (ask me for the names).
- Scaffold a static React 19 + TypeScript + Vite app in ./app with Tailwind CSS v4.
  Use ../public as Vite's publicDir. My images and videos are already there.
  Font: Inter Tight 500 from Google Fonts. Style: black and white, uppercase,
  big tight headings (letter-spacing -0.04em).

Content model (store money in cents, times as minutes after midnight):
- Service: slug, name, category, priceMinor, durationMin, blurb, photo (Refer -> Media), position
- Barber: slug, name, role, specialty, bio, picture (Refer -> Media), position
- Hours: weekday (0 = Sunday), opensMin, closesMin, closed
Seed Services from services.csv, add one barber, and add opening hours
(Tue-Fri 09:00-19:00, Thu until 20:00, Sat 08:00-17:00, Sun 10:00-16:00, Mon closed).

Public pages (hash routes, no router library):
- #/services: price list grouped by category, each with photo, price, length and a "Book this" link
- #/barbers: barber cards with a "Book with …" button
- #/visit: address, contact details and the opening-hours table

Read everything from CDA with a read-only DeliveryAccessToken tied to a new
"Public site read" SpaceRole (only Service, Barber, Hours). Load the shop data once
and reuse it across pages. Add a fixed header with a full-screen menu.
Don't deploy yet.
```

### Prompt 2: The scroll-driven home page

```text
Build the home page (#/) from design.md, using the Ironside brand instead of "prmpt"
and my local assets in public/ instead of the URLs in the spec.

- Hero: public/videos/hero-left.mp4 and hero-right.mp4 behind a 50% black overlay,
  with public/images/hero-portrait.jpg as the poster.
  Desktop: scrolling scrubs through both videos back to back, frame by frame, while
  the hero stays pinned for about 3 screens. Ease toward the scroll position, and
  don't start a new seek until the last one has finished.
  Phone/tablet: muted videos play one after the other on a loop, and pause when the
  hero is off screen.
- A custom scissors cursor on desktop, plus the logo, caption and header using
  mix-blend-mode: exclusion.
- A black panel slides up over the hero and shows a scattered gallery grid of my
  public/images photos (2/3/4 columns). Each photo scales in and out as it enters
  and leaves the screen.
- Outro: a white overlay fades in, and a big round "book" button links to
  #/book?service=works, with the "The Works $75" promo.
- Read scrollY in a requestAnimationFrame loop (no scroll listeners). Respect
  prefers-reduced-motion.
- Put the gallery layout maths in a pure function and add a small assert-based
  check that runs with `npm run check`.
```

### Prompt 3: Google sign-in and booking without double bookings

```text
Add online booking with Google sign-in.

Sign-in: set up a Weegloo ServiceLogin with Google for customers, using the
weegloo-service-user SDK in the browser. Its default ServiceUserRole must only let
a customer read their own rows (createdBy :self). Handle the sign-in callback in
App.tsx, and return the user to the page they started from.

Data:
- Slot: barber (Refer), day (YYYY-MM-DD, New York date), startMin, endMin, startAt,
  blockedUntil, status (held | confirmed | cancelled | blocked)
- Booking: orderId, slot (Refer), service (Refer), amountMinor, customerName, phone,
  email, notes
Let the "Public site read" role also read Slot, but never Booking.

#/book is a 4-step flow: service, barber (or "whoever is free"), day (next 14 days,
closed days disabled), 30-minute start times, then name, phone, email and notes.
- Taken slots: one CDA query for that day where blockedUntil > now
  (Advanced Search header). Work out free start times in the browser.
- The shop always runs on America/New_York time, including DST changes. Add
  assert-based tests for the slot grid, overlaps and DST.
- If the visitor isn't signed in, save their choices and form in sessionStorage,
  sign them in, then fill everything back in.
- A Weegloo Script "hold" checks again that the chair is free, then creates a
  held Slot (blockedUntil = now + 10 min) and a Booking. It returns 409 if the slot
  was just taken. The price must come from the Service on the server, never from
  the browser.
For now, show a "held" confirmation. Payment comes next.
```

### Prompt 4: Stripe payments, My bookings and cancel with refund

```text
Add payments and a "My bookings" page.

- Change the "hold" Script to also create a Stripe Checkout session in test mode,
  for the Service's server-side price, and return its URL. Stripe sends the
  customer back to /?order=<orderId> (with &cancelled when they cancel there).
- Script "confirm": checks the payment with Stripe. If it's paid and the hold is
  still valid, mark the Slot confirmed (blockedUntil = end of the appointment).
  If the 10-minute hold already ran out, refund the payment and report "expired".
  If Stripe is still processing, report "held".
- Script "cancel": releases an unpaid hold, or cancels and refunds a confirmed
  booking, but only more than 24 hours before the appointment.
- Keep the Stripe secret key inside the Scripts only. Make confirm and cancel safe
  to run twice on the same order.
- #/bookings: list the signed-in customer's bookings from ACDA (include the linked
  Slot and Service). Show status (Awaiting payment / Confirmed / Cancelled /
  Expired), time in New York time, barber and amount, plus Release hold /
  Cancel & refund buttons. When coming back from Stripe, run confirm or cancel and
  show the result.
- On the booking form, show a clear "Test mode, you will not be charged" box with
  the 4242 test card.
```

### Prompt 5: Owner portal, photo uploads and deploy

```text
Add an owner portal at #/portal, then deploy the site.

Access:
- Create an "Owner" ServiceUserRole that can read all Slots and Bookings, edit
  Service and Barber, create and delete Slots, and create Media.
- Script "claim": gives the Owner role (roleOverride) to the calling user only if
  their email is <your-google-email>. The portal checks the email from ACMA
  GET /v1/me, runs claim, and shows "owner only" to everyone else. The role on
  the server is the real protection.

Portal sections:
- Appointments: today and upcoming, grouped by day, with time, customer, phone,
  email, notes, service, barber and paid/awaiting. Use ACDA with filters on the
  server, not a full download. Add a Refresh button (no automatic polling).
- Days off: pick a date to create a "blocked" Slot for every barber
  (blockedUntil far in the future). Warn if bookings already exist that day.
  Unblock deletes those Slots.
- Services & prices: edit name, price, length and description with an ACMA JSON
  Patch. Check the values (price >= $0.50, length 5-240 in steps of 5).
- Photos: upload a new service or barber photo with the Upload API, create an ACMA
  Media, wait (with backoff) until it's processed and Published, then link it.
  Images only, 20 MB max. After saving, reload the shop data so the public pages
  update.

Then build the app and deploy app/dist to Weegloo WebHosting with a distinctive
subdomain. Register the live URL as a ServiceLogin callback and as the Stripe
return URL, and tell me the live address.
```

> **Tip:** if you'd rather do it in one go, paste prompts 1 to 5 together. Running them one at a time makes it much easier to catch problems early.
