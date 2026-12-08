#!/usr/bin/env python3
"""Manage Vietnam Trip users from the server — for people who sign in with a
username + password instead of Google.

Run with the app's venv python, from the backend dir, with the same data dir as the
service (so it edits the live DB). On the VM:

    cd /opt/vietnamtrip/app/backend
    VN_DATA_DIR=/opt/vietnamtrip/data /opt/vietnamtrip/venv/bin/python manage.py <cmd> ...

Commands:
    add-user <username> <password> [display_name] [role]
        Create (or update) a password user. role = member | owner (default member).
        A synthetic email <username>@vn.local is stored (the email column is required
        and unique); these users never use Google.
    set-password <username-or-email> <password>
        Set/reset the password for an existing user (incl. a Google-invited one).
    del-user <username-or-email>
        Remove a user.
    list
        Show all users (no password values).

Also needs LOCAL_LOGIN=1 in /opt/vietnamtrip/vn.env for the password form to appear
and /api/auth/login to be enabled.
"""
import sys

from db import get_conn, init_db
from auth import hash_password


def _usage():
    print(__doc__)
    sys.exit(1)


def main():
    args = sys.argv[1:]
    if not args:
        _usage()
    cmd = args[0]
    init_db()
    conn = get_conn()
    try:
        if cmd == "add-user":
            if len(args) < 3:
                _usage()
            username = args[1].lower().strip()
            password = args[2]
            name = args[3] if len(args) > 3 else username
            role = args[4] if len(args) > 4 and args[4] in ("member", "owner") else "member"
            email = f"{username}@vn.local"
            conn.execute("INSERT OR IGNORE INTO users (email, name, role, active) VALUES (?,?,?,1)",
                         (email, name, role))
            conn.execute("UPDATE users SET name=?, role=?, username=?, password_hash=?, active=1 WHERE email=?",
                         (name, role, username, hash_password(password), email))
            conn.commit()
            print(f"OK — user '{username}' ({role}) can now sign in with username + password.")

        elif cmd == "set-password":
            if len(args) < 3:
                _usage()
            ident = args[1].lower().strip()
            cur = conn.execute(
                "UPDATE users SET password_hash=?, active=1 WHERE lower(username)=? OR lower(email)=? OR lower(name)=?",
                (hash_password(args[2]), ident, ident, ident))
            conn.commit()
            print("OK — password set." if cur.rowcount else "No matching user found.")

        elif cmd == "del-user":
            if len(args) < 2:
                _usage()
            ident = args[1].lower().strip()
            cur = conn.execute(
                "DELETE FROM users WHERE lower(username)=? OR lower(email)=? OR lower(name)=?",
                (ident, ident, ident))
            conn.commit()
            print(f"Deleted {cur.rowcount} user(s).")

        elif cmd == "list":
            rows = conn.execute(
                "SELECT id, email, username, name, role, active, (password_hash IS NOT NULL) AS has_password "
                "FROM users ORDER BY id").fetchall()
            for r in rows:
                print(dict(r))

        else:
            _usage()
    finally:
        conn.close()


if __name__ == "__main__":
    main()
