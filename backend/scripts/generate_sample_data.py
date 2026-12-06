"""
Generate a SYNTHETIC retail dataset for development and testing.

Everything this script writes is invented. It is not real business data and
must never be presented as such. Files are written to
backend/sample_data/synthetic/ (git-ignored) and are fully reproducible from
the seed, so the same command always produces identical files.

Demand model per store x SKU x day:
    expected = base_rate x store_factor x weekday_factor x yearly_season
               x trend x promo_uplift
    units    ~ Poisson(expected), with extra zero-inflation for slow movers
Inventory is simulated with a simple (s, Q) reorder policy and weekly snapshots,
so stockouts cap sales at the stock available (lost sales are not recorded).

Usage (from backend/):
    .venv\\Scripts\\python.exe scripts\\generate_sample_data.py
    .venv\\Scripts\\python.exe scripts\\generate_sample_data.py --days 730 --seed 7
    .venv\\Scripts\\python.exe scripts\\generate_sample_data.py --with-dirty-file
"""
from __future__ import annotations

import argparse
import csv
import math
import random
from datetime import date, timedelta
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_OUT = BACKEND_DIR / "sample_data" / "synthetic"

STORES = [
    # code, name, city, region, demand factor
    ("S001", "Synthetic Store Gulshan", "Dhaka", "Dhaka", 1.35),
    ("S002", "Synthetic Store Dhanmondi", "Dhaka", "Dhaka", 1.10),
    ("S003", "Synthetic Store Agrabad", "Chattogram", "Chattogram", 0.85),
    ("S004", "Synthetic Store Zindabazar", "Sylhet", "Sylhet", 0.60),
]

SUPPLIERS = [
    # code, name, mean lead time (days), lead time std (days)
    ("SUP-A", "Synthetic Dairy Supplier", 2, 0.5),
    ("SUP-B", "Synthetic Grocery Wholesaler", 5, 1.5),
    ("SUP-C", "Synthetic Household Goods Ltd", 10, 3.0),
    ("SUP-D", "Synthetic Personal Care Co", 7, 2.0),
]

# category, supplier, items: (name, unit cost, unit price, base daily rate per store)
CATALOG = {
    "Dairy": ("SUP-A", [
        ("Fresh Milk 1L", 80, 95, 22.0), ("Yogurt 500g", 70, 90, 9.0),
        ("Butter 200g", 210, 260, 3.5), ("Cheddar Cheese 200g", 330, 420, 1.2),
        ("Sweet Curd 500g", 120, 160, 4.0),
    ]),
    "Bakery": ("SUP-B", [
        ("White Bread 400g", 45, 60, 18.0), ("Brown Bread 400g", 55, 75, 6.0),
        ("Butter Cookies 300g", 120, 165, 3.0), ("Plain Cake 350g", 140, 190, 2.0),
    ]),
    "Staples": ("SUP-B", [
        ("Miniket Rice 5kg", 360, 420, 7.0), ("Red Lentils 1kg", 120, 145, 6.5),
        ("Soybean Oil 1L", 165, 185, 9.0), ("Atta Flour 2kg", 115, 140, 5.0),
        ("Sugar 1kg", 120, 135, 8.0), ("Salt 1kg", 35, 42, 4.5),
    ]),
    "Beverages": ("SUP-B", [
        ("Black Tea 400g", 210, 260, 3.0), ("Instant Coffee 100g", 380, 470, 1.0),
        ("Mango Juice 1L", 95, 125, 6.0), ("Mineral Water 1.5L", 22, 30, 25.0),
        ("Cola 1.25L", 70, 90, 10.0),
    ]),
    "Household": ("SUP-C", [
        ("Dishwashing Liquid 500ml", 110, 145, 2.5), ("Laundry Powder 1kg", 170, 220, 2.8),
        ("Floor Cleaner 1L", 150, 195, 1.5), ("Toilet Tissue 4 Rolls", 95, 125, 4.0),
        ("Aluminium Foil 25ft", 160, 210, 0.4), ("Insect Spray 400ml", 260, 330, 0.6),
    ]),
    "Personal Care": ("SUP-D", [
        ("Toothpaste 150g", 110, 145, 3.5), ("Bath Soap 125g", 50, 65, 6.0),
        ("Shampoo 340ml", 330, 420, 1.3), ("Hand Wash 250ml", 120, 160, 1.8),
        ("Body Lotion 200ml", 290, 380, 0.5), ("Hair Oil 200ml", 150, 195, 1.1),
    ]),
}

