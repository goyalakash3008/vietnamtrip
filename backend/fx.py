"""FX rates — for the ≈base (INR) DISPLAY HINT ONLY. Never used in settlement math.

Rates are fetched once a day from a free, keyless endpoint and cached in the
fx_rates table. If the fetch fails (offline / blocked), we fall back to rough
constants so the ≈INR hint still renders — it's only indicative.
"""
import datetime

import httpx

from db import get_conn
from money import CURRENCIES, BASE_CURRENCY

# Rough fallbacks (1 unit of CCY = N INR). Only used if the live fetch fails.
_FALLBACK_INR_PER = {"INR": 1.0, "USD": 84.0, "VND": 0.0033}


def _today() -> str:
    return datetime.date.today().isoformat()


def _cached_rates(date: str) -> dict:
    conn = get_conn()
    rows = conn.execute(
        "SELECT quote, rate FROM fx_rates WHERE date=? AND base=?",
        (date, BASE_CURRENCY)).fetchall()
    conn.close()
    # Stored as 1 BASE = rate QUOTE; we want INR-per-unit = 1/rate.
    return {r["quote"]: (1.0 / r["rate"]) for r in rows if r["rate"]}


def _store_rates(date: str, quote_per_base: dict):
    conn = get_conn()
    for quote, rate in quote_per_base.items():
        conn.execute(
            "INSERT OR REPLACE INTO fx_rates (date, base, quote, rate, source) VALUES (?,?,?,?,?)",
            (date, BASE_CURRENCY, quote, rate, "open.er-api.com"))
    conn.commit()
    conn.close()


def _fetch_live() -> dict | None:
    """Return {quote: units_per_1_INR} for our currencies, or None on failure."""
    try:
        r = httpx.get(f"https://open.er-api.com/v6/latest/{BASE_CURRENCY}", timeout=6)
        r.raise_for_status()
        rates = r.json().get("rates") or {}
        out = {c: float(rates[c]) for c in CURRENCIES if c in rates and rates[c]}
        return out or None
    except Exception:
        return None


def inr_per_unit(force_refresh: bool = False) -> dict:
    """Map {currency: how many INR 1 unit is worth}. Cached per day; safe offline."""
    date = _today()
    if not force_refresh:
        cached = _cached_rates(date)
        if cached:
            return {**_FALLBACK_INR_PER, **cached}
    live = _fetch_live()
    if live:
        _store_rates(date, live)              # live = quote-per-base (per 1 INR)
        return {**_FALLBACK_INR_PER, **{c: 1.0 / v for c, v in live.items() if v}}
    return dict(_FALLBACK_INR_PER)


def to_base(amount: float, ccy: str, rates: dict | None = None) -> float:
    """Convert an amount in `ccy` to the base currency (INR), for display only."""
    rates = rates or inr_per_unit()
    return float(amount) * rates.get(ccy, 0.0)
