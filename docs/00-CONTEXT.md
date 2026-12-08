# 00 — Context

## What this is

A small **Splitwise-style group expense splitter** for a crew travelling together
to **Vietnam (2026)**. Everyone logs shared expenses (meals, cabs, the Ha Long
cruise, hotels), the app splits them (equally / by shares / exact amounts) and
shows who owes whom, minimised to the fewest transfers to settle up.

Lives at **https://vn.goyalakash.com**.

## Status (2026-12-08)

- **Infra set up**: domain → VM → repo wired; a static **coming-soon page** is
  live at https://vn.goyalakash.com (served by Caddy on the shared GCP VM).
- The real expense-splitting app (React SPA + FastAPI) is **scaffolded only**
  (`frontend/`, `backend/`) and **not built yet** — that's the next phase.

## Why it shares the hisaab VM

The owner already runs the **hisaab** finance dashboard on a GCP VM behind
Cloudflare, with **Caddy** as the reverse proxy and a wildcard Cloudflare Origin
cert for `*.goyalakash.com`. Adding `vn` as another Caddy site on the same box is
near-zero marginal cost and reuses the existing TLS + DNS setup. See
[01-INFRASTRUCTURE.md](01-INFRASTRUCTURE.md).

## Relationship to hisaab

Separate app, separate repo (`goyalakash3008/vietnamtrip`), separate port and
paths. It **coexists** with hisaab/finance/atlas on the VM and must not disturb
them — the only shared things are the box, Caddy, and the wildcard cert.
