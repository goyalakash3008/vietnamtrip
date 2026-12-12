"""Trip-scoped API: trips, members, expenses (with split computation) and balances.

Mounted under /api. Access is enforced by the global gate in main.py (a valid token
for every /api/* when AUTH_ENABLED). In open dev mode there's no request.state.user,
so we act as the seeded owner. Per-trip membership is checked for writes.
"""
import datetime
import json
import os
import uuid
from collections import defaultdict

from fastapi import APIRouter, HTTPException, Request, UploadFile, File, Form
from fastapi.responses import FileResponse

import auth as _auth
from db import get_conn, ATTACH_DIR, DOC_DIR, DATA_DIR
import money
import balances as _balances
import fx

# Attachments: PDFs + images only, capped per file.
ALLOWED_MIME = {
    "application/pdf", "image/jpeg", "image/png", "image/webp",
    "image/gif", "image/heic", "image/heif",
}
ALLOWED_EXT = {".pdf", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif"}
MAX_ATTACH_BYTES = 10 * 1024 * 1024   # 10 MB / file

DOC_TYPES = ["Flight ticket", "Visa", "Passport", "Hotel voucher",
             "Attraction ticket", "Transport", "Insurance", "ID", "Other"]


def _fsync_dir(path: str) -> None:
    """Flush a directory entry to disk so a new file survives an unclean crash."""
    try:
        fd = os.open(path, os.O_RDONLY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
    except OSError:
        pass


async def _store_upload(f: UploadFile, dest_dir: str) -> dict:
    """Validate (PDF/image, <=10MB) and stream a file to dest_dir. Returns metadata."""
    ext = os.path.splitext(f.filename or "")[1].lower()
    mime = (f.content_type or "").lower()
    if mime not in ALLOWED_MIME and ext not in ALLOWED_EXT:
        raise HTTPException(400, f"'{f.filename}' is not a PDF or image")
    os.makedirs(dest_dir, exist_ok=True)
    stored = uuid.uuid4().hex + (ext if ext in ALLOWED_EXT else "")
    abs_path = os.path.join(dest_dir, stored)
    size = 0
    with open(abs_path, "wb") as w:
        while True:
            chunk = await f.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_ATTACH_BYTES:
                w.close(); os.remove(abs_path)
                raise HTTPException(400, f"'{f.filename}' is larger than 10 MB")
            w.write(chunk)
        w.flush(); os.fsync(w.fileno())
    _fsync_dir(dest_dir)
    return {"filename": f.filename or stored, "abs": abs_path,
            "mime": mime or "application/octet-stream", "size": size}

router = APIRouter()


# ── helpers ────────────────────────────────────────────────────────────────────
def _acting_user(request: Request) -> dict:
    """The signed-in user, or (in open dev mode) the seeded owner."""
    u = getattr(request.state, "user", None)
    if u:
        return u
    conn = get_conn()
    r = conn.execute("SELECT * FROM users WHERE email=?", (_auth.OWNER_EMAIL,)).fetchone()
    conn.close()
    if not r:
        raise HTTPException(401, "Not authenticated")
    return dict(r)


def _now() -> str:
    return datetime.datetime.utcnow().isoformat(timespec="seconds")


def _log(conn, trip_id, user, action, entity, entity_id, detail=None):
    conn.execute(
        "INSERT INTO activity_log (trip_id, actor_user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?,?)",
        (trip_id, user.get("id"), action, entity, entity_id, json.dumps(detail) if detail else None))


def _trip_or_404(conn, trip_id):
    t = conn.execute("SELECT * FROM trips WHERE id=?", (trip_id,)).fetchone()
    if not t:
        conn.close(); raise HTTPException(404, "Trip not found")
    return dict(t)


def _require_member(conn, trip_id, user):
    """Owner (app role) may touch any trip; otherwise the user must be a trip member."""
    if user.get("role") == "owner":
        return
    r = conn.execute("SELECT 1 FROM trip_members WHERE trip_id=? AND user_id=? AND active=1",
                     (trip_id, user.get("id"))).fetchone()
    if not r:
        conn.close(); raise HTTPException(403, "You're not a member of this trip")


def _members(conn, trip_id):
    return [dict(r) for r in conn.execute(
        "SELECT * FROM trip_members WHERE trip_id=? ORDER BY id", (trip_id,)).fetchall()]


def _is_trip_owner(conn, trip_id, user) -> bool:
    """May this user manage people on this trip? True for an app-level owner (global
    admin, kept as a backstop) or a member whose trip role is 'owner'."""
    if user.get("role") == "owner":
        return True
    r = conn.execute(
        "SELECT 1 FROM trip_members WHERE trip_id=? AND user_id=? AND role='owner' AND active=1",
        (trip_id, user.get("id"))).fetchone()
    return r is not None


def _require_trip_owner(conn, trip_id, user, verb="manage people"):
    if not _is_trip_owner(conn, trip_id, user):
        conn.close(); raise HTTPException(403, f"Only the trip owner can {verb}")


def _owner_count(conn, trip_id) -> int:
    return conn.execute(
        "SELECT COUNT(*) FROM trip_members WHERE trip_id=? AND role='owner' AND active=1",
        (trip_id,)).fetchone()[0]


def _expense_out(conn, e) -> dict:
    d = dict(e)
    d["splits"] = [dict(r) for r in conn.execute(
        "SELECT member_id, share_type, share_value, computed_amount FROM expense_splits WHERE expense_id=?",
        (e["id"],)).fetchall()]
    d["attachment_count"] = conn.execute(
        "SELECT COUNT(*) FROM attachments WHERE expense_id=?", (e["id"],)).fetchone()[0]
    # Who added it: created_by is a user id — prefer their trip-member name, else their user name.
    name = None
    if e["created_by"]:
        r = conn.execute("SELECT display_name FROM trip_members WHERE trip_id=? AND user_id=?",
                         (e["trip_id"], e["created_by"])).fetchone()
        if r:
            name = r["display_name"]
        else:
            u = conn.execute("SELECT name FROM users WHERE id=?", (e["created_by"],)).fetchone()
            name = u["name"] if u else None
    d["created_by_name"] = name
    return d


# ── static config ───────────────────────────────────────────────────────────────
@router.get("/currencies")
def currencies():
    return {"base": money.BASE_CURRENCY, "currencies": money.CURRENCIES}


# ── FX (display-only ≈base rates) ─────────────────────────────────────────────────
@router.get("/fx/rates")
def fx_rates():
    return {"base": money.BASE_CURRENCY, "inr_per_unit": fx.inr_per_unit(),
            "date": datetime.date.today().isoformat()}


@router.post("/fx/refresh")
def fx_refresh(request: Request):
    _acting_user(request)
    return {"base": money.BASE_CURRENCY, "inr_per_unit": fx.inr_per_unit(force_refresh=True),
            "date": datetime.date.today().isoformat()}


# ── trips ────────────────────────────────────────────────────────────────────────
@router.post("/trips")
def create_trip(body: dict, request: Request):
    user = _acting_user(request)
    name = (body.get("name") or "").strip()
    if not name:
        raise HTTPException(400, "A trip name is required")
    base = body.get("base_currency") if body.get("base_currency") in money.CURRENCIES else "INR"
    conn = get_conn()
    cur = conn.execute("INSERT INTO trips (name, base_currency, created_by) VALUES (?,?,?)",
                       (name, base, user["id"]))
    trip_id = cur.lastrowid
    # Creator becomes the first member (trip owner).
    conn.execute(
        "INSERT INTO trip_members (trip_id, user_id, display_name, email, role) VALUES (?,?,?,?,?)",
        (trip_id, user["id"], user.get("name") or user.get("email") or "Me", user.get("email"), "owner"))
    _log(conn, trip_id, user, "create", "trip", trip_id, {"name": name})
    conn.commit(); conn.close()
    return {"id": trip_id, "name": name, "base_currency": base}


@router.get("/trips/{trip_id}")
def get_trip(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    trip = _trip_or_404(conn, trip_id)
    trip["members"] = _members(conn, trip_id)
    conn.close()
    return trip


@router.patch("/trips/{trip_id}")
def update_trip(trip_id: int, body: dict, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    name = (body.get("name") or "").strip()
    if name:
        conn.execute("UPDATE trips SET name=? WHERE id=?", (name, trip_id))
    if "archived" in body:
        conn.execute("UPDATE trips SET archived=? WHERE id=?", (1 if body["archived"] else 0, trip_id))
    _log(conn, trip_id, user, "update", "trip", trip_id, body)
    conn.commit(); conn.close()
    return {"ok": True}


# ── members ──────────────────────────────────────────────────────────────────────
@router.post("/trips/{trip_id}/members")
def add_member(trip_id: int, body: dict, request: Request):
    """Add a trip member. Two sign-in modes (name is always required):
      - email:  display_name + email  → Google sign-in (links by email)
      - login:  display_name + username + password → password sign-in
    Omit both for a split-only member who can't sign in."""
    user = _acting_user(request)
    name = (body.get("display_name") or "").strip()
    if not name:
        raise HTTPException(400, "A name is required")
    username = (body.get("username") or "").strip().lower() or None
    password = body.get("password") or None
    email = (body.get("email") or "").strip().lower() or None
    role = "owner" if body.get("role") == "owner" else "member"
    in_splits = 0 if body.get("in_splits") is False else 1
    is_traveller = 0 if body.get("is_traveller") is False else 1

    conn = get_conn()
    _trip_or_404(conn, trip_id)
    _require_trip_owner(conn, trip_id, user, "add people")
    linked_user_id = None

    if username or password:
        if not username or not password:
            conn.close(); raise HTTPException(400, "Both a username and a password are required")
        if conn.execute("SELECT 1 FROM users WHERE LOWER(username)=?", (username,)).fetchone():
            conn.close(); raise HTTPException(400, "That username is already taken")
        email = f"{username}@vn.local"
        if conn.execute("SELECT 1 FROM trip_members WHERE trip_id=? AND email=?", (trip_id, email)).fetchone():
            conn.close(); raise HTTPException(400, "That username is already in this trip")
        conn.execute(
            "INSERT INTO users (email, name, role, active, username, password_hash, pw_enc) VALUES (?,?,?,1,?,?,?)",
            (email, name, "member", username, _auth.hash_password(password), _auth.encrypt_secret(password)))
        row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        linked_user_id = row["id"] if row else None
    elif email:
        if conn.execute("SELECT 1 FROM trip_members WHERE trip_id=? AND email=?", (trip_id, email)).fetchone():
            conn.close(); raise HTTPException(400, "Someone with that email is already in this trip")
        conn.execute("INSERT OR IGNORE INTO users (email, name, role, active) VALUES (?,?,?,1)",
                     (email, name, "member"))
        row = conn.execute("SELECT id FROM users WHERE email=?", (email,)).fetchone()
        linked_user_id = row["id"] if row else None

    cur = conn.execute(
        "INSERT INTO trip_members (trip_id, user_id, display_name, email, role, in_splits, is_traveller) "
        "VALUES (?,?,?,?,?,?,?)",
        (trip_id, linked_user_id, name, email, role, in_splits, is_traveller))
    mid = cur.lastrowid
    _log(conn, trip_id, user, "create", "member", mid,
         {"name": name, "mode": "login" if username else ("email" if email else "none")})
    conn.commit(); conn.close()
    return {"id": mid}


@router.patch("/trips/{trip_id}/members/{mid}")
def update_member(trip_id: int, mid: int, body: dict, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    _require_trip_owner(conn, trip_id, user, "edit people")
    m = conn.execute("SELECT * FROM trip_members WHERE id=? AND trip_id=?", (mid, trip_id)).fetchone()
    if not m:
        conn.close(); raise HTTPException(404, "Member not found")
    name = (body.get("display_name") or m["display_name"]).strip()
    is_pw = (m["email"] or "").endswith("@vn.local")
    uid = m["user_id"]
    new_email = m["email"]

    if is_pw:
        new_username = (body.get("username") or "").strip().lower()
        new_password = body.get("password")
        cur_username = (m["email"] or "").replace("@vn.local", "")
        if new_username and new_username != cur_username:
            if conn.execute("SELECT 1 FROM users WHERE LOWER(username)=? AND id<>?",
                            (new_username, uid or -1)).fetchone():
                conn.close(); raise HTTPException(400, "That username is already taken")
            new_email = f"{new_username}@vn.local"
        if uid:
            sets, vals = ["name=?"], [name]
            if new_email != m["email"]:
                sets += ["username=?", "email=?"]; vals += [new_username, new_email]
            if new_password:
                sets += ["password_hash=?", "pw_enc=?"]
                vals += [_auth.hash_password(new_password), _auth.encrypt_secret(new_password)]
            vals.append(uid)
            conn.execute(f"UPDATE users SET {', '.join(sets)} WHERE id=?", vals)
    else:
        em = (body.get("email") or "").strip().lower() or None
        if em and em != m["email"] and conn.execute(
                "SELECT 1 FROM trip_members WHERE trip_id=? AND email=? AND id<>?", (trip_id, em, mid)).fetchone():
            conn.close(); raise HTTPException(400, "Someone with that email is already in this trip")
        new_email = em
        uid = None
        if em:
            conn.execute("INSERT OR IGNORE INTO users (email, name, role, active) VALUES (?,?,?,1)", (em, name, "member"))
            row = conn.execute("SELECT id FROM users WHERE email=?", (em,)).fetchone()
            if row:
                uid = row["id"]
                conn.execute("UPDATE users SET name=? WHERE id=?", (name, uid))

    active = 1 if body.get("active", m["active"]) else 0
    role = ("owner" if body.get("role") == "owner" else "member") if "role" in body else m["role"]
    in_splits = (0 if body.get("in_splits") is False else 1) if "in_splits" in body else m["in_splits"]
    is_traveller = (0 if body.get("is_traveller") is False else 1) if "is_traveller" in body else m["is_traveller"]

    # Never leave a trip without an owner: block demoting/deactivating the last one.
    was_owner = m["role"] == "owner" and m["active"]
    still_owner = role == "owner" and active
    if was_owner and not still_owner and _owner_count(conn, trip_id) <= 1:
        conn.close(); raise HTTPException(400, "A trip needs at least one owner — make someone else an owner first.")

    conn.execute(
        "UPDATE trip_members SET display_name=?, email=?, user_id=?, active=?, role=?, in_splits=?, is_traveller=? WHERE id=?",
        (name, new_email, uid, active, role, in_splits, is_traveller, mid))
    _log(conn, trip_id, user, "update", "member", mid, {"name": name})
    conn.commit(); conn.close()
    return {"ok": True}


@router.get("/trips/{trip_id}/members/{mid}/password")
def reveal_member_password(trip_id: int, mid: int, request: Request):
    """Owner-only: reveal a password member's current password (decrypted at rest).
    Returns {password: null, stored: false} for members created before the
    encrypted copy existed — the owner can reset to set a viewable password."""
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    _require_trip_owner(conn, trip_id, user, "view passwords")
    m = conn.execute("SELECT * FROM trip_members WHERE id=? AND trip_id=?", (mid, trip_id)).fetchone()
    if not m:
        conn.close(); raise HTTPException(404, "Member not found")
    if not (m["email"] or "").endswith("@vn.local") or not m["user_id"]:
        conn.close(); raise HTTPException(400, "This member has no password login")
    row = conn.execute("SELECT pw_enc FROM users WHERE id=?", (m["user_id"],)).fetchone()
    conn.close()
    pw = _auth.decrypt_secret(row["pw_enc"]) if row else None
    return {"password": pw, "stored": pw is not None}


@router.delete("/trips/{trip_id}/members/{mid}")
def delete_member(trip_id: int, mid: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    _require_trip_owner(conn, trip_id, user, "remove people")
    # Block removal if the member is tied to any expense or settlement.
    used = conn.execute(
        """SELECT
             (SELECT COUNT(*) FROM expenses WHERE paid_by_member_id=? AND deleted_at IS NULL)
           + (SELECT COUNT(*) FROM expense_splits s JOIN expenses e ON e.id=s.expense_id
                WHERE s.member_id=? AND e.deleted_at IS NULL)
           + (SELECT COUNT(*) FROM settlements WHERE (from_member_id=? OR to_member_id=?) AND deleted_at IS NULL)
        """, (mid, mid, mid, mid)).fetchone()[0]
    if used:
        conn.close()
        raise HTTPException(400, "This person is part of existing expenses — remove or reassign those first.")
    conn.execute("DELETE FROM trip_members WHERE id=? AND trip_id=?", (mid, trip_id))
    _log(conn, trip_id, user, "delete", "member", mid)
    conn.commit(); conn.close()
    return {"ok": True}


# ── expenses ─────────────────────────────────────────────────────────────────────
@router.get("/trips/{trip_id}/expenses")
def list_expenses(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    rows = conn.execute(
        "SELECT * FROM expenses WHERE trip_id=? AND deleted_at IS NULL ORDER BY spent_at DESC, id DESC",
        (trip_id,)).fetchall()
    out = [_expense_out(conn, e) for e in rows]
    conn.close()
    return out


def _validate_and_build_splits(body, amount, ccy):
    method = body.get("split_method") or "equal"
    parts = body.get("splits") or []
    # Normalise: [{member_id, share_value?}]
    parts = [{"member_id": int(p["member_id"]), "share_value": p.get("share_value")} for p in parts]
    err = money.validate_split_input(method, amount, ccy, parts)
    if err:
        raise HTTPException(400, err)
    return method, money.compute_splits(amount, ccy, method, parts)


@router.post("/trips/{trip_id}/expenses")
def create_expense(trip_id: int, body: dict, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    try:
        amount = float(body.get("orig_amount"))
    except (TypeError, ValueError):
        conn.close(); raise HTTPException(400, "A valid amount is required")
    ccy = body.get("orig_currency") or "INR"
    paid_by = body.get("paid_by_member_id")
    if not paid_by:
        conn.close(); raise HTTPException(400, "Choose who paid")
    method, splits = _validate_and_build_splits(body, amount, ccy)
    cur = conn.execute(
        """INSERT INTO expenses
           (trip_id, description, category, orig_amount, orig_currency, paid_by_member_id,
            spent_at, split_method, created_by, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (trip_id, (body.get("description") or "").strip(), body.get("category") or "General",
         amount, ccy, int(paid_by), body.get("spent_at") or datetime.date.today().isoformat(),
         method, user["id"], _now()))
    eid = cur.lastrowid
    for s in splits:
        conn.execute(
            "INSERT INTO expense_splits (expense_id, member_id, share_type, share_value, computed_amount) VALUES (?,?,?,?,?)",
            (eid, s["member_id"], s["share_type"], s["share_value"], s["computed_amount"]))
    _log(conn, trip_id, user, "create", "expense", eid,
         {"amount": amount, "currency": ccy, "desc": body.get("description")})
    conn.commit()
    e = conn.execute("SELECT * FROM expenses WHERE id=?", (eid,)).fetchone()
    out = _expense_out(conn, e)
    conn.close()
    return out


@router.patch("/trips/{trip_id}/expenses/{eid}")
def update_expense(trip_id: int, eid: int, body: dict, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    e = conn.execute("SELECT * FROM expenses WHERE id=? AND trip_id=? AND deleted_at IS NULL",
                     (eid, trip_id)).fetchone()
    if not e:
        conn.close(); raise HTTPException(404, "Expense not found")
    amount = float(body.get("orig_amount", e["orig_amount"]))
    ccy = body.get("orig_currency") or e["orig_currency"]
    paid_by = int(body.get("paid_by_member_id") or e["paid_by_member_id"])
    # Recompute splits if any split input is supplied, else keep existing.
    if "splits" in body or "split_method" in body:
        method, splits = _validate_and_build_splits(
            {"split_method": body.get("split_method") or e["split_method"], "splits": body.get("splits")},
            amount, ccy)
        conn.execute("DELETE FROM expense_splits WHERE expense_id=?", (eid,))
        for s in splits:
            conn.execute(
                "INSERT INTO expense_splits (expense_id, member_id, share_type, share_value, computed_amount) VALUES (?,?,?,?,?)",
                (eid, s["member_id"], s["share_type"], s["share_value"], s["computed_amount"]))
    else:
        method = e["split_method"]
    conn.execute(
        """UPDATE expenses SET description=?, category=?, orig_amount=?, orig_currency=?,
           paid_by_member_id=?, spent_at=?, split_method=?, updated_at=? WHERE id=?""",
        (body.get("description", e["description"]), body.get("category", e["category"]),
         amount, ccy, paid_by, body.get("spent_at", e["spent_at"]), method, _now(), eid))
    _log(conn, trip_id, user, "update", "expense", eid, body)
    conn.commit()
    row = conn.execute("SELECT * FROM expenses WHERE id=?", (eid,)).fetchone()
    out = _expense_out(conn, row)
    conn.close()
    return out


@router.delete("/trips/{trip_id}/expenses/{eid}")
def delete_expense(trip_id: int, eid: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    e = conn.execute("SELECT description, orig_amount, orig_currency FROM expenses WHERE id=? AND trip_id=? AND deleted_at IS NULL",
                     (eid, trip_id)).fetchone()
    if not e:
        conn.close(); raise HTTPException(404, "Expense not found")
    conn.execute("UPDATE expenses SET deleted_at=? WHERE id=?", (_now(), eid))
    _log(conn, trip_id, user, "delete", "expense", eid,
         {"desc": e["description"], "amount": e["orig_amount"], "currency": e["orig_currency"]})
    conn.commit(); conn.close()
    return {"ok": True}


# ── settlements ────────────────────────────────────────────────────────────────────
@router.get("/trips/{trip_id}/settlements")
def list_settlements(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    names = {m["id"]: m["display_name"] for m in _members(conn, trip_id)}
    rows = conn.execute(
        "SELECT * FROM settlements WHERE trip_id=? AND deleted_at IS NULL ORDER BY settled_at DESC, id DESC",
        (trip_id,)).fetchall()
    conn.close()
    out = []
    for r in rows:
        d = dict(r)
        d["from_name"] = names.get(r["from_member_id"])
        d["to_name"] = names.get(r["to_member_id"])
        out.append(d)
    return out


@router.post("/trips/{trip_id}/settlements")
def add_settlement(trip_id: int, body: dict, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    try:
        amount = float(body.get("amount"))
    except (TypeError, ValueError):
        conn.close(); raise HTTPException(400, "A valid amount is required")
    if amount <= 0:
        conn.close(); raise HTTPException(400, "Amount must be greater than zero")
    frm, to = body.get("from_member_id"), body.get("to_member_id")
    if not frm or not to or frm == to:
        conn.close(); raise HTTPException(400, "Pick two different people")
    ccy = body.get("currency") or "INR"
    if ccy not in money.CURRENCIES:
        conn.close(); raise HTTPException(400, f"Unsupported currency '{ccy}'")
    conv_ccy = body.get("convert_to_currency") or None
    conv_rate = body.get("convert_rate")
    if conv_ccy:
        if conv_ccy not in money.CURRENCIES:
            conn.close(); raise HTTPException(400, f"Unsupported currency '{conv_ccy}'")
        try:
            conv_rate = float(conv_rate)
            if conv_rate <= 0:
                raise ValueError
        except (TypeError, ValueError):
            conn.close(); raise HTTPException(400, "Enter the conversion rate for convert & settle")
    else:
        conv_rate = None
    cur = conn.execute(
        """INSERT INTO settlements
           (trip_id, from_member_id, to_member_id, amount, currency, settled_at, note,
            convert_to_currency, convert_rate, created_by, created_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
        (trip_id, int(frm), int(to), amount, ccy,
         body.get("settled_at") or datetime.date.today().isoformat(),
         (body.get("note") or "").strip() or None, conv_ccy, conv_rate, user["id"], _now()))
    sid = cur.lastrowid
    _log(conn, trip_id, user, "settle", "settlement", sid,
         {"from": frm, "to": to, "amount": amount, "currency": ccy, "convert_to": conv_ccy})
    conn.commit(); conn.close()
    return {"id": sid}


@router.delete("/trips/{trip_id}/settlements/{sid}")
def delete_settlement(trip_id: int, sid: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    r = conn.execute("SELECT from_member_id, to_member_id, amount, currency FROM settlements WHERE id=? AND trip_id=? AND deleted_at IS NULL",
                     (sid, trip_id)).fetchone()
    if not r:
        conn.close(); raise HTTPException(404, "Settlement not found")
    conn.execute("UPDATE settlements SET deleted_at=? WHERE id=?", (_now(), sid))
    _log(conn, trip_id, user, "delete", "settlement", sid,
         {"from": r["from_member_id"], "to": r["to_member_id"], "amount": r["amount"], "currency": r["currency"]})
    conn.commit(); conn.close()
    return {"ok": True}


# ── activity feed (recent expense / settlement / document changes) ─────────────────
@router.get("/trips/{trip_id}/activity")
def list_activity(trip_id: int, request: Request, limit: int = 200):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    # Resolve the actor's user id -> this trip's member name (fall back to the user name).
    mnames = {m["user_id"]: m["display_name"] for m in _members(conn, trip_id) if m["user_id"]}
    rows = conn.execute(
        """SELECT * FROM activity_log
           WHERE trip_id=? AND entity IN ('expense','settlement','document')
           ORDER BY id DESC LIMIT ?""",
        (trip_id, max(1, min(limit, 500)))).fetchall()
    out = []
    for r in rows:
        uid = r["actor_user_id"]
        actor = mnames.get(uid)
        if not actor and uid:
            u = conn.execute("SELECT name FROM users WHERE id=?", (uid,)).fetchone()
            actor = u["name"] if u else None
        try:
            detail = json.loads(r["detail"]) if r["detail"] else {}
        except Exception:
            detail = {}
        out.append({
            "id": r["id"], "action": r["action"], "entity": r["entity"],
            "entity_id": r["entity_id"], "actor": actor or "Someone",
            "detail": detail, "created_at": r["created_at"],
        })
    conn.close()
    return out


# ── balances ─────────────────────────────────────────────────────────────────────
@router.get("/trips/{trip_id}/balances")
def trip_balances(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    conn.close()
    return _balances.compute_balances(trip_id)


# ── summary (totals + ≈base, by currency and by category) ─────────────────────────
@router.get("/trips/{trip_id}/summary")
def trip_summary(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    rows = conn.execute(
        "SELECT category, orig_currency, orig_amount FROM expenses WHERE trip_id=? AND deleted_at IS NULL",
        (trip_id,)).fetchall()
    conn.close()

    rates = fx.inr_per_unit()
    tot_ccy = defaultdict(float)
    by_cat = defaultdict(lambda: defaultdict(float))
    for e in rows:
        tot_ccy[e["orig_currency"]] += e["orig_amount"]
        by_cat[e["category"]][e["orig_currency"]] += e["orig_amount"]

    totals = [{"currency": c, "total": t, "approx_base": round(t * rates.get(c, 0.0), 2)}
              for c, t in sorted(tot_ccy.items())]
    approx_total = round(sum(t["approx_base"] for t in totals), 2)

    categories = []
    for cat, m in by_cat.items():
        ab = round(sum(v * rates.get(k, 0.0) for k, v in m.items()), 2)
        categories.append({"category": cat, "approx_base": ab,
                           "by_currency": {k: round(v, 4) for k, v in m.items()}})
    categories.sort(key=lambda x: -x["approx_base"])

    return {
        "currencies": sorted(tot_ccy.keys()),
        "rates": {c: rates.get(c) for c in tot_ccy},
        "totals": totals,
        "approx_base_total": approx_total,
        "by_category": categories,
        "expense_count": len(rows),
    }


# ── attachments (PDF / images on an expense) ──────────────────────────────────────
def _expense_trip(conn, eid):
    r = conn.execute("SELECT trip_id FROM expenses WHERE id=? AND deleted_at IS NULL", (eid,)).fetchone()
    return r["trip_id"] if r else None


@router.get("/trips/{trip_id}/expenses/{eid}/attachments")
def list_attachments(trip_id: int, eid: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    rows = conn.execute(
        "SELECT id, filename, mime, size, created_at FROM attachments WHERE expense_id=? ORDER BY id",
        (eid,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@router.post("/trips/{trip_id}/expenses/{eid}/attachments")
async def upload_attachments(trip_id: int, eid: int, request: Request, files: list[UploadFile] = File(...)):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    if _expense_trip(conn, eid) != trip_id:
        conn.close(); raise HTTPException(404, "Expense not found")

    dest_dir = os.path.join(ATTACH_DIR, str(trip_id), str(eid))
    os.makedirs(dest_dir, exist_ok=True)
    out = []
    for f in files:
        ext = os.path.splitext(f.filename or "")[1].lower()
        mime = (f.content_type or "").lower()
        if mime not in ALLOWED_MIME and ext not in ALLOWED_EXT:
            conn.close(); raise HTTPException(400, f"'{f.filename}' is not a PDF or image")
        stored_name = uuid.uuid4().hex + (ext if ext in ALLOWED_EXT else "")
        abs_path = os.path.join(dest_dir, stored_name)
        size = 0
        with open(abs_path, "wb") as w:
            while True:
                chunk = await f.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                if size > MAX_ATTACH_BYTES:
                    w.close(); os.remove(abs_path); conn.close()
                    raise HTTPException(400, f"'{f.filename}' is larger than 10 MB")
                w.write(chunk)
            w.flush(); os.fsync(w.fileno())
        _fsync_dir(dest_dir)
        rel = os.path.relpath(abs_path, ATTACH_DIR)
        cur = conn.execute(
            "INSERT INTO attachments (expense_id, filename, stored_path, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)",
            (eid, f.filename or stored_name, rel, mime or "application/octet-stream", size, user["id"]))
        out.append({"id": cur.lastrowid, "filename": f.filename, "mime": mime, "size": size})
    _log(conn, trip_id, user, "create", "attachment", eid, {"count": len(out)})
    conn.commit(); conn.close()
    return out


@router.get("/attachments/{aid}")
def serve_attachment(aid: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    r = conn.execute("SELECT * FROM attachments WHERE id=?", (aid,)).fetchone()
    conn.close()
    if not r:
        raise HTTPException(404, "Attachment not found")
    abs_path = os.path.join(ATTACH_DIR, r["stored_path"])
    if not os.path.isfile(abs_path):
        raise HTTPException(404, "File missing on disk")
    return FileResponse(abs_path, media_type=r["mime"] or "application/octet-stream",
                        filename=r["filename"], content_disposition_type="inline")


@router.delete("/attachments/{aid}")
def delete_attachment(aid: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    r = conn.execute("SELECT * FROM attachments WHERE id=?", (aid,)).fetchone()
    if not r:
        conn.close(); raise HTTPException(404, "Attachment not found")
    trip_id = _expense_trip(conn, r["expense_id"])
    if trip_id:
        _require_member(conn, trip_id, user)
    abs_path = os.path.join(ATTACH_DIR, r["stored_path"])
    try:
        if os.path.isfile(abs_path):
            os.remove(abs_path)
    except OSError:
        pass
    conn.execute("DELETE FROM attachments WHERE id=?", (aid,))
    _log(conn, trip_id, user, "delete", "attachment", aid)
    conn.commit(); conn.close()
    return {"ok": True}


# ── trip documents (travel papers: tickets, visa, passport, vouchers…) ────────────
def _parse_id_list(raw):
    """Accept a JSON array string, a comma list, a single id, or a real list → [int]."""
    if raw is None:
        return []
    vals = raw if isinstance(raw, (list, tuple)) else None
    if vals is None:
        s = str(raw).strip()
        if not s:
            return []
        try:
            v = json.loads(s)
            vals = v if isinstance(v, list) else [v]
        except Exception:
            vals = s.split(",")
    out = []
    for v in vals:
        try:
            out.append(int(v))
        except (TypeError, ValueError):
            pass
    return out


def _doc_member_ids(conn, did):
    return [r["member_id"] for r in conn.execute(
        "SELECT member_id FROM document_members WHERE doc_id=? ORDER BY member_id", (did,)).fetchall()]


def _set_doc_members(conn, did, ids):
    conn.execute("DELETE FROM document_members WHERE doc_id=?", (did,))
    for mid in ids:
        conn.execute("INSERT OR IGNORE INTO document_members (doc_id, member_id) VALUES (?,?)", (did, mid))


@router.get("/trips/{trip_id}/documents")
def list_documents(trip_id: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id)
    names = {m["id"]: m["display_name"] for m in _members(conn, trip_id)}
    docs = conn.execute(
        "SELECT * FROM documents WHERE trip_id=? AND deleted_at IS NULL ORDER BY id DESC",
        (trip_id,)).fetchall()
    out = []
    for d in docs:
        dd = dict(d)
        mids = _doc_member_ids(conn, d["id"])
        dd["members"] = [{"id": mid, "name": names.get(mid)} for mid in mids if names.get(mid)]
        dd["member_name"] = ", ".join(m["name"] for m in dd["members"]) or None  # back-compat / search
        dd["files"] = [dict(r) for r in conn.execute(
            "SELECT id, filename, mime, size FROM doc_files WHERE doc_id=? ORDER BY id", (d["id"],)).fetchall()]
        out.append(dd)
    conn.close()
    return out


@router.post("/trips/{trip_id}/documents")
async def create_document(trip_id: int, request: Request,
                          title: str = Form(...), doc_type: str = Form("Other"),
                          member_id: str = Form(None), member_ids: str = Form(None),
                          note: str = Form(None),
                          files: list[UploadFile] = File(default=[])):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    title = (title or "").strip()
    if not title:
        conn.close(); raise HTTPException(400, "A title is required")
    valid = {m["id"] for m in _members(conn, trip_id)}
    mids = _parse_id_list(member_ids)
    if not mids and member_id:          # back-compat with the old single field
        mids = _parse_id_list(member_id)
    mids = [m for m in mids if m in valid]
    legacy = mids[0] if len(mids) == 1 else None   # keep the legacy column meaningful
    cur = conn.execute(
        "INSERT INTO documents (trip_id, title, doc_type, member_id, note, created_by, created_at) VALUES (?,?,?,?,?,?,?)",
        (trip_id, title, doc_type, legacy, (note or "").strip() or None, user["id"], _now()))
    did = cur.lastrowid
    _set_doc_members(conn, did, mids)
    dest = os.path.join(DOC_DIR, str(trip_id), str(did))
    try:
        for f in files:
            if not f.filename:
                continue
            meta = await _store_upload(f, dest)
            conn.execute(
                "INSERT INTO doc_files (doc_id, filename, stored_path, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)",
                (did, meta["filename"], os.path.relpath(meta["abs"], DATA_DIR), meta["mime"], meta["size"], user["id"]))
    except Exception:
        conn.rollback(); conn.close(); raise   # release the write lock on a rejected file
    _log(conn, trip_id, user, "create", "document", did, {"title": title, "type": doc_type})
    conn.commit(); conn.close()
    return {"id": did}


@router.patch("/trips/{trip_id}/documents/{did}")
def update_document(trip_id: int, did: int, body: dict, request: Request):
    """Edit a document's metadata (title, type, whose, note). Files are managed
    separately. Collaborative: any trip member can edit, like expenses."""
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    d = conn.execute("SELECT * FROM documents WHERE id=? AND trip_id=? AND deleted_at IS NULL",
                     (did, trip_id)).fetchone()
    if not d:
        conn.close(); raise HTTPException(404, "Document not found")
    title = ((body.get("title") if "title" in body else d["title"]) or "").strip() or d["title"]
    doc_type = body.get("doc_type") or d["doc_type"]
    if "note" in body:
        note = (body.get("note") or "").strip() or None
    else:
        note = d["note"]
    if "member_ids" in body or "member_id" in body:
        valid = {m["id"] for m in _members(conn, trip_id)}
        mids = _parse_id_list(body.get("member_ids")) if "member_ids" in body else _parse_id_list(body.get("member_id"))
        mids = [m for m in mids if m in valid]
        _set_doc_members(conn, did, mids)
        legacy = mids[0] if len(mids) == 1 else None
    else:
        legacy = d["member_id"]
    conn.execute("UPDATE documents SET title=?, doc_type=?, member_id=?, note=? WHERE id=?",
                 (title, doc_type, legacy, note, did))
    _log(conn, trip_id, user, "update", "document", did, {"title": title, "type": doc_type})
    conn.commit(); conn.close()
    return {"ok": True}


@router.post("/trips/{trip_id}/documents/{did}/files")
async def add_document_files(trip_id: int, did: int, request: Request, files: list[UploadFile] = File(...)):
    user = _acting_user(request)
    conn = get_conn()
    _trip_or_404(conn, trip_id); _require_member(conn, trip_id, user)
    if not conn.execute("SELECT 1 FROM documents WHERE id=? AND trip_id=? AND deleted_at IS NULL", (did, trip_id)).fetchone():
        conn.close(); raise HTTPException(404, "Document not found")
    dest = os.path.join(DOC_DIR, str(trip_id), str(did))
    try:
        for f in files:
            meta = await _store_upload(f, dest)
            conn.execute(
                "INSERT INTO doc_files (doc_id, filename, stored_path, mime, size, uploaded_by) VALUES (?,?,?,?,?,?)",
                (did, meta["filename"], os.path.relpath(meta["abs"], DATA_DIR), meta["mime"], meta["size"], user["id"]))
    except Exception:
        conn.rollback(); conn.close(); raise
    conn.commit(); conn.close()
    return {"ok": True}


@router.get("/document-files/{fid}")
def serve_document_file(fid: int, request: Request):
    _acting_user(request)
    conn = get_conn()
    r = conn.execute("SELECT * FROM doc_files WHERE id=?", (fid,)).fetchone()
    conn.close()
    if not r:
        raise HTTPException(404, "File not found")
    abs_path = os.path.join(DATA_DIR, r["stored_path"])
    if not os.path.isfile(abs_path):
        raise HTTPException(404, "File missing on disk")
    return FileResponse(abs_path, media_type=r["mime"] or "application/octet-stream",
                        filename=r["filename"], content_disposition_type="inline")


@router.delete("/documents/{did}")
def delete_document(did: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    d = conn.execute("SELECT * FROM documents WHERE id=?", (did,)).fetchone()
    if not d:
        conn.close(); raise HTTPException(404, "Document not found")
    _require_member(conn, d["trip_id"], user)
    for fr in conn.execute("SELECT stored_path FROM doc_files WHERE doc_id=?", (did,)).fetchall():
        p = os.path.join(DATA_DIR, fr["stored_path"])
        try:
            if os.path.isfile(p):
                os.remove(p)
        except OSError:
            pass
    conn.execute("DELETE FROM doc_files WHERE doc_id=?", (did,))
    conn.execute("UPDATE documents SET deleted_at=? WHERE id=?", (_now(), did))
    _log(conn, d["trip_id"], user, "delete", "document", did, {"title": d["title"], "type": d["doc_type"]})
    conn.commit(); conn.close()
    return {"ok": True}


@router.delete("/document-files/{fid}")
def delete_document_file(fid: int, request: Request):
    user = _acting_user(request)
    conn = get_conn()
    r = conn.execute("SELECT * FROM doc_files WHERE id=?", (fid,)).fetchone()
    if not r:
        conn.close(); raise HTTPException(404, "File not found")
    doc = conn.execute("SELECT trip_id FROM documents WHERE id=?", (r["doc_id"],)).fetchone()
    if doc:
        _require_member(conn, doc["trip_id"], user)
    p = os.path.join(DATA_DIR, r["stored_path"])
    try:
        if os.path.isfile(p):
            os.remove(p)
    except OSError:
        pass
    conn.execute("DELETE FROM doc_files WHERE id=?", (fid,))
    conn.commit(); conn.close()
    return {"ok": True}
