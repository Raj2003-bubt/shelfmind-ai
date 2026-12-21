"""
Create a user, or reset an existing user's password and role.

    python scripts/create_user.py alice --role analyst

The password is read from the SHELFMIND_PASSWORD environment variable, or asked
for without echo. Roles: viewer (read only), analyst (imports, forecasts, plans),
admin.
"""
import argparse
import getpass
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.auth.bootstrap import create_user  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("username")
    parser.add_argument("--role", default="analyst", choices=["viewer", "analyst", "admin"])
    args = parser.parse_args()
    password = os.environ.get("SHELFMIND_PASSWORD") or getpass.getpass("Password (10+ characters): ")
    try:
        create_user(args.username, password, args.role)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(f"User {args.username!r} saved with role {args.role}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
