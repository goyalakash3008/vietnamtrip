"""Currency config + split math — pure, no I/O (so it's easy to reason about/test).

Core principle of the app: debts are tracked in each expense's ORIGINAL currency.
This module never converts between currencies — it only divides one amount (in one
currency) among people, exactly, with integer minor-unit arithmetic so the parts
always sum back to the total (no floating-point drift, no lost paisa / dong).
"""

# Supported currencies. `decimals` drives rounding: VND has no minor unit.
CURRENCIES = {
    "INR": {"symbol": "₹",  "decimals": 2, "name": "Indian Rupee"},
    "USD": {"symbol": "$",  "decimals": 2, "name": "US Dollar"},
    "VND": {"symbol": "₫",  "decimals": 0, "name": "Vietnamese Dong"},
}
BASE_CURRENCY = "INR"   # the ≈ hint currency


def decimals_for(ccy: str) -> int:
    return CURRENCIES.get(ccy, {"decimals": 2})["decimals"]


def to_minor(amount: float, ccy: str) -> int:
    """Amount (major units) → integer minor units for exact arithmetic."""
    return round(float(amount) * (10 ** decimals_for(ccy)))


def to_major(minor: int, ccy: str) -> float:
    return minor / (10 ** decimals_for(ccy))


def _allocate(total_minor: int, weights: list[float]) -> list[int]:
    """Split total_minor across weights using the largest-remainder method, so the
    integer parts sum EXACTLY to total_minor. weights need not sum to anything."""
    tot_w = sum(weights)
    if tot_w <= 0:
        # Degenerate (all-zero weights) → fall back to equal.
        return _allocate(total_minor, [1] * len(weights))
    raw = [total_minor * w / tot_w for w in weights]
    floors = [int(x // 1) for x in raw]
    remainder = total_minor - sum(floors)
    # Hand the leftover minor units to the largest fractional parts first.
    order = sorted(range(len(weights)), key=lambda i: raw[i] - floors[i], reverse=True)
    for k in range(remainder):
        floors[order[k % len(order)]] += 1
    return floors


def compute_splits(amount: float, ccy: str, method: str, parts: list[dict]) -> list[dict]:
    """Divide `amount` (in `ccy`) among `parts` by `method`.

    parts: [{"member_id": int, "share_value": float|None}]
      - equal:  share_value ignored; split evenly
      - shares: share_value = number of shares (weights)
      - pct:    share_value = percentage (should total 100; normalised anyway)
      - exact:  share_value = exact amount each owes (must total `amount`)

    Returns [{"member_id", "share_type", "share_value", "computed_amount"}] with
    computed_amount summing EXACTLY to `amount`.
    """
    if not parts:
        return []
    total_minor = to_minor(amount, ccy)
    n = len(parts)

    if method == "equal":
        alloc = _allocate(total_minor, [1] * n)
        values = [None] * n
    elif method == "shares":
        weights = [max(0.0, float(p.get("share_value") or 0)) for p in parts]
        alloc = _allocate(total_minor, weights)
        values = weights
    elif method == "pct":
        weights = [max(0.0, float(p.get("share_value") or 0)) for p in parts]
        alloc = _allocate(total_minor, weights)   # normalised by largest-remainder
        values = weights
    elif method == "exact":
        alloc = [to_minor(p.get("share_value") or 0, ccy) for p in parts]
        values = [float(p.get("share_value") or 0) for p in parts]
        # Absorb any rounding gap on the largest part so the sum is exact.
        gap = total_minor - sum(alloc)
        if gap and alloc:
            alloc[max(range(n), key=lambda i: alloc[i])] += gap
    else:
        raise ValueError(f"unknown split method: {method}")

    return [
        {
            "member_id": parts[i]["member_id"],
            "share_type": method,
            "share_value": values[i],
            "computed_amount": to_major(alloc[i], ccy),
        }
        for i in range(n)
    ]


def validate_split_input(method: str, amount: float, ccy: str, parts: list[dict]) -> str | None:
    """Return an error string if the input is unusable, else None."""
    if method not in ("equal", "shares", "pct", "exact"):
        return f"Unknown split method '{method}'"
    if not parts:
        return "Pick at least one person to split with"
    if amount is None or float(amount) <= 0:
        return "Amount must be greater than zero"
    if ccy not in CURRENCIES:
        return f"Unsupported currency '{ccy}'"
    if method == "exact":
        s = sum(float(p.get("share_value") or 0) for p in parts)
        if to_minor(s, ccy) != to_minor(amount, ccy):
            return f"Exact amounts must add up to {amount} {ccy} (they total {round(s, 2)})"
    if method == "pct":
        s = sum(float(p.get("share_value") or 0) for p in parts)
        if abs(s - 100.0) > 0.01:
            return f"Percentages must add up to 100 (they total {round(s, 2)})"
    if method == "shares":
        if sum(float(p.get("share_value") or 0) for p in parts) <= 0:
            return "Shares must add up to more than zero"
    return None
