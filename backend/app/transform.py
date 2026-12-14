"""Raw Shareablee export (Sheet1) -> output table (Sheet3). Pure functions, no database.

Exact rules (checked against tests/files/Book4_1.xlsx, made from tests/files/Book4.xlsx):
  Sheet1  the uploaded raw sheet, copied unchanged (values and formatting).
  Sheet3  Name | Data | Metrics | Competitor Set | Platform  (no Date column, no other sheets)
  1. One row per brand per metric column (unpivot). Every brand is kept.
  2. Name: exactly as in Sheet1 (no trimming or space cleaning).
  3. Data: exactly as in Sheet1 (no rounding; "Private" / "n/a" stay as text).
  4. Metrics: the Sheet1 column header.
  5. Competitor Set: looked up from the Competitor Sets list like Excel's exact VLOOKUP
     (case does not matter, spaces do). Not found -> the Excel error value #N/A (a real error cell).
  6. Platform from the metric name.
  7. Sorted by Metrics, then Name (plain string order).
  8. Bold header, filter on A1:E<last row>, column widths 18.44 / 22.44 / 32.55 / 14.44 / 19.44.
"""
import io
import re
from dataclasses import dataclass, field
from datetime import date

from openpyxl import load_workbook
from openpyxl.styles import Font

PLATFORM_FIXED = {
    "Reels Plays": "Facebook",
    "Reel Views (Total)": "Instagram",
    "Views (Total)": "Instagram",
    "Channel Views (Total)": "YouTube",
}
PLATFORM_SUFFIX = [(" FB", "Facebook"), (" IG", "Instagram"), (" X", "Twitter"), (" YouTube", "YouTube")]
HEADER = ["Name", "Data", "Metrics", "Competitor Set", "Platform"]
WIDTHS = {"A": 18.44140625, "B": 22.44140625, "C": 32.5546875, "D": 14.44140625, "E": 19.44140625}
NA = "#N/A"
MISSING_TOKENS = {"private", "n/a", "na", "-", ""}


def today() -> date:
    """Server date. Tests replace this to get a predictable month."""
    return date.today()


def report_month(on: date | None = None) -> date:
    """1st of the previous calendar month. Not written to the file: only used to
    place an upload in the right month for the analysis."""
    d = on or today()
    return date(d.year - 1, 12, 1) if d.month == 1 else date(d.year, d.month - 1, 1)


def clean(s) -> str:
    """Used only for the Competitor Sets list and for analysis keys, never for the output Name."""
    return re.sub(r"\s+", " ", str(s if s is not None else "").replace("\xa0", " ")).strip()


def lookup_key(name) -> str:
    """Like Excel's exact VLOOKUP: case does not matter, everything else must match
    (spaces included). The Name written to Sheet3 is never changed."""
    return str(name if name is not None else "").lower()


def platform_of(metric: str) -> str:
    if metric in PLATFORM_FIXED:
        return PLATFORM_FIXED[metric]
    for suffix, plat in PLATFORM_SUFFIX:
        if metric.endswith(suffix):
            return plat
    return ""


def split_value(v):
    """Data as stored in the database: (number or None, text or None). The file gets v unchanged."""
    if v is None:
        return None, None
    if isinstance(v, bool):
        return None, str(v)
    if isinstance(v, (int, float)):
        return float(v), None
    return None, str(v)


@dataclass
class Result:
    rows: list = field(default_factory=list)   # [name, data, metric, competitor_set or None, platform]
    channels: int = 0
    metrics: int = 0
    unmapped: list = field(default_factory=list)
    unknown_metrics: list = field(default_factory=list)


def make_lookup(mapping: dict[str, str]) -> dict[str, str]:
    out = {}
    for n, c in mapping.items():
        out.setdefault(lookup_key(n), c)
    return out


def transform(raw_bytes: bytes, mapping: dict[str, str]) -> Result:
    wb = load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
    ws = wb.worksheets[0]
    rows = ws.iter_rows(values_only=True)
    head = list(next(rows))
    lowered = [str(h).strip().lower() if h is not None else "" for h in head]
    if "name" not in lowered:
        raise ValueError('No "Name" column in the first row of the first sheet.')
    ni = lowered.index("name")
    metrics = [(str(h), i) for i, h in enumerate(head) if i != ni and h is not None and str(h) != ""]

    look = make_lookup(mapping)
    res = Result(metrics=len(metrics))
    names, unmapped, unknown = set(), set(), set()
    for r in rows:
        name = r[ni] if ni < len(r) else None
        if name is None or str(name) == "":
            continue
        name = name if isinstance(name, str) else str(name)
        names.add(name)
        cs = look.get(lookup_key(name))
        if cs is None:
            unmapped.add(name)
        for metric, i in metrics:
            plat = platform_of(metric)
            if not plat:
                unknown.add(metric)
            res.rows.append([name, r[i] if i < len(r) else None, metric, cs, plat])
    wb.close()
    res.rows.sort(key=lambda x: (x[2], x[0]))
    res.channels, res.unmapped, res.unknown_metrics = len(names), sorted(unmapped), sorted(unknown)
    return res


