"""
Load the generated SYNTHETIC dataset into the configured database.

Runs the same import pipeline as the API, in dependency order, and marks every
batch as synthetic (is_synthetic = true) so it can never be mistaken for real data.

Usage (from backend/, after `alembic upgrade head`):
    .venv\\Scripts\\python.exe scripts\\generate_sample_data.py
    .venv\\Scripts\\python.exe scripts\\load_sample_data.py
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import get_sessionmaker  # noqa: E402
from app.ingestion.service import DuplicatePolicy, run_import  # noqa: E402

ORDER = ["stores", "suppliers", "products", "sales", "inventory"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dir", type=Path, default=BACKEND_DIR / "sample_data" / "synthetic")
    parser.add_argument("--update", action="store_true", help="Overwrite rows that already exist")
    args = parser.parse_args()

    policy = DuplicatePolicy.UPDATE if args.update else DuplicatePolicy.SKIP
    ok = True
    with get_sessionmaker()() as session:
        for entity in ORDER:
            path = args.dir / f"{entity}.csv"
            if not path.exists():
                print(f"  {entity:<10} missing: {path} (run generate_sample_data.py first)")
                ok = False
                continue
            batch = run_import(
                session,
                entity=entity,
                filename=path.name,
                content=path.read_bytes(),
                duplicate_policy=policy,
                is_synthetic=True,
            )
            print(
                f"  {entity:<10} batch #{batch.id:<4} {batch.status:<22} "
                f"inserted={batch.rows_inserted} updated={batch.rows_updated} "
                f"skipped={batch.rows_skipped_existing} rejected={batch.rows_rejected}"
                + (f"  ({batch.message})" if batch.message else "")
            )
            ok = ok and batch.status != "failed"
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
