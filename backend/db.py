"""SQLite access + schema for Vietnam Trip.

Raw sqlite3 (no ORM) to mirror the hisaab app — same get_conn()/init_db() shape,
WAL + busy_timeout so the API never fails with 'database is locked'. The DB file
lives in FINANCE-style data dir if set, else next to the backend.
"""
import os
import sqlite3
from pathlib import Path

# Data dir: /opt/vietnamtrip/data on the VM (holds vn.db + attachments/), else local.
DATA_DIR = Path(os.environ.get("VN_DATA_DIR", Path(__file__).parent)).expanduser()
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "vn.db"
ATTACH_DIR = DATA_DIR / "attachments"
DOC_DIR = DATA_DIR / "documents"


def get_conn():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA busy_timeout=30000")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db():
    conn = get_conn()
    conn.executescript("""
        -- People who can sign in. Email is the identity key (Google verified email).
        CREATE TABLE IF NOT EXISTS users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            email         TEXT UNIQUE NOT NULL,
            name          TEXT,
            avatar        TEXT,
            role          TEXT DEFAULT 'member',   -- 'owner' | 'member'
            active        INTEGER DEFAULT 1,
            password_hash TEXT,                     -- local login (dev / fallback)
            pw_enc        TEXT,                     -- encrypted-at-rest copy (owner-viewable)
            username      TEXT,
            created_at    TEXT DEFAULT (datetime('now'))
        );

        -- A trip / group. Modelled multi-trip from day one. base_currency drives the
        -- display-only ≈base hint; real debts are tracked per original currency.
        CREATE TABLE IF NOT EXISTS trips (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            name          TEXT NOT NULL,
            base_currency TEXT DEFAULT 'INR',
            created_by    INTEGER,
            archived      INTEGER DEFAULT 0,
            created_at    TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (created_by) REFERENCES users(id)
        );

        -- A person in a trip. May have no user_id yet (invited by email, not signed
        -- in). Links to a user by email on first sign-in. Expenses reference members,
        -- not users, so someone can be split-in before they ever log in.
        CREATE TABLE IF NOT EXISTS trip_members (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            trip_id      INTEGER NOT NULL,
            user_id      INTEGER,
            display_name TEXT NOT NULL,
            email        TEXT,
            role         TEXT DEFAULT 'member',    -- 'owner' | 'member' (trip admin)
            active       INTEGER DEFAULT 1,        -- 0 = removed/deactivated (hard off)
            in_splits    INTEGER DEFAULT 1,        -- 0 = not part of expense splits / Paid-by
            is_traveller INTEGER DEFAULT 1,        -- 0 = hidden from the document 'Whose' picker
            created_at   TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (trip_id) REFERENCES trips(id),
            FOREIGN KEY (user_id) REFERENCES users(id),
            UNIQUE (trip_id, email)
        );

        -- One expense, in its ORIGINAL currency. No base conversion stored — balances
        -- net per currency; the ≈base figure is computed live from fx_rates.
        CREATE TABLE IF NOT EXISTS expenses (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            trip_id          INTEGER NOT NULL,
            description      TEXT,
            category         TEXT DEFAULT 'General',
            orig_amount      REAL NOT NULL,
            orig_currency    TEXT NOT NULL,
            paid_by_member_id INTEGER NOT NULL,
            spent_at         TEXT NOT NULL,          -- 'YYYY-MM-DD'
            split_method     TEXT DEFAULT 'equal',   -- equal | pct | exact | shares
            created_by       INTEGER,
            created_at       TEXT DEFAULT (datetime('now')),
            updated_at       TEXT,
            deleted_at       TEXT,                    -- soft delete
            FOREIGN KEY (trip_id) REFERENCES trips(id),
            FOREIGN KEY (paid_by_member_id) REFERENCES trip_members(id)
        );

        -- How an expense is divided. computed_amount is in the expense's currency.
        CREATE TABLE IF NOT EXISTS expense_splits (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            expense_id      INTEGER NOT NULL,
            member_id       INTEGER NOT NULL,
            share_type      TEXT DEFAULT 'equal',    -- equal | pct | exact | shares
            share_value     REAL,                    -- %/shares/exact depending on type
            computed_amount REAL NOT NULL,
            FOREIGN KEY (expense_id) REFERENCES expenses(id),
            FOREIGN KEY (member_id) REFERENCES trip_members(id)
        );

        -- A payment from one member to another to reduce a debt. Recorded in a
        -- currency. 'convert' fields support trip-end 'convert & settle' (clear a
        -- foreign-currency debt by paying in another currency at an agreed rate).
        CREATE TABLE IF NOT EXISTS settlements (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            trip_id         INTEGER NOT NULL,
            from_member_id  INTEGER NOT NULL,
            to_member_id    INTEGER NOT NULL,
            amount          REAL NOT NULL,
            currency        TEXT NOT NULL,
            settled_at      TEXT NOT NULL,           -- 'YYYY-MM-DD'
            note            TEXT,
            convert_to_currency TEXT,                -- optional: debt currency cleared
            convert_rate    REAL,                    -- optional: amount*rate = cleared
            created_by      INTEGER,
            created_at      TEXT DEFAULT (datetime('now')),
            deleted_at      TEXT,
            FOREIGN KEY (trip_id) REFERENCES trips(id),
            FOREIGN KEY (from_member_id) REFERENCES trip_members(id),
            FOREIGN KEY (to_member_id) REFERENCES trip_members(id)
        );

        -- Files attached to an expense (PDF/images, multiple). Bytes live on disk at
        -- stored_path under ATTACH_DIR; served via an authenticated endpoint.
        CREATE TABLE IF NOT EXISTS attachments (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            expense_id  INTEGER NOT NULL,
            filename    TEXT NOT NULL,
            stored_path TEXT NOT NULL,
            mime        TEXT,
            size        INTEGER,
            uploaded_by INTEGER,
            created_at  TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (expense_id) REFERENCES expenses(id)
        );

        -- Cached FX rates — powers the ≈base display ONLY, never the settlement math.
        CREATE TABLE IF NOT EXISTS fx_rates (
            date   TEXT NOT NULL,       -- 'YYYY-MM-DD'
            base   TEXT NOT NULL,       -- quote currency per 1 base? stored as base->quote
            quote  TEXT NOT NULL,
            rate   REAL NOT NULL,       -- 1 base = rate quote
            source TEXT,
            PRIMARY KEY (date, base, quote)
        );

        -- Trust / dispute audit: who did what, when (shared money needs this).
        CREATE TABLE IF NOT EXISTS activity_log (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            trip_id       INTEGER,
            actor_user_id INTEGER,
            action        TEXT,          -- create | update | delete | settle | ...
            entity        TEXT,          -- expense | settlement | member | trip
            entity_id     INTEGER,
            detail        TEXT,          -- JSON blob
            created_at    TEXT DEFAULT (datetime('now'))
        );

        -- Trip documents: travel papers not tied to an expense (flight tickets, visa,
        -- passport, hotel vouchers, attraction tickets…). Each document holds >=1 file.
        CREATE TABLE IF NOT EXISTS documents (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            trip_id     INTEGER NOT NULL,
            title       TEXT NOT NULL,
            doc_type    TEXT DEFAULT 'Other',
            member_id   INTEGER,                 -- whose document (optional)
            note        TEXT,
            created_by  INTEGER,
            created_at  TEXT DEFAULT (datetime('now')),
            deleted_at  TEXT,
            FOREIGN KEY (trip_id) REFERENCES trips(id),
            FOREIGN KEY (member_id) REFERENCES trip_members(id)
        );
        CREATE TABLE IF NOT EXISTS doc_files (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            doc_id      INTEGER NOT NULL,
            filename    TEXT NOT NULL,
            stored_path TEXT NOT NULL,           -- relative to the data dir
            mime        TEXT,
            size        INTEGER,
            uploaded_by INTEGER,
            created_at  TEXT DEFAULT (datetime('now')),
            FOREIGN KEY (doc_id) REFERENCES documents(id)
        );

        -- Whose document (many-to-many): a document can belong to several members,
        -- or to none = the whole trip ("All"). Supersedes documents.member_id, which
        -- is kept only for legacy rows and backfilled into here on migration.
        CREATE TABLE IF NOT EXISTS document_members (
            doc_id    INTEGER NOT NULL,
            member_id INTEGER NOT NULL,
            PRIMARY KEY (doc_id, member_id),
            FOREIGN KEY (doc_id) REFERENCES documents(id),
            FOREIGN KEY (member_id) REFERENCES trip_members(id)
        );

        CREATE INDEX IF NOT EXISTS idx_members_trip   ON trip_members(trip_id);
        CREATE INDEX IF NOT EXISTS idx_documents_trip ON documents(trip_id);
        CREATE INDEX IF NOT EXISTS idx_docfiles_doc   ON doc_files(doc_id);
        CREATE INDEX IF NOT EXISTS idx_docmembers_doc ON document_members(doc_id);
        CREATE INDEX IF NOT EXISTS idx_expenses_trip  ON expenses(trip_id);
        CREATE INDEX IF NOT EXISTS idx_splits_expense ON expense_splits(expense_id);
        CREATE INDEX IF NOT EXISTS idx_settle_trip    ON settlements(trip_id);
        CREATE INDEX IF NOT EXISTS idx_attach_expense ON attachments(expense_id);
        CREATE INDEX IF NOT EXISTS idx_activity_trip  ON activity_log(trip_id);
    """)
    _migrate(conn)
    conn.commit()
    conn.close()
    print(f"DB ready at {DB_PATH}")


