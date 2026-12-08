# 02 — Build Plan & Decisions

Source of truth for how the real app is built. Decisions confirmed with the owner
on **2026-12-08**.

## Confirmed decisions

1. **Auth / membership** — Google sign-in + JWT (reuse Hisaab's auth code). The
   owner invites members by **name + email**; a member can appear in expenses
   **before they ever log in**. A Google account whose email matches an invited
   member links to that member automatically on first sign-in. No one is blocked
   waiting for others to sign in.

2. **Currency model — multi-currency balances (NOT forced base conversion).**
   - Every expense is recorded in its **original currency** (INR / USD / VND).
   - Debts are tracked **per currency**. The balance between two people is a *set*
     of per-currency amounts, e.g. **"A owes B ₹100 and ₫100,000"**.
   - Netting and settle-up suggestions happen **within each currency** — you can't
     net VND against INR.
   - A live **≈ INR** figure is shown in brackets next to every amount/total as an
     at-a-glance approximation **only**. It is never the settlement figure and is
     recomputed from the day's rate, so it may wiggle — that's fine, the real debt
     is the original-currency number.

3. **Settlements** — recorded in a chosen currency, clearing that currency's debt
   between two people (date, amount, currency, from→to, note). **Plus** an optional
   **"convert & settle"**: clear a foreign-currency debt by paying in another
   currency at a rate you enter — this is how the trip actually gets closed out at
   the end (e.g. pay ₹X to clear a ₫ debt at an agreed rate).

4. **Scope** — modelled as **multi-trip** from day one (even though Vietnam is the
   only trip now). Near-zero extra cost, reusable for the next trip.

5. **Stack** — mirror Hisaab: React 19 + Vite + **Tailwind v4** + `lucide-react` +
   `recharts`; **FastAPI + SQLite**; Caddy → port **8016**. Frontend is **built
   locally and shipped** (the VM is a shared 1 GB e2-micro; don't build on it).

## Data model

```
users          google_sub, email, name, avatar
trips          name, created_by, created_at            (base_currency only for the ≈INR hint)
trip_members   trip_id, user_id?, display_name, email, role, active
expenses       trip_id, desc, category, orig_amount, orig_currency,
               paid_by_member, spent_at, split_method,
               created_by, created/updated/deleted_at
expense_splits expense_id, member_id, share_type(equal|pct|exact|shares),
               share_value, computed_amount            (all in the expense's currency)
settlements    trip_id, from_member, to_member, amount, currency, settled_at, note,
               convert_to_currency?, convert_rate?      (for "convert & settle")
attachments    expense_id, filename, stored_path, mime, size, uploaded_by
fx_rates       date, base, quote, rate, source          (powers the ≈INR display only)
activity_log   trip_id, actor, action, entity, entity_id, detail   (trust / dispute audit)
```

## Balance engine

- For each **(member, currency)**: `net = Σ paid − Σ owed(splits) ± settlements`,
  all within that one currency.
- Pairwise "who owes whom" is grouped by currency; **debt-simplification runs per
  currency** (fewest transfers within each).
- `≈ INR = amount × live_rate` — display only, recomputed from `fx_rates`.

## Responsive (mobile-first, auto by screen size)

- **Mobile:** bottom nav, stacked expense cards, big quick-add button, per-person
  balance chips.
- **Desktop:** sidebar + multi-column, expense **table**, inline balances + a
  summary panel. Switch is automatic at a Tailwind breakpoint.

## Attachments

- PDF + images, **multiple per expense**. Server-side **mime validation** (not just
  extension), size cap + image compression, stored under
  `/opt/vietnamtrip/data/attachments/<trip>/<expense>/`, served via an
  **authenticated** endpoint, and **included in the backup**.

## Phases

1. **Foundation** — ✅ **DONE.** Scaffold on the Hisaab stack (React 19 + Vite +
   Tailwind v4 + lucide + recharts, JSX). Backend: FastAPI + **raw sqlite3** (mirrors
   Hisaab, no ORM — `db.py`), full schema for all 9 tables, Google sign-in + JWT +
   email allow-list (`auth.py`, ported from Hisaab), auth gate in `main.py`.
   Frontend: responsive app shell (desktop sidebar / mobile bottom-nav, auto by
   breakpoint), login screen. Verified locally (DB, health, auth gate on/off,
   responsive layouts, prod build). Dev: `backend` on :8016, `frontend` on :5173.
2. **Core split** — ✅ **DONE.** Trips (create/switch, multi-trip), members
   (invite by name/email, remove), add/edit/delete expenses with all four split
   methods (equal / % / exact / shares) and a live split preview, soft-delete +
   activity log. Per-currency **balance engine** (`balances.py`) with debt
   simplification per currency, and an FX helper (`fx.py`, live + cached + fallback)
   for the display-only ≈INR hint. Split math is exact integer-minor-unit
   (`money.py`). UI: Expenses / Balances / People views on the responsive shell.
   Verified end-to-end (INR/USD/VND netting, all split methods, guardrails) and
   in-browser on desktop + mobile; prod build compiles.
3. **Multi-currency UI** — ✅ **DONE.** Live FX-rates strip (global, with refresh),
   ≈INR on every expense card, and a trip summary card (total spent ≈INR, per-currency
   chips, category donut via recharts). Endpoints: `/api/fx/rates`, `/api/fx/refresh`,
   `/api/trips/{id}/summary`. Verified desktop + mobile; prod build compiles.
4. **Attachments** — ✅ **DONE.** Multiple PDF/image files per expense: server-side
   mime + extension validation, 10 MB/file cap, stored under
   `VN_DATA_DIR/attachments/<trip>/<expense>/` with uuid names, served via an
   authenticated blob endpoint (never a public URL). UI: an Attachments grid in the
   expense modal (image thumbnails, view, delete; files can be queued on a new
   expense and upload after it's created). Endpoints: list/upload/serve/delete under
   `/api/.../attachments` and `/api/attachments/{id}`. Verified end-to-end + in-browser.
5. **Settlements** — ✅ **DONE.** Record payments (from→to, amount, currency, date,
   note), with **convert & settle** (pay in one currency to clear a debt in another
   at a rate you enter; defaulted from live FX). Settle view: suggested transfers
   (from balances, one-tap prefill) + payment history with delete. Balance engine
   nets settlements per currency (and clears the converted-to currency on convert &
   settle). Endpoints: GET/POST/DELETE `/api/trips/{id}/settlements`. Verified
   end-to-end (same-currency + convert & settle + guardrails) and in-browser.
   _Minor polish left: settling a non-INR debt via its "Settle" button prefills the
   foreign amount; paying in INR then needs a manual amount change._

6. **(was 5) polish** — activity log (done), **PDF trip summary**, PWA.
6. **Deploy** — ✅ **LIVE** at https://vn.goyalakash.com (2026-12-09). App under
   systemd `vietnamtrip-api` (127.0.0.1:8016, EnvironmentFile `/opt/vietnamtrip/vn.env`),
   Caddy `vn` block now `reverse_proxy 127.0.0.1:8016` (was the static coming-soon),
   data at `/opt/vietnamtrip/data`, SPA served by FastAPI. Auth ON, reusing the Hisaab
   "Finance Dashboard" Google client (ID/secret copied into vn.env on the VM).
   Redeploy with `deploy\push-app.ps1`. **Owner must add the redirect URI**
   `https://vn.goyalakash.com/api/auth/google/callback` to that OAuth client for Google
   sign-in to complete. Search Console (Safe Browsing) still optional/pending.
   _Bug fixed during deploy: the SPA fetched gated endpoints before config loaded,
   401-looping when auth is on — `authed` now waits for config._

## Deferred (v2)

Receipt OCR (auto-extract amount), push/email notifications, multi-payer expenses.

## Open ops tasks (need the owner / GCP console)

- Add redirect URI `https://vn.goyalakash.com/api/auth/google/callback` to the
  **"Finance Dashboard"** OAuth client (project `claude-code-server-494209`), or
  spin a dedicated OAuth client for vn.
- Register **vn.goyalakash.com** in Google Search Console (Safe Browsing pre-empt —
  a new subdomain with a Google sign-in page tripped a "Deceptive site" flag on
  goyalakash.com before).
