"""
File readers: turn an uploaded CSV or XLSX file into a list of row dicts.

Headers are normalised (trimmed, lower-cased, spaces and dashes to underscores)
so that "Store Code", "store-code" and "store_code" are treated the same.
"""
import csv
import io
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import PurePath
from typing import Any


class FileFormatError(ValueError):
    """The file cannot be read as a table (wrong type, encoding or layout)."""


SUPPORTED_EXTENSIONS = (".csv", ".xlsx")


@dataclass
class TabularData:
    headers: list[str]
    rows: list[dict[str, Any]]  # keyed by normalised header


def normalise_header(name: Any) -> str:
    text = "" if name is None else str(name)
    text = text.strip().lstrip("﻿").lower()
    for ch in (" ", "-", "."):
        text = text.replace(ch, "_")
    while "__" in text:
        text = text.replace("__", "_")
    return text.strip("_")


def read_tabular(content: bytes, filename: str) -> TabularData:
    suffix = PurePath(filename or "").suffix.lower()
    if suffix == ".csv":
        return _read_csv(content)
    if suffix == ".xlsx":
        return _read_xlsx(content)
    raise FileFormatError(
        f"Unsupported file type '{suffix or 'none'}'. Upload a .csv or .xlsx file."
    )


def _finalise(raw_headers: list[Any], raw_rows: list[list[Any]]) -> TabularData:
    headers = [normalise_header(h) for h in raw_headers]
    if not any(headers):
        raise FileFormatError("The file has no header row.")
    seen: set[str] = set()
    for h in headers:
        if h and h in seen:
            raise FileFormatError(f"Column '{h}' appears more than once in the header row.")
        seen.add(h)

    rows: list[dict[str, Any]] = []
    for raw in raw_rows:
        # Skip rows that are completely empty (common at the end of spreadsheets).
        if all(v is None or (isinstance(v, str) and v.strip() == "") for v in raw):
            continue
        padded = list(raw) + [None] * (len(headers) - len(raw))
        rows.append({h: padded[i] for i, h in enumerate(headers) if h})
    return TabularData(headers=[h for h in headers if h], rows=rows)


def _read_csv(content: bytes) -> TabularData:
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            text = content.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:  # pragma: no cover - cp1252 decodes almost anything
        raise FileFormatError("Could not decode the CSV file. Save it as UTF-8.")

    reader = csv.reader(io.StringIO(text, newline=""))
    try:
        all_rows = list(reader)
    except csv.Error as exc:
        raise FileFormatError(f"Malformed CSV: {exc}") from exc
    if not all_rows:
        raise FileFormatError("The file is empty.")
    return _finalise(all_rows[0], all_rows[1:])


def _read_xlsx(content: bytes) -> TabularData:
    from openpyxl import load_workbook  # imported lazily: only needed for XLSX

    try:
        wb = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:  # openpyxl raises several unrelated exception types
        raise FileFormatError("Could not open the XLSX file.") from exc
    try:
        ws = wb.worksheets[0]
        iterator = ws.iter_rows(values_only=True)
        try:
            header = list(next(iterator))
        except StopIteration:
            raise FileFormatError("The file is empty.") from None
        data = []
        for row in iterator:
            data.append([_xlsx_cell(v) for v in row])
        return _finalise(header, data)
    finally:
        wb.close()


def _xlsx_cell(value: Any) -> Any:
    # Excel stores dates as datetimes; keep them as date objects for validation.
    if isinstance(value, datetime):
        return value.date() if value.time() == datetime.min.time() else value
    if isinstance(value, date):
        return value
    return value