def _migrate(conn):
    """Idempotent column adds for DBs created before a column existed."""
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "pw_enc" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN pw_enc TEXT")
    # Per-member participation flags (Expense Share / Traveller). Default 1 so every
    # existing member keeps sharing expenses and showing in the document picker.
    mcols = {r["name"] for r in conn.execute("PRAGMA table_info(trip_members)").fetchall()}
    if "in_splits" not in mcols:
        conn.execute("ALTER TABLE trip_members ADD COLUMN in_splits INTEGER DEFAULT 1")
    if "is_traveller" not in mcols:
        conn.execute("ALTER TABLE trip_members ADD COLUMN is_traveller INTEGER DEFAULT 1")
    # Backfill the many-to-many whose-document table from the legacy single member_id,
    # so documents created before multi-member keep their owner.
    conn.execute("""CREATE TABLE IF NOT EXISTS document_members (
        doc_id    INTEGER NOT NULL,
        member_id INTEGER NOT NULL,
        PRIMARY KEY (doc_id, member_id),
        FOREIGN KEY (doc_id) REFERENCES documents(id),
        FOREIGN KEY (member_id) REFERENCES trip_members(id)
    )""")
    for r in conn.execute(
        """SELECT id, member_id FROM documents
           WHERE member_id IS NOT NULL
             AND id NOT IN (SELECT doc_id FROM document_members)""").fetchall():
        conn.execute("INSERT OR IGNORE INTO document_members (doc_id, member_id) VALUES (?,?)",
                     (r["id"], r["member_id"]))


if __name__ == "__main__":
    init_db()