WEEKDAY_FACTOR = [0.92, 0.88, 0.90, 0.95, 1.20, 1.25, 1.05]  # Mon..Sun (Fri/Sat peak)


def poisson(rng: random.Random, lam: float) -> int:
    """Knuth's method for small lambda, normal approximation for large lambda."""
    if lam <= 0:
        return 0
    if lam > 40:
        return max(0, round(rng.gauss(lam, math.sqrt(lam))))
    threshold, k, p = math.exp(-lam), 0, 1.0
    while True:
        p *= rng.random()
        if p <= threshold:
            return k
        k += 1


def build_products():
    products = []
    n = 1
    for category, (supplier, items) in CATALOG.items():
        for name, cost, price, rate in items:
            products.append({
                "sku": f"SKU-{n:04d}",
                "product_name": name,
                "category": category,
                "supplier_code": supplier,
                "unit_cost": f"{cost:.2f}",
                "unit_price": f"{price:.2f}",
                "is_active": "true",
                "_rate": rate,
            })
            n += 1
    return products


def generate(out_dir: Path, days: int, seed: int, end: date, with_dirty: bool) -> dict[str, int]:
    rng = random.Random(seed)
    out_dir.mkdir(parents=True, exist_ok=True)
    start = end - timedelta(days=days - 1)
    products = build_products()
    lead_times = {code: (lt, sd) for code, _, lt, sd in SUPPLIERS}

    # Promotions: each SKU gets a few 7-day promo windows (same for all stores).
    promos: dict[str, set[date]] = {}
    for p in products:
        windows = set()
        for _ in range(max(1, days // 120)):
            s = start + timedelta(days=rng.randrange(max(1, days - 7)))
            windows.update(s + timedelta(days=i) for i in range(7))
        promos[p["sku"]] = windows

    sales_rows, inv_rows = [], []
    for store_code, _, _, _, store_factor in STORES:
        for p in products:
            sku, rate = p["sku"], p["_rate"]
            price = float(p["unit_price"])
            trend_per_year = rng.uniform(-0.10, 0.25)
            season_phase = rng.uniform(0, 2 * math.pi)
            season_amp = rng.uniform(0.05, 0.25)
            slow = rate * store_factor < 1.5

            # (s, Q) policy sized from expected demand and supplier lead time.
            mean_daily = rate * store_factor
            lt_mean, lt_sd = lead_times[p["supplier_code"]]
            reorder_point = math.ceil(mean_daily * (lt_mean + 3))
            order_qty = max(6, math.ceil(mean_daily * 14))
            on_hand = reorder_point + order_qty
            pipeline: list[tuple[date, int]] = []  # (arrival date, qty)

            day = start
            while day <= end:
                # Receive deliveries due today.
                arrived = sum(q for d, q in pipeline if d <= day)
                pipeline = [(d, q) for d, q in pipeline if d > day]
                on_hand += arrived

                t = (day - start).days / 365.0
                expected = (
                    mean_daily
                    * WEEKDAY_FACTOR[day.weekday()]
                    * (1 + season_amp * math.sin(2 * math.pi * t + season_phase))
                    * (1 + trend_per_year * t)
                )
                on_promo = day in promos[sku]
                if on_promo:
                    expected *= 1.6
                demand = poisson(rng, expected)
                if slow and rng.random() < 0.35:
                    demand = 0  # intermittent demand
                units = min(demand, on_hand)  # stockouts cap observed sales
                on_hand -= units

                # Roughly 1% of store-days are missing from the POS export.
                if rng.random() >= 0.01:
                    unit_price = price * (0.85 if on_promo else 1.0)
                    sales_rows.append({
                        "store_code": store_code,
                        "sku": sku,
                        "sales_date": day.isoformat(),
                        "units_sold": units,
                        "revenue": f"{units * unit_price:.2f}",
                        "on_promotion": "true" if on_promo else "false",
                    })

                on_order = sum(q for _, q in pipeline)
                if on_hand + on_order <= reorder_point:
                    lead = max(1, round(rng.gauss(lt_mean, lt_sd)))
                    pipeline.append((day + timedelta(days=lead), order_qty))
                    on_order += order_qty

                if day.weekday() == 6 or day == end:  # Sunday snapshot + final day
                    inv_rows.append({
                        "store_code": store_code,
                        "sku": sku,
                        "snapshot_date": day.isoformat(),
                        "on_hand": on_hand,
                        "on_order": on_order,
                    })
                day += timedelta(days=1)

    _write(out_dir / "stores.csv",
           ["store_code", "store_name", "city", "region", "is_active"],
           [{"store_code": c, "store_name": n, "city": city, "region": r, "is_active": "true"}
            for c, n, city, r, _ in STORES])
    _write(out_dir / "suppliers.csv",
           ["supplier_code", "supplier_name", "lead_time_days", "lead_time_std_days"],
           [{"supplier_code": c, "supplier_name": n, "lead_time_days": lt, "lead_time_std_days": sd}
            for c, n, lt, sd in SUPPLIERS])
    product_cols = ["sku", "product_name", "category", "supplier_code", "unit_cost", "unit_price", "is_active"]
    _write(out_dir / "products.csv", product_cols, products)
    _write(out_dir / "sales.csv",
           ["store_code", "sku", "sales_date", "units_sold", "revenue", "on_promotion"], sales_rows)
    _write(out_dir / "inventory.csv",
           ["store_code", "sku", "snapshot_date", "on_hand", "on_order"], inv_rows)

    counts = {"stores": len(STORES), "suppliers": len(SUPPLIERS), "products": len(products),
              "sales": len(sales_rows), "inventory": len(inv_rows)}

    if with_dirty:
        # A small file with deliberate problems, to demonstrate validation errors.
        dirty = [
            {"store_code": "S001", "sku": "SKU-0001", "sales_date": "2026-13-01", "units_sold": "4", "revenue": "", "on_promotion": ""},
            {"store_code": "S999", "sku": "SKU-0001", "sales_date": start.isoformat(), "units_sold": "2", "revenue": "", "on_promotion": ""},
            {"store_code": "S001", "sku": "SKU-9999", "sales_date": start.isoformat(), "units_sold": "2", "revenue": "", "on_promotion": ""},
            {"store_code": "S001", "sku": "SKU-0002", "sales_date": start.isoformat(), "units_sold": "-3", "revenue": "", "on_promotion": ""},
            {"store_code": "", "sku": "SKU-0002", "sales_date": start.isoformat(), "units_sold": "1", "revenue": "", "on_promotion": ""},
            {"store_code": "S001", "sku": "SKU-0003", "sales_date": start.isoformat(), "units_sold": "abc", "revenue": "", "on_promotion": "maybe"},
        ]
        _write(out_dir / "sales_dirty_example.csv",
               ["store_code", "sku", "sales_date", "units_sold", "revenue", "on_promotion"], dirty)
        counts["sales_dirty_example"] = len(dirty)

    (out_dir / "README.txt").write_text(
        "SYNTHETIC DATA — generated by backend/scripts/generate_sample_data.py\n"
        f"seed={seed} days={days} start={start.isoformat()} end={end.isoformat()}\n"
        "All stores, products, suppliers, sales and inventory figures are invented.\n"
        "Do not present them as real business results.\n",
        encoding="utf-8",
    )
    return counts


def _write(path: Path, columns: list[str], rows: list[dict]) -> None:
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=columns, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--days", type=int, default=365)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--end-date", type=date.fromisoformat, default=None,
                        help="Last day of history (default: yesterday)")
    parser.add_argument("--with-dirty-file", action="store_true",
                        help="Also write sales_dirty_example.csv with deliberate errors")
    args = parser.parse_args()
    end = args.end_date or (date.today() - timedelta(days=1))
    counts = generate(args.out, args.days, args.seed, end, args.with_dirty_file)
    print(f"SYNTHETIC dataset written to {args.out}")
    for name, n in counts.items():
        print(f"  {name:<22} {n:>8} rows")


if __name__ == "__main__":
    main()
