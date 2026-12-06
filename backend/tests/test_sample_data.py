"""Tests for the synthetic dataset generator and loading it end to end."""
import importlib.util
from datetime import date
from pathlib import Path

from sqlalchemy import func, select

from app.ingestion.service import run_import
from app.models import ImportBatch, SalesRecord

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "generate_sample_data.py"


def _generator():
    spec = importlib.util.spec_from_file_location("generate_sample_data", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_generator_is_deterministic(tmp_path):
    gen = _generator()
    end = date(2026, 6, 30)
    gen.generate(tmp_path / "a", days=30, seed=1, end=end, with_dirty=False)
    gen.generate(tmp_path / "b", days=30, seed=1, end=end, with_dirty=False)
    for name in ("stores.csv", "products.csv", "sales.csv", "inventory.csv"):
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()
    gen.generate(tmp_path / "c", days=30, seed=2, end=end, with_dirty=False)
    assert (tmp_path / "a" / "sales.csv").read_bytes() != (tmp_path / "c" / "sales.csv").read_bytes()
    assert "SYNTHETIC" in (tmp_path / "a" / "README.txt").read_text()


def test_generated_dataset_loads_cleanly(tmp_path, db):
    gen = _generator()
    counts = gen.generate(tmp_path, days=21, seed=3, end=date(2026, 6, 30), with_dirty=True)
    for entity in ("stores", "suppliers", "products", "sales", "inventory"):
        batch = run_import(db, entity=entity, filename=f"{entity}.csv",
                           content=(tmp_path / f"{entity}.csv").read_bytes(), is_synthetic=True)
        assert batch.status == "completed", (entity, batch.message)
        assert batch.rows_inserted == counts[entity]
    assert db.scalar(select(func.count()).select_from(SalesRecord)) == counts["sales"]
    assert db.scalar(select(func.count()).select_from(ImportBatch).where(ImportBatch.is_synthetic.is_(False))) == 0

    dirty = run_import(db, entity="sales", filename="dirty.csv",
                       content=(tmp_path / "sales_dirty_example.csv").read_bytes(), is_synthetic=True)
    assert dirty.status == "failed"
    assert dirty.rows_rejected == counts["sales_dirty_example"]
