"""
Row-level validation for each importable entity.

Each entity defines:
- the Pydantic model that validates one row,
- required and optional columns (with accepted header aliases),
- the natural key used for duplicate detection.

Missing-value rules: blank cells become None. A blank required field rejects the
row; a blank optional field takes the documented default (see docs/api-reference.md).
"""
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Annotated, Any

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, field_validator

# ---------------------------------------------------------------------------
# Cell coercion helpers
# ---------------------------------------------------------------------------

_TRUE = {"true", "t", "yes", "y", "1"}
_FALSE = {"false", "f", "no", "n", "0"}
_DATE_FORMATS = ("%Y-%m-%d", "%Y/%m/%d")


def _blank_to_none(v: Any) -> Any:
    if v is None:
        return None
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return v


def _to_date(v: Any) -> Any:
    v = _blank_to_none(v)
    if v is None or isinstance(v, date) and not isinstance(v, datetime):
        return v
    if isinstance(v, datetime):
        return v.date()
    text = str(v)
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError("expected a date in YYYY-MM-DD format")


def _to_bool(v: Any) -> Any:
    v = _blank_to_none(v)
    if v is None or isinstance(v, bool):
        return v
    text = str(v).strip().lower()
    if text in _TRUE:
        return True
    if text in _FALSE:
        return False
    raise ValueError("expected true/false, yes/no or 1/0")


def _to_int(v: Any) -> Any:
    v = _blank_to_none(v)
    if v is None or isinstance(v, bool):
        return v
    if isinstance(v, int):
        return v
    try:
        d = Decimal(str(v).replace(",", ""))
    except InvalidOperation:
        raise ValueError("expected a whole number") from None
    if d != d.to_integral_value():
        raise ValueError("expected a whole number")
    return int(d)


def _to_decimal(v: Any) -> Any:
    v = _blank_to_none(v)
    if v is None:
        return v
    try:
        d = Decimal(str(v).replace(",", ""))
    except InvalidOperation:
        raise ValueError("expected a number") from None
    if not d.is_finite():
        raise ValueError("expected a finite number")
    return d


Text = Annotated[str | None, BeforeValidator(lambda v: None if _blank_to_none(v) is None else str(_blank_to_none(v)))]
DateCell = Annotated[date | None, BeforeValidator(_to_date)]
BoolCell = Annotated[bool | None, BeforeValidator(_to_bool)]
IntCell = Annotated[int | None, BeforeValidator(_to_int)]
DecimalCell = Annotated[Decimal | None, BeforeValidator(_to_decimal)]
FloatCell = Annotated[float | None, BeforeValidator(lambda v: None if (x := _to_decimal(v)) is None else float(x))]


class _Row(BaseModel):
    model_config = ConfigDict(extra="ignore")


def _required(v: Any) -> Any:
    if v is None:
        raise ValueError("required value is missing")
    return v


def _not_future(v: date | None) -> date | None:
    if v is not None and v > date.today():
        raise ValueError("date is in the future")
    return v


# ---------------------------------------------------------------------------
# Row models
# ---------------------------------------------------------------------------


class StoreRow(_Row):
    store_code: Text = Field(max_length=32)
    store_name: Text = Field(max_length=200)
    city: Text = Field(default=None, max_length=120)
    region: Text = Field(default=None, max_length=120)
    is_active: BoolCell = None

    check_required = field_validator("store_code", "store_name")(_required)


class SupplierRow(_Row):
    supplier_code: Text = Field(max_length=32)
    supplier_name: Text = Field(max_length=200)
    lead_time_days: IntCell = Field(default=None, ge=0, le=365)
    lead_time_std_days: FloatCell = Field(default=None, ge=0, le=365)

    check_required = field_validator("supplier_code", "supplier_name")(_required)


class ProductRow(_Row):
    sku: Text = Field(max_length=64)
    product_name: Text = Field(max_length=255)
    category: Text = Field(default=None, max_length=120)
    supplier_code: Text = Field(default=None, max_length=32)
    unit_cost: DecimalCell = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    unit_price: DecimalCell = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    is_active: BoolCell = None

    check_required = field_validator("sku", "product_name")(_required)


class SalesRow(_Row):
    store_code: Text = Field(max_length=32)
    sku: Text = Field(max_length=64)
    sales_date: DateCell = None
    units_sold: IntCell = Field(default=None, ge=0)
    revenue: DecimalCell = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    on_promotion: BoolCell = None

    check_required = field_validator("store_code", "sku", "sales_date", "units_sold")(_required)
    check_not_future = field_validator("sales_date")(_not_future)


class InventoryRow(_Row):
    store_code: Text = Field(max_length=32)
    sku: Text = Field(max_length=64)
    snapshot_date: DateCell = None
    on_hand: IntCell = Field(default=None, ge=0)
    on_order: IntCell = Field(default=None, ge=0)

    check_required = field_validator("store_code", "sku", "snapshot_date", "on_hand")(_required)
    check_not_future = field_validator("snapshot_date")(_not_future)


# ---------------------------------------------------------------------------
# Entity specifications
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class EntitySpec:
    name: str
    row_model: type[_Row]
    required: tuple[str, ...]
    optional: tuple[str, ...]
    key: tuple[str, ...]
    aliases: dict[str, str] = field(default_factory=dict)  # alias -> canonical

    @property
    def columns(self) -> tuple[str, ...]:
        return self.required + self.optional


ENTITY_SPECS: dict[str, EntitySpec] = {
    "stores": EntitySpec(
        name="stores",
        row_model=StoreRow,
        required=("store_code", "store_name"),
        optional=("city", "region", "is_active"),
        key=("store_code",),
        aliases={"store_id": "store_code", "code": "store_code", "name": "store_name"},
    ),
    "suppliers": EntitySpec(
        name="suppliers",
        row_model=SupplierRow,
        required=("supplier_code", "supplier_name"),
        optional=("lead_time_days", "lead_time_std_days"),
        key=("supplier_code",),
        aliases={"supplier_id": "supplier_code", "lead_time": "lead_time_days"},
    ),
    "products": EntitySpec(
        name="products",
        row_model=ProductRow,
        required=("sku", "product_name"),
        optional=("category", "supplier_code", "unit_cost", "unit_price", "is_active"),
        key=("sku",),
        aliases={"name": "product_name", "item_name": "product_name", "price": "unit_price", "cost": "unit_cost"},
    ),
    "sales": EntitySpec(
        name="sales",
        row_model=SalesRow,
        required=("store_code", "sku", "sales_date", "units_sold"),
        optional=("revenue", "on_promotion"),
        key=("store_code", "sku", "sales_date"),
        aliases={
            "date": "sales_date",
            "store_id": "store_code",
            "quantity": "units_sold",
            "qty": "units_sold",
            "units": "units_sold",
            "sales_amount": "revenue",
            "promo": "on_promotion",
            "onpromotion": "on_promotion",
        },
    ),
    "inventory": EntitySpec(
        name="inventory",
        row_model=InventoryRow,
        required=("store_code", "sku", "snapshot_date", "on_hand"),
        optional=("on_order",),
        key=("store_code", "sku", "snapshot_date"),
        aliases={
            "date": "snapshot_date",
            "store_id": "store_code",
            "stock_on_hand": "on_hand",
            "quantity_on_hand": "on_hand",
        },
    ),
}
