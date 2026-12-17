"""Shareablee converter + analysis API.

The web page is served by nginx (frontend/). Run with Docker Compose: see README.md.
"""
import io
import os
from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from urllib.parse import quote

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from fastapi import Form
from sqlalchemy import delete, func, inspect, select, text, update
from sqlalchemy.orm import Session

from . import analysis as A
from . import transform as T
from . import youtube as YT
from .db import ROOT, Base, SessionLocal, engine, get_db
from .models import CompetitorSet, MetricRow, Run, Segment

SEED_FILE = ROOT / "data" / "competitor_sets.xlsx"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
MAX_UPLOAD = 50 * 1024 * 1024

@asynccontextmanager
async def lifespan(app: FastAPI):
    setup_database()
    if os.environ.get("WARM_ANALYSIS", "1") == "1" and not os.environ.get("DATABASE_URL", "").startswith("sqlite"):
        MARKET.warm()
    yield


def setup_database():
    Base.metadata.create_all(engine)
    if "source" not in {c["name"] for c in inspect(engine).get_columns("runs")}:   # databases made before this column
        with engine.begin() as con:
            con.execute(text("ALTER TABLE runs ADD COLUMN source VARCHAR(10) NOT NULL DEFAULT 'raw'"))
    cols = {c["name"] for c in inspect(engine).get_columns("yt_videos")}
    with engine.begin() as con:                        # YouTube videos stored before these columns existed
        if "topic" not in cols:
            con.execute(text("ALTER TABLE yt_videos ADD COLUMN topic VARCHAR(16)"))
        if "shape" not in cols:
            con.execute(text("ALTER TABLE yt_videos ADD COLUMN shape VARCHAR(1)"))
        for col, typ in (("geo", "VARCHAR(10)"), ("place", "VARCHAR(40)"), ("topic_v", "INTEGER"), ("sub", "VARCHAR(20)")):
            if col not in cols:
                con.execute(text(f"ALTER TABLE yt_videos ADD COLUMN {col} {typ}"))
        if "kind" not in cols:
            con.execute(text("ALTER TABLE yt_videos ADD COLUMN kind VARCHAR(12)"))
        if "fmt_guess" not in cols:
            con.execute(text("ALTER TABLE yt_videos ADD COLUMN fmt_guess VARCHAR(6)"))
    with SessionLocal() as db:            # first run: load the Competitor Set list
        if not db.scalar(select(func.count()).select_from(CompetitorSet)) and SEED_FILE.exists():
            for n, c in T.read_mapping_file(SEED_FILE.read_bytes()).items():
                db.add(CompetitorSet(name=n, competitor_set=c))
            db.commit()
        A.seed_segments(db)


app = FastAPI(title="Shareablee converter", lifespan=lifespan)


@app.middleware("http")
async def drop_cache_on_change(request, call_next):
    """Any change (upload, edit, delete) means the analysis must be worked out again."""
    resp = await call_next(request)
    if request.method in ("POST", "PUT", "DELETE"):
        A.invalidate()
    return resp


@app.get("/api/health")
def health():
    return {"ok": True}


def mapping(db: Session) -> dict[str, str]:
    return {n: c for n, c in db.execute(select(CompetitorSet.name, CompetitorSet.competitor_set))}


def run_summary(run: Run, db: Session) -> dict:
    na_names = db.scalars(
        select(MetricRow.name).where(MetricRow.run_id == run.id, MetricRow.competitor_set.is_(None)).distinct()
    ).all()
    text_cells = db.scalar(select(func.count()).select_from(MetricRow)
                           .where(MetricRow.run_id == run.id, MetricRow.data_text.is_not(None)))
    return {
        "id": run.id, "filename": run.filename, "month": run.month.isoformat(),
        "channels": run.channel_count, "metrics": run.metric_count, "rows": run.row_count,
        "na_brands": sorted(na_names), "text_cells": text_cells,
        "status": run.status, "approved_at": run.approved_at.isoformat() if run.approved_at else None,
        "created_at": run.created_at.isoformat() if run.created_at else None,
        "download_name": download_name(run),
        "source": run.source or "raw",
    }


