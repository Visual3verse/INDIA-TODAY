"""Run from the project folder:  python -m pytest tests -v -s

Converts tests/files/Book4.xlsx through the API, using a temporary SQLite database
seeded from data/competitor_sets.xlsx, and compares the download with
tests/files/Book4_1.xlsx (the expected result).
"""
import io
import os
import sys
import tempfile
from pathlib import Path

import pytest
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
FILES = HERE / "files"
sys.path.insert(0, str(HERE.parent / "backend"))
os.environ["DATABASE_URL"] = f"sqlite:///{Path(tempfile.mkdtemp()) / 'test.db'}"

from fastapi.testclient import TestClient   # noqa: E402
from sqlalchemy import delete               # noqa: E402

from app import transform as T              # noqa: E402
from app.db import SessionLocal             # noqa: E402
from app.main import app                    # noqa: E402
from app.models import CompetitorSet        # noqa: E402

RAW = FILES / "Book4.xlsx"
EXPECTED = FILES / "Book4_1.xlsx"
NOV_REPORT = FILES / "Govind_Shareablee_Nov-2026.xlsx"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:          # startup seeds competitor_sets from data/competitor_sets.xlsx
        yield c


def convert_and_download(client):
    with open(RAW, "rb") as f:
        r = client.post("/api/convert", files={"file": (RAW.name, f)})
    assert r.status_code == 200, r.text
    run = r.json()
    d = client.get(f"/api/runs/{run['id']}/download")
    assert d.status_code == 200
    assert "Book4_output.xlsx" in d.headers["content-disposition"]
    return run, load_workbook(io.BytesIO(d.content))


def cells(ws):
    """(value, type) per cell. Book4_1's Competitor Set cells are VLOOKUP formulas,
    so the expected side is read with the values Excel saved."""
    return [[(c.value, c.data_type) for c in row] for row in ws.iter_rows()]


@pytest.fixture(scope="module")
def expected():
    vals = load_workbook(EXPECTED, data_only=True)
    return vals


def compare_sheet3(got_ws, exp_ws, columns=range(5)):
    got, exp = cells(got_ws), cells(exp_ws)
    assert len(got) == len(exp) == 10165, (len(got), len(exp))
    assert all(len(r) == 5 for r in got)
    diffs = []
    for i, (g, e) in enumerate(zip(got, exp), 1):
        for j in columns:
            if g[j] != e[j]:
                diffs.append((i, "ABCDE"[j], g[j], e[j]))
    return diffs


def check_layout(wb, run):
    assert wb.sheetnames == ["Sheet1", "Sheet3"]
    ws = wb["Sheet3"]
    assert [c.value for c in ws[1]] == ["Name", "Data", "Metrics", "Competitor Set", "Platform"]
    assert all(c.font.bold for c in ws[1])
    assert ws.auto_filter.ref == f"A1:E{ws.max_row}" == "A1:E10165"
    widths = {k: round(ws.column_dimensions[k].width, 2) for k in "ABCDE"}
    assert widths == {"A": 18.44, "B": 22.44, "C": 32.55, "D": 14.44, "E": 19.44}
    assert run["rows"] == 10164 and run["channels"] == 363

    # Sheet1 = the raw sheet, unchanged
    raw = load_workbook(RAW).worksheets[0]
    s1 = wb["Sheet1"]
    assert [[c.value for c in r] for r in s1.iter_rows()] == [[c.value for c in r] for r in raw.iter_rows()]
    assert s1["A1"].font.b == raw["A1"].font.b and s1.column_dimensions["A"].width == raw.column_dimensions["A"].width


def test_1_book4_with_competitor_sets_xlsx(client, expected):
    """As specified: lookups from data/competitor_sets.xlsx."""
    run, wb = convert_and_download(client)
    check_layout(wb, run)
    ws, exp = wb["Sheet3"], expected["Sheet3"]

    # Name, Data, Metrics, Platform: identical in every cell
    assert compare_sheet3(ws, exp, columns=(0, 1, 2, 4)) == []
    # #N/A cells are real Excel error cells
    na = [r[3] for r in ws.iter_rows(min_row=2) if r[3].value == "#N/A"]
    assert na and all(c.data_type == "e" for c in na)

    d = compare_sheet3(ws, exp, columns=(3,))
    extra = sorted({ws.cell(i, 1).value for i, _, g, e in d if e == ("#N/A", "e")})
    hidden = sorted({ws.cell(i, 1).value for i, _, g, e in d if g == ("#N/A", "e")})
    print(f"\n[data/competitor_sets.xlsx] Sheet1 identical. Sheet3 Name, Data, Metrics, Platform: all 10,164 rows identical.")
    print(f"   Competitor Set: {10164 - len(d):,} of 10,164 cells identical, {len(d):,} differ:")
    print(f"   - {len(extra)} brands are #N/A in Book4_1 but have a group in competitor_sets.xlsx:", ", ".join(extra))
    print(f"   - {len(hidden)} brands have a hidden non-breaking space in Sheet1, so they are #N/A here:", ", ".join(map(repr, hidden)))
    assert all("\xa0" in n for n in hidden)
    assert len(extra) == 52 and len(hidden) == 3


