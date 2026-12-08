# TripSplit

**Plan group trips together, track shared costs as you go, and settle up fairly with the fewest payments.**

Built for the GDG IIT Patna × Hack2Skill *PromptWars* problem statement.

- **Live demo:** https://tripsplit-blue.vercel.app → open **[/demo](https://tripsplit-blue.vercel.app/demo)** to get your own pre-filled copy of the sample "Rajasthan Trip"
- **Source:** https://github.com/adityakamal11/TripSplit

| Overview | Route | Analysis & settlement |
| --- | --- | --- |
| ![Overview](docs/screenshots/overview.png) | ![Route](docs/screenshots/route.png) | ![Summary](docs/screenshots/summary.png) |

| Mobile: settle | Mobile: add expense | Expenses |
| --- | --- | --- |
| ![Mobile summary](docs/screenshots/m-summary.png) | ![Mobile add](docs/screenshots/m-add.png) | ![Expenses](docs/screenshots/expenses.png) |

## Submission summary

| | |
| --- | --- |
| **Chosen vertical** | **TripSplit**: group trip planning with fair, time-aware expense splitting. Persona: a group of friends on a multi-stop road trip where people join late or leave early, and one person (the trip admin) keeps things organised. |
| **Approach and logic** | Model the trip as a timeline. Every member has a join time and an optional leave time, every expense has a date, and the app decides from that context who should share each cost (see [the late-joiner rule](#late-joiner--early-leaver-rule)). Money is stored as integer paise, splits use largest-remainder rounding, and settlement uses an exact algorithm that finds the **fewest possible payments**. The same pure TypeScript logic runs in the browser (live previews) and on the server (validation and permissions), so the UI can never disagree with what is saved. |
| **How it works** | Create a trip, share the 6-character code or link, and friends join from any phone. Plan the route stop by stop with a travel mode per leg, log expenses as you go, and watch live balances. When the trip ends the admin closes it and gets totals, charts and a minimal "who pays whom" plan with one-tap UPI payments. Try it in one click at [/demo](https://tripsplit-blue.vercel.app/demo). |
| **Context-aware decisions** | Who is pre-selected for an expense depends on its date and who was on the trip that day; admins can override, members can't. Foreign-currency expenses fetch the exchange rate for that day. Optional AI ideas suggest places, food and travel time for each stop. |

### Assumptions

- Eligibility is decided per **calendar day in the trip's time zone**: someone who joins at 3 pm on Day 4 shares Day 4 costs by default (the admin can exclude them).
- Joining needs only a name and the trip code, so there are no accounts or passwords. Each device gets a secret member token, sent as a header on every request and checked on the server.
- One base currency per trip. Other currencies are converted once, at save time, with the rate stored alongside the expense.
- Fixed or pre-booked costs (hotels, rentals) are charged to the people the admin picks, even if they are absent that day.
- Settlement is suggested, not enforced: people record repayments when they actually pay.

## How it meets the evaluation criteria

| Criterion | What we did |
| --- | --- |
| **Code quality** | Strict TypeScript throughout with no `any`. ESLint (Next.js core-web-vitals + typescript-eslint) and Prettier are configured and clean; `npm run check` runs lint, type check, format check and tests in one go. Pure, framework-free money logic in `src/lib/`, data access and permissions in `src/server/`, UI in `src/components/`. One error type (`ApiError`) and one response wrapper (`handle`) for every API route. |
| **Security** | All writes are validated and authorised on the server (role checks, eligibility, length limits, date checks), and SQL is always parameterised. Strict security headers on every response: Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy and HSTS. Request bodies are capped at 64 KB, AI suggestions are rate-limited per IP, internal errors never leak details to the client, and no secrets are committed (see `.env.example`). |
| **Efficiency** | A full trip loads in **one database round trip**, and clients poll a cheap version number instead of refetching. The demo trip is seeded in a single query. Settlement uses an exact bitmask DP for up to 18 people and greedy beyond that. Charts are hand-written SVG, with no chart library. |
| **Testing** | 58 automated tests with Vitest (`npm test`): money and rounding, late-joiner rules, settlement minimality (including randomised checks), currency conversion, UPI links, formatting and input parsing, the HTTP layer, and DB integration tests for permissions, concurrency (version conflicts) and stop ordering, run against an embedded Postgres. |
| **Accessibility** | WCAG 2.1 AA colour contrast (checked with axe-core), semantic landmarks and heading order, a "Skip to content" link, labelled form fields and icon buttons, dialogs with `aria-modal`, focus trapping and focus return, `role="alert"` errors and live-region toasts, visible keyboard focus rings, and support for `prefers-reduced-motion`. |
| **Problem statement alignment** | Every core requirement and edge case of the brief is mapped to code and tests in the tables below, and the sample scenario from the brief is the pre-filled demo. |

---

## Features

### Core (Section 4 of the brief)

| Requirement | How TripSplit does it |
| --- | --- |
| Create a trip with name, origin, destination, dates, base currency | Home page form. Origin and destination become the first and last stops. |
| Invite via link or join code | 6-character code + link, copy / WhatsApp / native share buttons. |
| Join an ongoing trip anytime, join time recorded | `joined_at` is set by the **server** when someone joins. |
| Mark people as left from a given point | Admin (or the person themselves) sets a leave date/time; they're not charged for later expenses. |
| Roles: Trip Admin and Member | Admin manages members, roles, trip settings, closing; can hand over/add admins. |
| Multi-user, shared data | All data in Postgres. Clients sync every ~4 s (cheap version check) + on focus, so changes appear for everyone almost immediately. |
| Route with any number of stops | Add at start, at end, or **between any two stops**; edit, delete, reorder (move up/down). |
| Travel mode per leg | Car/cab, bus, train, flight, bike/two-wheeler, walking, ferry, other - chosen inline between every pair of stops. |
| Stop details | Arrival & departure date-time, auto-computed duration of stay, notes. |
| Expenses | Title, amount, category (stay, food, transport, activities, shopping, other), date, who paid, who it's split among. |
| Split types | **Equal** among selected people, or **exact amounts** per person (live "left to assign" check). |
| Late-joiner / early-leaver rule | See [below](#late-joiner--early-leaver-rule). Enforced on the server, not just the UI. |
| Fixed / pre-booked costs | Mark an expense as a fixed cost (hotel, rental, tickets) and pick exactly who must pay - can be added before the trip. |
| Rounding | All money is integer paise/cents; splits always add up exactly. See [below](#rounding). |
| Live balances | Overview shows everyone's running net balance, **at any point in the trip** (pick "end of Day N"). |
| End-of-trip analysis | Admin closes the trip → total & per-person spend, category donut chart, day-wise bar chart, paid vs. consumed, minimal settlement plan. |
| Responsive, mobile-first UI | Bottom tab bar + bottom sheets on phones, tabs on desktop; loading skeletons, empty states, clear error messages. |

### Edge cases (Section 5)

| Scenario | Behaviour | Where |
| --- | --- | --- |
| Person joins mid-trip | Not pre-selected (and members can't add them) for expenses dated before their join day. Only the admin can explicitly include them. | `isEligible`, `validateExpense` in `src/lib/money.ts` |
| Person leaves early | Same rule for expenses dated after their leave day. | same |
| Split among only some people | Only selected participants get a share. | `computeShares` |
| Payer is part of the split | Their own share is counted as both paid and consumed, so it cancels; never "owed to themselves". | `computeBalances` |
| Amounts that don't divide evenly | Largest-remainder rounding, deterministic order; sum always equals the total. | `splitEqual` |
| Circular debts (A→B→C→A) | Only net balances are settled, so cycles vanish. | `settle` in `src/lib/settle.ts` |
| Two people editing at once | Every write runs in a transaction that locks the trip row; edits carry a version number and stale edits get a clear "someone else just edited this" message instead of overwriting. | `src/server/service.ts` |
| New stop added between two stops | Inserted at the exact position under a lock, positions renumbered atomically; everyone sees the same order. | `addStop` |
| Travel mode changed | Saved on the leg (stored on the "from" stop) and shown to everyone. | `updateStop` |

All of these are covered by automated tests (`tests/`).

### Extra features

1. **Pre-filled demo trip** (`/demo`) - the brief's sample scenario with a late joiner (Neha joins on Day 4). Every visitor gets their own copy, and can **"view as" any member** (e.g. as Neha, or as a non-admin).
2. **Route map** - OpenStreetMap + Leaflet, no API key. Stops are geocoded automatically; legs are coloured/dashed by travel mode.
3. **AI ideas per stop** (optional, Gemini) - places to visit, local food, tips and travel time to the next stop. Suggestions only: AI never touches money.
4. **Truly minimal settlement** - not just greedy: an exact algorithm finds the fewest possible payments (see below).
5. **Record repayments / "Mark paid"** - one tap on a settlement line records the payment; balances update for everyone.
6. **Balance time-travel** - view balances as of the end of any trip day.
7. **Budget tracking** - optional trip budget with progress bar and per-person remaining.
8. **Activity feed** - who added/edited/deleted what, and when.
9. **CSV export** - every expense with each person's share, plus balances and the settlement plan.
10. **Print / save as PDF** - the final report has a print-friendly layout.
11. **Share settlement** - copy or send the "who pays whom" list to WhatsApp.
12. **Admin can add people without the app** and back-date their join time; admin role can be handed over.
13. **Trip lock** - closing a trip locks expenses and the route (repayments can still be recorded); the admin can reopen it.
14. **Offline indicator** and graceful handling of network or database errors.
15. **Pay via UPI** - each person can save their UPI ID (People tab). Every settlement payment then gets a "Pay via UPI" button that opens GPay, PhonePe, Paytm or any UPI app with the payee, amount and note filled in, plus a QR code to scan from a laptop. After paying, one tap records it as paid. UPI IDs are validated, shown only for INR trips, editable even after the trip is closed, and included in the shared settlement text. The demo trip's UPI IDs use a fake `@demo` handle, so no real money can move.
16. **Expenses in other currencies** - pick a currency next to the amount (USD, EUR, AED, THB and 24 more). The exchange rate for the expense's date is filled in from free, key-less APIs (ECB rates via Frankfurter, with two fallbacks), and you can always overwrite it. If every rate API is down, the form says so and you type the rate in, so nothing breaks. The amount is converted once, when saved, and the original amount, currency and rate are stored with the expense and shown in the list, activity feed and CSV export.

---

## Tech stack

- **Next.js 16** (App Router, route handlers) + **React 19** + **TypeScript**
- **Tailwind CSS v4** with a small design-token system (indigo brand, coral accent, slate neutrals)
- **PostgreSQL** via `pg` (works with **Supabase**, Neon, Railway or any Postgres). Falls back to **PGlite** (embedded Postgres in WASM) when no `DATABASE_URL` is set, so it runs locally with zero setup.
- **Leaflet / react-leaflet** + OpenStreetMap tiles and Nominatim geocoding (free, no keys)
- **Google Gemini API** (optional) for stop suggestions
- **Vitest** for unit and integration tests
- Charts are hand-written SVG/CSS (no chart library)

## How the money logic works

All money logic is plain, deterministic TypeScript in `src/lib/` (`money.ts`, `settle.ts`, `analytics.ts`). It's shared by the server (validation) and the browser (live previews). Amounts are stored as **integers in minor units** (₹12.50 → `1250`), so there are no floating-point errors.

### Late-joiner / early-leaver rule

Every member has `joined_at` (recorded by the server at join time) and an optional `left_at`. Both are converted to a **calendar day in the trip's time zone**:

```
eligible(member, expenseDay) = joinDay <= expenseDay && (no leftAt || expenseDay <= leftDay)
```

- When adding an expense, only eligible people are pre-selected. Changing the date re-computes the selection.
- The **server** rejects an expense that includes an ineligible person, unless the request comes from the **trip admin** (the explicit override in the brief). The UI marks such people as "included by admin".
- Day granularity: someone who joins at 3 pm on Day 4 is included in Day 4 expenses by default. Expenses are logged per day, and this is what a group expects. The admin can still exclude them.

### Rounding

Equal splits use the **largest-remainder method**: everyone gets `floor(total / n)`, and the leftover paise (always fewer than `n`) go one each to the first participants in a stable order (by join time). ₹100 among three people → ₹33.34, ₹33.33, ₹33.33. Exact splits must add up to the total exactly, or the expense is rejected.

**Other currencies:** rates are stored as decimal strings (max 8 decimals) and conversion uses integer (BigInt) math, rounding half-up, so the same input always gives the same paise. For an exact split in, say, USD, the per-person amounts must add up in USD first; each share is then converted and the leftover paise go to the largest fractional parts (ties: earlier person), so the converted shares add up exactly to the converted total. Balances and settlement only ever see trip-currency amounts.

### Balances

For each person: `paid` (what they paid) − `consumed` (their share of every expense they're part of) = `net`. A payer who is also in the split has their own share on both sides, so it cancels out. Repayments are stored as a special expense from the payer to the receiver, so they move balances the same way.

### Debt simplification (minimum transfers)

The fewest transfers needed is `(number of people with a non-zero balance) − (the largest number of separate groups whose balances each sum to zero)`, because a zero-sum group of *k* people can always be settled with *k−1* payments. For up to 18 people with non-zero balances, `settle()` finds that partition **exactly** with a bitmask dynamic program, then settles each group greedily (largest debtor pays largest creditor). Above 18 it falls back to plain greedy, which still needs at most *n−1* payments. Circular debts disappear automatically because only net balances are used.

Example: balances `+7, +6, −6, −4, −3` → greedy needs 4 payments, TripSplit finds 3.

### Concurrency

Every mutation runs in a DB transaction that first does `SELECT … FROM trips WHERE code = $1 FOR UPDATE`, so writes to the same trip are serialised and can't interleave (stop positions are always consistent). Edits to existing stops and expenses send the `version` the user started from. If someone else changed it in the meantime, the server returns `409` and the client reloads the latest data with an explanation. Nothing is silently overwritten. Every change bumps `trips.version`, which clients poll cheaply to know when to refetch.

---

## Running locally

Requirements: Node.js 20+.

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. Without a `DATABASE_URL`, data is stored in an embedded PGlite database under `./.data/`. To use a real Postgres, copy `.env.example` to `.env.local` and set `DATABASE_URL`. The schema is created automatically on first connection (reference copy in `supabase/schema.sql`).

Quality checks:

```bash
npm run lint         # ESLint (eslint.config.mjs)
npm run typecheck    # tsc --noEmit, strict mode
npm run format:check # Prettier (.prettierrc.json)
npm test             # Vitest unit + integration tests
npm run check        # all of the above
```

To run the integration tests against a real Postgres instead of in-memory PGlite:

```bash
DATABASE_URL=postgres://user:pass@localhost:5432/tripsplit npm test
```

## Environment variables

See `.env.example`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | **Yes in production** | Postgres connection string. On Supabase use the **Transaction pooler** URI (port 6543). |
| `GEMINI_API_KEY` | No | Enables AI stop suggestions. Free key at https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | No | Defaults to `gemini-3.5-flash-lite` (Google retired `gemini-2.5-flash`). |
| `GEOCODING` | No | Set to `off` to disable OpenStreetMap geocoding. |
| `DATABASE_SSL` | No | Set to `false` for a non-TLS Postgres. |

No secrets are committed; `.env*` files are git-ignored.

## Deploying (Vercel + Supabase, free tiers)

1. Create a project at https://supabase.com, then go to **Project Settings → Database → Connection string → Transaction pooler** and copy the URI (replace `[YOUR-PASSWORD]`).
2. Import this repo at https://vercel.com/new (framework preset: Next.js).
3. Add `DATABASE_URL` (and optionally `GEMINI_API_KEY`) under **Environment Variables**, then deploy.
4. Open `https://<your-app>.vercel.app/demo`.

> Without `DATABASE_URL`, a Vercel deployment falls back to in-memory PGlite and **data won't persist** between requests on different instances. Always set it in production.

### Google Cloud Run

The repo includes a `Dockerfile`. From the repo folder:

```bash
gcloud run deploy tripsplit --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars DATABASE_URL="postgres://..."
```

## Project structure

```
src/
  app/                 pages (/, /t/[code], /demo) and API route handlers
  components/          UI: TripApp shell + Overview, Route, Expenses, People, Summary tabs
  lib/                 shared, pure logic: money.ts, settle.ts, analytics.ts, types, formatting
  server/              server-only code, never bundled for the browser
    service.ts         trip, member, stop and expense operations + permission checks
    validate.ts        request-body validators (throw ApiError 400)
    rows.ts            database row -> domain type mappers
    errors.ts          ApiError (HTTP status + message)
    http.ts            shared JSON response wrapper for route handlers
    db.ts, schema.ts   Postgres/PGlite connection and auto-migrating schema
    demo.ts, geo.ts    demo trip seeding, place geocoding
tests/                 unit tests (money, settlement, fx, UPI, formatting, HTTP) + DB integration tests
supabase/schema.sql    reference schema
```

## Declared open-source libraries

Next.js, React, Tailwind CSS, `pg`, `@electric-sql/pglite`, Leaflet, react-leaflet, lucide-react (icons), nanoid, uqr (QR codes), Vitest. Map data © OpenStreetMap contributors.