def download_name(run: Run) -> str:
    return run.filename if run.source == "output" else Path(run.filename).stem + "_output.xlsx"


async def read_upload(file: UploadFile) -> bytes:
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(400, "Please upload an .xlsx file.")
    data = await file.read()
    if len(data) > MAX_UPLOAD:
        raise HTTPException(413, "File is larger than 50 MB.")
    return data


def get_run(db: Session, run_id: int) -> Run:
    run = db.get(Run, run_id)
    if not run:
        raise HTTPException(404, "Run not found")
    return run


def output_rows(db: Session, run_id: int):
    """Rows in Sheet3 order: (name, data as in Sheet1, metric, competitor_set or None, platform)."""
    for n, v, t, m, cs, p in db.execute(
            select(MetricRow.name, MetricRow.data_value, MetricRow.data_text, MetricRow.metric,
                   MetricRow.competitor_set, MetricRow.platform)
            .where(MetricRow.run_id == run_id).order_by(MetricRow.position)):
        if t is not None:
            data = t
        elif v is not None and float(v).is_integer():
            data = int(v)
        else:
            data = v
        yield n, data, m, cs, p


# ---------- conversion ----------
@app.post("/api/convert")
async def convert(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload a raw file. No month, no options: the output is made at once."""
    raw = await read_upload(file)
    try:
        res = T.transform(raw, mapping(db))
    except Exception as e:
        raise HTTPException(400, f"Could not read the raw file: {e}")
    mdate = T.report_month()            # only for the analysis; not written to the file
    run = Run(filename=file.filename, month=mdate, status="draft", channel_count=res.channels,
              metric_count=res.metrics, row_count=len(res.rows), raw_file=raw)
    db.add(run)
    db.flush()
    rows = []
    for i, (n, data, m, cs, p) in enumerate(res.rows):
        num, txt = T.split_value(data)
        rows.append(dict(run_id=run.id, position=i, name=n, data_value=num, data_text=txt, metric=m,
                         competitor_set=cs, platform=p, date=mdate))
    db.bulk_insert_mappings(MetricRow, rows)
    db.commit()
    out = run_summary(run, db)
    out["unknown_metrics"] = res.unknown_metrics
    return out


@app.post("/api/import-output")
async def import_output(file: UploadFile = File(...), month: str = Form(""), db: Session = Depends(get_db)):
    """Upload a finished output file (not raw data). It is stored as an upload like any other,
    waiting for approval. Month: the file's Date column, else the month given, else last month."""
    data = await read_upload(file)
    try:
        res = T.read_output(data)
    except Exception as e:
        raise HTTPException(400, f"Could not read the output file: {e}")
    mdate = res.month
    if not mdate and month:
        try:
            y, m = map(int, month.split("-")[:2])
            mdate = date(y, m, 1)
        except ValueError:
            raise HTTPException(400, "month must look like 2026-11")
    mdate = mdate or T.report_month()
    run = Run(filename=file.filename, month=mdate, status="draft", channel_count=res.channels,
              metric_count=res.metrics, row_count=len(res.rows), raw_file=data, source="output")
    db.add(run)
    db.flush()
    rows = []
    for i, (n, v, m, cs, p) in enumerate(res.rows):
        num, txt = T.split_value(v)
        rows.append(dict(run_id=run.id, position=i, name=str(n) if n is not None else "", data_value=num, data_text=txt,
                         metric=str(m) if m is not None else "", competitor_set=cs, platform=p or "", date=mdate))
    db.bulk_insert_mappings(MetricRow, rows)
    db.commit()
    out = run_summary(run, db)
    out["sheet"] = res.sheet
    return out


@app.get("/api/runs")
def list_runs(db: Session = Depends(get_db)):
    runs = db.scalars(select(Run).order_by(Run.month.desc(), Run.id.desc())).all()
    return [run_summary(r, db) for r in runs]


@app.get("/api/runs/{run_id}")
def one_run(run_id: int, db: Session = Depends(get_db)):
    return run_summary(get_run(db, run_id), db)


@app.get("/api/runs/{run_id}/preview")
def preview(run_id: int, limit: int = 50, offset: int = 0, q: str = "", db: Session = Depends(get_db)):
    """Rows exactly as they appear in Sheet3."""
    stmt = select(MetricRow).where(MetricRow.run_id == run_id)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(func.lower(MetricRow.name).like(like) | func.lower(MetricRow.metric).like(like)
                          | func.lower(func.coalesce(MetricRow.competitor_set, "#n/a")).like(like))
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = db.scalars(stmt.order_by(MetricRow.position).offset(max(offset, 0)).limit(min(max(limit, 1), 20000))).all()
    def data(r):
        if r.data_text is not None:
            return r.data_text
        if r.data_value is not None and float(r.data_value).is_integer():
            return int(r.data_value)
        return r.data_value
    return {"total": total, "rows": [
        {"name": r.name, "data": data(r), "metric": r.metric,
         "competitor_set": r.competitor_set if r.competitor_set is not None else T.NA,
         "platform": r.platform} for r in rows]}


@app.get("/api/runs/{run_id}/download")
def download(run_id: int, db: Session = Depends(get_db)):
    run = get_run(db, run_id)
    # a finished output file that was uploaded is given back exactly as it came in
    content = run.raw_file if run.source == "output" else T.build_workbook(run.raw_file, output_rows(db, run_id))
    name = download_name(run)
    return StreamingResponse(io.BytesIO(content), media_type=XLSX,
                             headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote(name)}"})


@app.post("/api/runs/{run_id}/refresh-sets")
def refresh_sets(run_id: int, db: Session = Depends(get_db)):
    """Look every brand up again in the current Competitor Sets list (after adding missing ones)."""
    get_run(db, run_id)
    look = T.make_lookup(mapping(db))
    for n in db.scalars(select(MetricRow.name).where(MetricRow.run_id == run_id).distinct()).all():
        db.execute(update(MetricRow).where(MetricRow.run_id == run_id, MetricRow.name == n)
                   .values(competitor_set=look.get(T.lookup_key(n))))
    db.commit()
    return run_summary(get_run(db, run_id), db)


class ApproveIn(BaseModel):
    month: str | None = None          # "2026-11"; which month the analysis should count this upload as


@app.post("/api/runs/{run_id}/approve")
def approve(run_id: int, item: ApproveIn | None = None, db: Session = Depends(get_db)):
    """Send this upload to analysis. Only one approved upload per month: any other one for the
    same month goes back to draft, so the analysis never counts a month twice."""
    run = get_run(db, run_id)
    if item and item.month:
        try:
            y, m = map(int, item.month.split("-")[:2])
            run.month = date(y, m, 1)
        except ValueError:
            raise HTTPException(400, "month must look like 2026-11")
        db.execute(update(MetricRow).where(MetricRow.run_id == run.id).values(date=run.month))
    for other in db.scalars(select(Run).where(Run.month == run.month, Run.id != run.id,
                                              Run.status == "approved")).all():
        other.status, other.approved_at = "draft", None
    run.status, run.approved_at = "approved", datetime.now()
    db.commit()
    return run_summary(run, db)


@app.post("/api/runs/{run_id}/unapprove")
def unapprove(run_id: int, db: Session = Depends(get_db)):
    run = get_run(db, run_id)
    run.status, run.approved_at = "draft", None
    db.commit()
    return run_summary(run, db)


@app.delete("/api/runs/{run_id}")
def delete_run(run_id: int, db: Session = Depends(get_db)):
    db.delete(get_run(db, run_id))
    db.commit()
    return {"deleted": run_id}


# ---------- competitor sets ----------
class SetIn(BaseModel):
    name: str
    competitor_set: str


@app.get("/api/competitor-sets")
def list_sets(db: Session = Depends(get_db)):
    rows = db.scalars(select(CompetitorSet).order_by(CompetitorSet.name)).all()
    return [{"name": r.name, "competitor_set": r.competitor_set} for r in rows]


@app.get("/api/competitor-sets/groups")
def list_groups(db: Session = Depends(get_db)):
    return sorted(db.scalars(select(CompetitorSet.competitor_set).distinct()).all())


@app.put("/api/competitor-sets")
def upsert_set(item: SetIn, db: Session = Depends(get_db)):
    name, cs = item.name, T.clean(item.competitor_set)      # name exactly as the brand appears
    if not name.strip() or not cs:
        raise HTTPException(400, "Name and Competitor Set are required.")
    row = db.get(CompetitorSet, name)
    if row:
        row.competitor_set = cs
    else:
        db.add(CompetitorSet(name=name, competitor_set=cs))
    db.commit()
    return {"name": name, "competitor_set": cs}


@app.delete("/api/competitor-sets/{name}")
def delete_set(name: str, db: Session = Depends(get_db)):
    db.execute(delete(CompetitorSet).where(CompetitorSet.name == name))
    db.commit()
    return {"deleted": name}


@app.post("/api/competitor-sets/upload")
async def upload_sets(file: UploadFile = File(...), db: Session = Depends(get_db)):
    """Upload an xlsx (Name, Competitor Set). Adds new channels and updates existing ones."""
    try:
        m = T.read_mapping_file(await read_upload(file))
    except Exception as e:
        raise HTTPException(400, str(e))
    for n, c in m.items():
        row = db.get(CompetitorSet, n)
        if row:
            row.competitor_set = c
        else:
            db.add(CompetitorSet(name=n, competitor_set=c))
    db.commit()
    return {"updated": len(m)}


# ---------- analysis ----------
@app.get("/api/meta")
def get_meta(db: Session = Depends(get_db)):
    return A.meta(db)


@app.get("/api/analysis/trends")
def get_trends(key: str | None = None, primary: str | None = None, db: Session = Depends(get_db)):
    return A.trends(db, key, primary)


@app.get("/api/analysis/matrix")
def get_matrix(key: str | None = None, month: str | None = None, primary: str | None = None,
               groups: str | None = None, q: str | None = None, db: Session = Depends(get_db)):
    """Raw per-platform values for our channel and its competitors (no sums).
    groups ("Hindi|Regional") and/or q (a word in the channel name) pick any set of channels."""
    return A.matrix(db, key, month, primary, groups, q)


@app.get("/api/analysis/categories")
def get_categories(month: str | None = None, db: Session = Depends(get_db)):
    return A.categories(db, month)


class SegmentIn(BaseModel):
    primary: str
    sets: list[str]


@app.put("/api/segments/{key}")
def update_segment(key: str, item: SegmentIn, db: Session = Depends(get_db)):
    seg = db.get(Segment, key)
    if not seg:
        raise HTTPException(404, "Unknown comparison")
    sets = [T.clean(s) for s in item.sets if T.clean(s)]
    if not sets or not T.clean(item.primary):
        raise HTTPException(400, "Pick at least one group and our channel.")
    seg.sets, seg.primary_channel = "|".join(sets), T.clean(item.primary)
    db.commit()
    return {"key": key, "sets": sets, "primary": seg.primary_channel}


app.include_router(YT.router)
app.include_router(YT.SH.router)
from . import viral as VIRAL
app.include_router(VIRAL.router)
from . import market as MARKET
from . import ask as ASK
app.include_router(MARKET.router)
app.include_router(ASK.router)
from . import deck as DECK
app.include_router(DECK.router)


# ---------- one-service hosting (Render) ----------
# When STATIC_DIR is set (see the root Dockerfile), the built web pages are served from here too,
# so the whole app runs as one web service. Locally, Docker Compose uses nginx instead.
_static = os.getenv("STATIC_DIR")
if _static and Path(_static).is_dir():
    from fastapi.staticfiles import StaticFiles

    @app.middleware("http")
    async def fresh_page(request, call_next):
        """The page itself is always checked for a newer version; its hashed assets can be cached."""
        resp = await call_next(request)
        if not request.url.path.startswith(("/api/", "/assets/")):
            resp.headers["Cache-Control"] = "no-cache"
        return resp

    app.mount("/", StaticFiles(directory=_static, html=True), name="web")
