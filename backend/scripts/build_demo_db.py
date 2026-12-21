"""
Build the SYNTHETIC demo database used by the hosted demo (Vercel).

Generates the synthetic sample data, loads it through the normal import pipeline
(every batch marked is_synthetic), runs one forecast and builds one inventory plan,
then writes a gzipped SQLite file. At startup the API copies it to DATABASE_URL
when DATABASE_SEED_FILE points at it (see app/auth/bootstrap.py: seed_sqlite).

Usage (from backend/):
    .venv\\Scripts\\python.exe scripts\\build_demo_db.py --end-date 2026-12-20
"""
from __future__ import annotations

import argparse
import gzip
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUT = BACKEND_DIR / "demo" / "shelfmind-demo.db.gz"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--end-date", type=date.fromisoformat, default=date.today() - timedelta(days=1))
    parser.add_argument("--days", type=int, default=365)
    parser.add_argument("--review-period-days", type=int, default=7)
    args = parser.parse_args()

    work = Path(tempfile.mkdtemp(prefix="shelfmind-demo-"))
    db_path = work / "shelfmind-demo.db"
    # Settings are read on first use, so point the app at the new file before importing it.
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    os.environ.pop("DATABASE_SEED_FILE", None)
    sys.path.insert(0, str(BACKEND_DIR))

    subprocess.run(
        [sys.executable, str(BACKEND_DIR / "scripts" / "generate_sample_data.py"), "--out", str(work / "csv"),
         "--days", str(args.days), "--end-date", args.end_date.isoformat()],
        check=True,
    )

    from app.db.base import Base
    from app.db.session import get_engine, get_sessionmaker
    from app.forecasting import service as forecast_service
    from app.forecasting.schemas import ForecastRunRequest
    from app.ingestion.service import DuplicatePolicy, run_import
    from app.inventory import service as inventory_service
    from app.inventory.schemas import InventoryPlanRequest
    import app.models  # noqa: F401  (registers every table)

    Base.metadata.create_all(get_engine())
    with get_sessionmaker()() as db:
        for entity in ["stores", "suppliers", "products", "sales", "inventory"]:
            path = work / "csv" / f"{entity}.csv"
            batch = run_import(db, entity=entity, filename=path.name, content=path.read_bytes(),
                               duplicate_policy=DuplicatePolicy.SKIP, is_synthetic=True)
            print(f"  {entity:<10} {batch.status:<22} inserted={batch.rows_inserted} rejected={batch.rows_rejected}")
            if batch.status == "failed":
                return 1
        run = forecast_service.run_forecast(db, ForecastRunRequest())
        print(f"  forecast run #{run.id}: {run.status}")
        plan = inventory_service.build_plan(db, InventoryPlanRequest(forecast_run_id=run.id,
                                                                     review_period_days=args.review_period_days))
        print(f"  inventory plan #{plan.id}: {plan.item_count} items")
    get_engine().dispose()

    with get_engine().connect() as conn:  # compact the file before compressing it
        conn.exec_driver_sql("VACUUM")
    get_engine().dispose()

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with open(db_path, "rb") as src, gzip.open(args.out, "wb", compresslevel=9) as dst:
        shutil.copyfileobj(src, dst)
    print(f"SYNTHETIC demo database: {args.out} ({args.out.stat().st_size / 1e6:.1f} MB)")
    shutil.rmtree(work, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
