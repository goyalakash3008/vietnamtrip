"""Per-currency balance engine.

The app's core rule: debts live in each expense's ORIGINAL currency and are netted
WITHIN that currency — VND is never netted against INR. So a member's balance is a
map {currency: net}, and "who owes whom" is simplified per currency (fewest transfers
in each). A live ≈INR figure is attached for display only.
"""
from collections import defaultdict

from db import get_conn
from money import to_minor, to_major
import fx


def _simplify(net_minor: dict) -> list[tuple]:
    """net_minor: {member_id: int} within ONE currency (+ve = is owed, -ve = owes).
    Returns [(from_member_id, to_member_id, amount_minor)] minimising transfers."""
    creditors = sorted([[m, v] for m, v in net_minor.items() if v > 0], key=lambda x: -x[1])
    debtors   = sorted([[m, -v] for m, v in net_minor.items() if v < 0], key=lambda x: -x[1])
    out = []
    i = j = 0
    while i < len(debtors) and j < len(creditors):
        d, c = debtors[i], creditors[j]
        x = min(d[1], c[1])
        if x > 0:
            out.append((d[0], c[0], x))          # debtor pays creditor
        d[1] -= x; c[1] -= x
        if d[1] == 0: i += 1
        if c[1] == 0: j += 1
    return out


def compute_balances(trip_id: int) -> dict:
    conn = get_conn()
    trip = conn.execute("SELECT * FROM trips WHERE id=?", (trip_id,)).fetchone()
    members = conn.execute(
        "SELECT * FROM trip_members WHERE trip_id=? ORDER BY id", (trip_id,)).fetchall()
    expenses = conn.execute(
        "SELECT * FROM expenses WHERE trip_id=? AND deleted_at IS NULL", (trip_id,)).fetchall()
    exp_ids = [e["id"] for e in expenses]
    splits = []
    if exp_ids:
        q = f"SELECT * FROM expense_splits WHERE expense_id IN ({','.join('?' * len(exp_ids))})"
        splits = conn.execute(q, exp_ids).fetchall()
    settlements = conn.execute(
        "SELECT * FROM settlements WHERE trip_id=? AND deleted_at IS NULL", (trip_id,)).fetchall()
    conn.close()

    names = {m["id"]: m["display_name"] for m in members}
    exp_ccy = {e["id"]: e["orig_currency"] for e in expenses}

    # net[currency][member_id] = minor units (+ve owed to them, -ve they owe)
    net = defaultdict(lambda: defaultdict(int))

    for e in expenses:
        ccy = e["orig_currency"]
        net[ccy][e["paid_by_member_id"]] += to_minor(e["orig_amount"], ccy)
    for s in splits:
        ccy = exp_ccy.get(s["expense_id"])
        if ccy:
            net[ccy][s["member_id"]] -= to_minor(s["computed_amount"], ccy)

    # Settlements: from_member pays to_member → from's debt shrinks (+), to's credit shrinks (-).
    # Convert & settle: the money moves in `currency`, but it CLEARS a debt in
    # `convert_to_currency` (amount × convert_rate of it). The paid currency itself
    # creates no new debt — it's an agreed cross-currency closeout.
    for s in settlements:
        if s["convert_to_currency"] and s["convert_rate"]:
            ccy = s["convert_to_currency"]
            cleared = s["amount"] * s["convert_rate"]
        else:
            ccy = s["currency"]
            cleared = s["amount"]
        net[ccy][s["from_member_id"]] += to_minor(cleared, ccy)
        net[ccy][s["to_member_id"]]   -= to_minor(cleared, ccy)

    rates = fx.inr_per_unit()
    currencies = sorted(net.keys())

    # Per-member balances by currency (major units), with a ≈base total.
    per_member = []
    for m in members:
        mid = m["id"]
        bal = {}
        approx = 0.0
        for ccy in currencies:
            v = net[ccy].get(mid, 0)
            if v != 0:
                major = to_major(v, ccy)
                bal[ccy] = major
                approx += major * rates.get(ccy, 0.0)
        # Non-splitting members (Avni, the Assistant) stay out of balances unless they
        # still carry a non-zero balance from before they were switched off.
        if not m["in_splits"] and not bal:
            continue
        per_member.append({
            "member_id": mid,
            "display_name": m["display_name"],
            "balances": bal,                       # {ccy: net}
            "approx_base": round(approx, 2),
        })

    # Simplified "who owes whom", per currency.
    owes = []
    for ccy in currencies:
        for frm, to, amt_minor in _simplify(net[ccy]):
            amt = to_major(amt_minor, ccy)
            owes.append({
                "from_member_id": frm, "from_name": names.get(frm),
                "to_member_id": to, "to_name": names.get(to),
                "currency": ccy, "amount": amt,
                "approx_base": round(amt * rates.get(ccy, 0.0), 2),
            })

    return {
        "trip_id": trip_id,
        "base": "INR",
        "currencies": currencies,
        "rates": {c: rates.get(c) for c in currencies},
        "members": per_member,
        "owes": owes,
    }
