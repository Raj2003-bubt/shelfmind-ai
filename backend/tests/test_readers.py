"""Tests for CSV/XLSX file reading and header normalisation."""
import io
from datetime import date, datetime

import pytest
from openpyxl import Workbook

from app.ingestion.readers import FileFormatError, normalise_header, read_tabular


@pytest.mark.parametrize(
    "raw, expected",
    [("Store Code", "store_code"), (" store-code ", "store_code"), ("﻿SKU", "sku"), ("Units  Sold", "units_sold")],
)
def test_normalise_header(raw, expected):
    assert normalise_header(raw) == expected


def test_csv_with_bom_and_blank_trailing_rows():
    content = "﻿Store Code,Store Name\nS1,One\n,\n\n".encode("utf-8")
    data = read_tabular(content, "stores.csv")
    assert data.headers == ["store_code", "store_name"]
    assert data.rows == [{"store_code": "S1", "store_name": "One"}]


def test_csv_cp1252_fallback():
    content = "sku,product_name\nA1,Caf\xe9 Latte\n".encode("cp1252")
    data = read_tabular(content, "p.csv")
    assert data.rows[0]["product_name"] == "Café Latte"


def test_short_rows_are_padded_with_none():
    data = read_tabular(b"a,b,c\n1\n", "x.csv")
    assert data.rows == [{"a": "1", "b": None, "c": None}]


def test_xlsx_dates_become_date_objects():
    wb = Workbook()
    ws = wb.active
    ws.append(["Store Code", "SKU", "Date", "Units Sold"])
    ws.append(["S1", "A1", datetime(2026, 1, 5), 3])
    buf = io.BytesIO()
    wb.save(buf)
    data = read_tabular(buf.getvalue(), "sales.xlsx")
    assert data.rows == [{"store_code": "S1", "sku": "A1", "date": date(2026, 1, 5), "units_sold": 3}]


@pytest.mark.parametrize(
    "content, filename, message",
    [
        (b"a,b\n1,2\n", "data.txt", "Unsupported file type"),
        (b"", "empty.csv", "empty"),
        (b"a,a\n1,2\n", "dup.csv", "more than once"),
        (b"not an excel file", "bad.xlsx", "Could not open"),
    ],
)
def test_unreadable_files(content, filename, message):
    with pytest.raises(FileFormatError, match=message):
        read_tabular(content, filename)