def test_2_book4_exact_with_the_list_book4_1_used(client, expected):
    """Book4_1's Competitor Set cells are VLOOKUPs into another workbook (a Sheet2, rows
    5506-9977). Excel saved a copy of that range inside Book4_1. Using that list, the
    whole file must match cell for cell, #N/A cells included."""
    link = load_workbook(EXPECTED)._external_links[0].externalBook.sheetDataSet.sheetData[0]
    lst = {}
    for row in link.row:
        c = {x.r[0]: x.v for x in row.cell}
        if c.get("A") and c.get("D"):
            lst.setdefault(c["A"], c["D"])
    with SessionLocal() as db:             # temporary database only
        db.execute(delete(CompetitorSet))
        db.add_all([CompetitorSet(name=n, competitor_set=c) for n, c in lst.items()])
        db.commit()

    run, wb = convert_and_download(client)
    check_layout(wb, run)
    d = compare_sheet3(wb["Sheet3"], expected["Sheet3"])
    print(f"\n[list saved inside Book4_1] Sheet3: {10164 * 5 - len(d):,} of {10164 * 5:,} cells identical, "
          f"#N/A cells: {sum(1 for r in wb['Sheet3'].iter_rows(min_row=2) if r[3].value == '#N/A'):,}; Sheet1 identical.")
    assert d == [], d[:5]
    assert len(run["na_brands"]) == 72


def test_3_rules():
    assert T.platform_of("Reels Plays") == "Facebook"
    assert T.platform_of("Views (Total)") == "Instagram"
    assert T.platform_of("Channel Views (Total)") == "YouTube"
    assert T.platform_of("Followers X") == "Twitter"
    assert T.split_value("Private") == (None, "Private")
    assert T.split_value(6.9) == (6.9, None)


def test_4_upload_a_finished_output_file(client, expected):
    """Uploading a final output file (not raw): stored as it is, rows read from Sheet3, #N/A = no group."""
    exp = expected["Sheet3"]
    with open(EXPECTED, "rb") as f:
        r = client.post("/api/import-output", files={"file": (EXPECTED.name, f)}, data={"month": "2026-10"})
    assert r.status_code == 200, r.text
    run = r.json()
    assert run["source"] == "output" and run["sheet"] == "Sheet3"
    assert run["rows"] == exp.max_row - 1 == 10164
    assert run["month"] == "2026-10-01"
    rows = client.get(f"/api/runs/{run['id']}/preview?limit=20000").json()["rows"]
    want = [[c.value for c in row[:5]] for row in exp.iter_rows(min_row=2)]
    got = [[x["name"], x["data"], x["metric"], x["competitor_set"], x["platform"]] for x in rows]
    assert got == want
    print(f"\n[final output upload] {len(got):,} rows read from Sheet3, identical to the file; "
          f"#N/A brands: {len(run['na_brands'])}")
    d = client.get(f"/api/runs/{run['id']}/download")
    assert d.content == EXPECTED.read_bytes()           # given back unchanged

    # an older report with Sheet2 + Date column: the month comes from the file
    with open(NOV_REPORT, "rb") as f:
        r2 = client.post("/api/import-output", files={"file": (NOV_REPORT.name, f)})
    assert r2.status_code == 200, r2.text
    assert r2.json()["month"] == "2026-11-01" and r2.json()["sheet"] == "Sheet2"
    print(f"[final output upload] {NOV_REPORT.name}: {r2.json()['rows']:,} rows from Sheet2, month from its Date column")

    with open(RAW, "rb") as f:                          # a raw file is refused with a clear message
        bad = client.post("/api/import-output", files={"file": (RAW.name, f)})
    assert bad.status_code == 400 and "Name, Data, Metrics" in bad.json()["detail"]


def test_5_trends_over_months(client):
    """Two approved months → the trends endpoint gives one value per month for every channel, no sums."""
    runs = {r["month"]: r for r in client.get("/api/runs").json() if r["source"] == "output"}
    for m in ("2026-10-01", "2026-11-01"):
        assert client.post(f"/api/runs/{runs[m]['id']}/approve", json={"month": m[:7]}).status_code == 200
    t = client.get("/api/analysis/trends?key=english").json()
    assert t["months"] == ["2026-10-01", "2026-11-01"]
    assert t["primary"] == "INDIA TODAY (IN)" and t["primary"] in t["channels"]
    fb = t["values"]["INDIA TODAY (IN)"]["Facebook"]["followers"]
    assert len(fb) == 2 and all(v is not None for v in fb)
    print(f"\n[trends] {len(t['channels'])} English channels over {len(t['months'])} months; INDIA TODAY FB followers {fb}")


def test_6_category_and_keyword_analysis(client):
    """Any category, or a word in the channel name, gives the same per-platform comparison. Leaders, never totals."""
    k = client.get("/api/analysis/matrix?q=Tak").json()
    assert not k.get("empty") and all("tak" in n.lower() for n in k["channels"])
    assert k["primary"] == "Aaj Tak (IN)"                      # a comparison's own channel is highlighted first
    c = client.get("/api/analysis/matrix?groups=Hindi").json()
    assert set(c["groups"].values()) == {"Hindi"}
    assert client.get("/api/analysis/matrix?q=zzzz-no-such-channel").json().get("no_match")
    cats = client.get("/api/analysis/categories").json()["categories"]
    hindi = next(x for x in cats if x["group"] == "Hindi")
    assert hindi["leaders"]["Facebook"]["followers"]["name"] in hindi["channels"]
    print(f"\n[categories] {len(cats)} categories; keyword 'Tak' finds {len(k['channels'])} channels; "
          f"Hindi FB followers #1: {hindi['leaders']['Facebook']['followers']['name']}")