def build_workbook(raw_bytes: bytes, rows) -> bytes:
    """Sheet1 = the raw sheet unchanged, Sheet3 = the output table. Nothing else.
    rows: iterable of (name, data, metric, competitor_set or None, platform)."""
    wb = load_workbook(io.BytesIO(raw_bytes))
    for extra in wb.worksheets[1:]:
        wb.remove(extra)
    for extra in list(getattr(wb, "chartsheets", [])):
        wb.remove(extra)
    wb.worksheets[0].title = "Sheet1"
    ws = wb.create_sheet("Sheet3")
    ws.append(HEADER)
    for c in ws[1]:
        c.font = Font(bold=True)
    for name, data, metric, cs, plat in rows:
        ws.append([name, data, metric, cs if cs is not None else NA, plat])
    ws.auto_filter.ref = f"A1:E{ws.max_row}"
    for col, w in WIDTHS.items():
        ws.column_dimensions[col].width = w
    wb.active = 0
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def read_mapping_file(file_bytes: bytes) -> dict[str, str]:
    """Read an xlsx with columns Name and Competitor Set."""
    wb = load_workbook(io.BytesIO(file_bytes), read_only=True, data_only=True)
    rows = wb.worksheets[0].iter_rows(values_only=True)
    head = [clean(h).lower() for h in next(rows)]
    if "name" not in head or "competitor set" not in head:
        raise ValueError('The list needs columns "Name" and "Competitor Set".')
    ni, ci = head.index("name"), head.index("competitor set")
    out = {}
    for r in rows:
        n = r[ni] if ni < len(r) else None
        c = clean(r[ci] if ci < len(r) else None)
        n = n if isinstance(n, str) else (str(n) if n is not None else "")
        if n.strip() and c and n.strip().lower() != "none" and c.lower() != "none":
            out[n] = c                    # name kept exactly as typed, so lookups behave like VLOOKUP
    return out



# ---------------------------------------------------------------- finished output files
OUT_COLS = {"name": "name", "data": "data", "metrics": "metric", "metric": "metric",
            "competitor set": "cs", "platform": "platform", "date": "date"}


@dataclass
class Imported:
    rows: list = field(default_factory=list)    # [name, data, metric, cs or None, platform]
    sheet: str = ""
    month: date | None = None                   # from a Date column, if the file has one
    channels: int = 0
    metrics: int = 0


def read_output(file_bytes: bytes) -> Imported:
    """Read an already formatted output file (Sheet3, or an older Sheet2 with a Date column).
    The sheet is found by its header: Name | Data | Metrics | Competitor Set | Platform [| Date].
    Values are taken as they are; a #N/A Competitor Set means no group."""
    wb = load_workbook(io.BytesIO(file_bytes), data_only=True)   # cached values of VLOOKUP formulas
    order = sorted(wb.worksheets, key=lambda w: (w.title not in ("Sheet3", "Sheet2"), w.title != "Sheet3"))
    for ws in order:
        head = [str(c.value).strip().lower() if c.value is not None else "" for c in ws[1]] if ws.max_row else []
        cols = {OUT_COLS[h]: i for i, h in enumerate(head) if h in OUT_COLS}
        if not {"name", "data", "metric"} <= cols.keys():
            continue
        res, dates = Imported(sheet=ws.title), {}
        for r in ws.iter_rows(min_row=2, values_only=True):
            get = lambda k: r[cols[k]] if k in cols and cols[k] < len(r) else None
            name, metric = get("name"), get("metric")
            if name is None and metric is None:
                continue
            cs = get("cs")
            if cs is None or (isinstance(cs, str) and (cs.strip() == "" or cs.strip().upper() == NA)):
                cs = None
            plat = get("platform") or platform_of(str(metric))
            res.rows.append([name, get("data"), metric, cs, plat])
            d = get("date")
            if hasattr(d, "year"):
                k = date(d.year, d.month, 1)
                dates[k] = dates.get(k, 0) + 1
        if not res.rows:
            continue
        res.month = max(dates, key=dates.get) if dates else None
        res.channels = len({str(x[0]) for x in res.rows})
        res.metrics = len({str(x[2]) for x in res.rows})
        return res
    raise ValueError("No sheet with the columns Name, Data, Metrics, Competitor Set, Platform was found.")
