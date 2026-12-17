"""YouTube content files: one sheet per channel, one row per video (Shareablee post export).

Upload stores each video once (by its link: a newer file updates views/likes of videos already stored).
The analysis endpoints return small summaries per channel × day / hour / format; the page does the comparing.
Nothing here leaves the server.
"""
import os
import re
import shutil
import statistics
import tempfile
from collections import defaultdict
from datetime import date, datetime, timedelta

import openpyxl
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy import case, delete, func, insert, select, update
from sqlalchemy.orm import Session

from .db import get_db
from .models import YtUpload, YtVideo
from .topics import SUB_NAMES, TOPIC_NAMES, VERSION as TOPIC_VERSION, classify, sub_of, topic_of
import threading as _th
from . import shapes as SH

router = APIRouter(prefix="/api/yt")
IST = timedelta(hours=5, minutes=30)
NEED = ("Property", "Link to post", "Total Video Views", "Date Published (UTC)")
MAX_FILE = 300 * 1024 * 1024
_cache: dict = {}


def channel_name(prop: str, sheet: str) -> str:
    """'Republic Bharat  (IN)' -> 'Republic Bharat'."""
    n = re.sub(r"\s*\([A-Z]{2}\)\s*$", "", str(prop or "").strip())
    n = re.sub(r"\s+", " ", n).strip()
    return n or sheet.strip()


def to_int(v) -> int:
    if v is None or v == "":
        return 0
    try:
        return int(float(str(v).replace(",", "")))
    except ValueError:
        return 0


def to_dt(v) -> datetime | None:
    if isinstance(v, datetime):
        return v.replace(tzinfo=None)
    if not v:
        return None
    s = str(v).strip().replace("Z", "")
    for f in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d"):
        try:
            return datetime.strptime(s[:19], f)
        except ValueError:
            pass
    return None


def video_format(length: int, title: str) -> str:
    """Shorts: up to 60 s, or up to 3 min and tagged #shorts. Live: no length (live now / premiere),
    or a stream of 20 min+ with LIVE in the title. Everything else: video."""
    t = (title or "").lower()
    if length <= 0:
        return "live"
    if length <= 60 or (length <= 180 and "#short" in t):
        return "short"
    if length >= 1200 and "live" in t:
        return "live"
    return "video"


BUCKETS = [("0", 0), ("0-5", 300), ("5-10", 600), ("10-20", 1200), ("20-60", 3600), ("60+", None)]


def length_bucket(seconds: int) -> str:
    """Video length in minutes: '0' = no length in the file (live now / premiere), then 0-5, 5-10 … 60+."""
    if not seconds or seconds <= 0:
        return "0"
    for name, upto in BUCKETS[1:]:
        if upto is None or seconds <= upto:
            return name
    return "60+"


# Finer length groups for the Video length view: seconds first, then minutes. "0" = no length in the file.
FINE = [("0", 0), ("0-5s", 5), ("5-10s", 10), ("10-15s", 15), ("15-30s", 30), ("30-45s", 45), ("45-60s", 60),
        ("1-2m", 120), ("2-3m", 180), ("3-5m", 300), ("5-10m", 600), ("10-20m", 1200), ("20-30m", 1800), ("30-60m", 3600), ("60m+", None)]


def fine_bucket(seconds: int) -> str:
    if not seconds or seconds <= 0:
        return "0"
    for name, upto in FINE[1:]:
        if upto is None or seconds <= upto:
            return name
    return "60m+"


def read_file(fileobj) -> tuple[list[dict], list[str]]:
    """All videos of every channel sheet; sheets without the needed columns are skipped (listed)."""
    try:
        wb = openpyxl.load_workbook(fileobj, read_only=True, data_only=True)
    except Exception as e:
        raise HTTPException(400, f"This is not an Excel file we can read ({type(e).__name__}: {e}).")
    videos: dict[str, dict] = {}
    skipped = []
    for ws in wb.worksheets:
        rows = ws.iter_rows(values_only=True)
        hdr = next(rows, None)
        ix = {str(h).strip(): i for i, h in enumerate(hdr or []) if h is not None}
        if not all(k in ix for k in NEED):
            skipped.append(ws.title)
            continue
        g = lambda r, k: r[ix[k]] if k in ix and ix[k] < len(r) else None
        for r in rows:
            url, when = g(r, "Link to post"), to_dt(g(r, "Date Published (UTC)"))
            if not url or not when:
                continue
            title = str(g(r, "Title") or g(r, "Content of Post") or "")[:400]
            length = to_int(g(r, "Video Length"))
            local = when + IST
            tp, geo, place = classify(title)
            videos[str(url).strip()[:255]] = dict(
                channel=channel_name(g(r, "Property"), ws.title), url=str(url).strip()[:255], title=title,
                published=when, day=local.date(), hour=local.hour, weekday=local.weekday(),
                fmt=video_format(length, title), topic=tp, sub=sub_of(tp, title), geo=geo, place=place, topic_v=TOPIC_VERSION, length_s=length, views=to_int(g(r, "Total Video Views")),
                likes=to_int(g(r, "Likes")), comments=to_int(g(r, "Comments")),
                subscribers=to_int(g(r, "Audience")) or None)
    wb.close()
    return list(videos.values()), skipped


def save(db: Session, filename: str, videos: list[dict]) -> dict:
    urls = [v["url"] for v in videos]
    replaced = 0
    for i in range(0, len(urls), 1000):                     # a newer file updates videos already stored
        replaced += db.execute(delete(YtVideo).where(YtVideo.url.in_(urls[i:i + 1000]))).rowcount or 0
    days = [v["day"] for v in videos]
    up = YtUpload(filename=filename[:255], video_count=len(videos), channel_count=len({v["channel"] for v in videos}),
                  replaced=replaced, day_from=min(days), day_to=max(days))
    db.add(up)
    db.flush()
    for i in range(0, len(videos), 5000):
        db.execute(insert(YtVideo), [dict(v, upload_id=up.id, fmt_guess=v["fmt"]) for v in videos[i:i + 5000]])
    db.commit()
    _cache.clear()
    SH.start()                      # Shorts check for the new videos (only when a YouTube API key is set)
    return upload_summary(db, up)


def upload_summary(db: Session, up: YtUpload) -> dict:
    per = db.execute(select(YtVideo.channel, func.count(), func.min(YtVideo.day), func.max(YtVideo.day))
                     .where(YtVideo.upload_id == up.id).group_by(YtVideo.channel).order_by(YtVideo.channel)).all()
    return {"id": up.id, "filename": up.filename, "videos": up.video_count, "stored": sum(n for _, n, _, _ in per),
            "replaced": up.replaced, "from": up.day_from and up.day_from.isoformat(), "to": up.day_to and up.day_to.isoformat(),
            "created_at": up.created_at.isoformat() if up.created_at else None,
            "channels": [{"name": c, "videos": n, "from": a.isoformat(), "to": b.isoformat()} for c, n, a, b in per]}


@router.post("/upload")
def upload(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if not file.filename.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(400, "Please upload an .xlsx file.")
    file.file.seek(0, 2)
    if file.file.tell() > MAX_FILE:
        raise HTTPException(413, "File is larger than 300 MB.")
    file.file.seek(0)
    with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:    # on disk: big files stay out of memory
        shutil.copyfileobj(file.file, tmp, 1 << 20)
    try:
        videos, skipped = read_file(tmp.name)
    finally:
        os.unlink(tmp.name)
    if not videos:
        raise HTTPException(400, "No videos found. Each sheet needs the columns: " + ", ".join(NEED) + ".")
    out = save(db, file.filename, videos)
    out["skipped_sheets"] = skipped
    return out


@router.get("/uploads")
def uploads(db: Session = Depends(get_db)):
    return [upload_summary(db, u) for u in db.scalars(select(YtUpload).order_by(YtUpload.id.desc()))]


@router.delete("/uploads/{uid}")
def delete_upload(uid: int, db: Session = Depends(get_db)):
    up = db.get(YtUpload, uid)
    if not up:
        raise HTTPException(404, "Upload not found")
    db.execute(delete(YtVideo).where(YtVideo.upload_id == uid))
    db.delete(up)
    db.commit()
    _cache.clear()
    return {"ok": True}


TOPIC_JOB = {"running": False}


def _sort_topics():
    """Give every video a category and place with the current rules (new videos, or after the rules change)."""
    from .db import SessionLocal
    try:
        while True:
            with SessionLocal() as db:
                rows = db.execute(select(YtVideo.id, YtVideo.title).where(
                    YtVideo.topic.is_(None) | YtVideo.topic_v.is_(None) | (YtVideo.topic_v != TOPIC_VERSION)).limit(5000)).all()
                if not rows:
                    break
                vals = []
                for i, t in rows:
                    tp, geo, place = classify(t)
                    vals.append({"id": i, "topic": tp, "sub": sub_of(tp, t), "geo": geo, "place": place, "topic_v": TOPIC_VERSION})
                db.execute(update(YtVideo), vals)
                db.commit()
            _cache.clear()
    finally:
        TOPIC_JOB["running"] = False
        _cache.clear()


def ensure_topics(db: Session, wait: bool = False):
    """Start sorting videos that need it, in the background (pages keep working meanwhile)."""
    pending = db.scalar(select(func.count()).select_from(YtVideo).where(
        YtVideo.topic.is_(None) | YtVideo.topic_v.is_(None) | (YtVideo.topic_v != TOPIC_VERSION)))
    if not pending:
        return 0
    if wait:
        TOPIC_JOB["running"] = True
        _sort_topics()
        return 0
    if not TOPIC_JOB["running"]:
        TOPIC_JOB["running"] = True
        _th.Thread(target=_sort_topics, daemon=True).start()
    return pending


def span(db: Session, start: str | None, end: str | None) -> tuple[date, date] | None:
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        return None
    s = date.fromisoformat(start) if start else lo
    e = date.fromisoformat(end) if end else hi
    return (s, e) if s <= e else (e, s)


@router.get("/data")
def data(start: str | None = None, end: str | None = None, db: Session = Depends(get_db)):
    """Summaries per channel, always split by format (short / video / live); only subscribers are per channel."""
    ensure_topics(db)
    rng = span(db, start, end)
    if not rng:
        return {"empty": True}
    key = ("data", rng, db.scalar(select(func.count()).select_from(YtUpload)), db.scalar(select(func.max(YtUpload.id))))
    if key in _cache:
        return _cache[key]
    s, e = rng
    inr = (YtVideo.day >= s) & (YtVideo.day <= e)
    days_all = [d for (d,) in db.execute(select(YtVideo.day).distinct().order_by(YtVideo.day))]
    # channel × day × format × topic: videos, views, likes, comments, top video's views
    days = [[c, d.isoformat(), f, t, n, int(v or 0), int(l or 0), int(cm or 0), int(mx or 0)] for c, d, f, t, n, v, l, cm, mx in db.execute(
        select(YtVideo.channel, YtVideo.day, YtVideo.fmt, YtVideo.topic, func.count(), func.sum(YtVideo.views), func.sum(YtVideo.likes),
               func.sum(YtVideo.comments), func.max(YtVideo.views)).where(inr)
        .group_by(YtVideo.channel, YtVideo.day, YtVideo.fmt, YtVideo.topic))]
    # channel × format × weekday × hour (IST): videos, views, actions
    hours = [[c, f, w, h, n, int(v or 0), int(a or 0)] for c, f, w, h, n, v, a in db.execute(
        select(YtVideo.channel, YtVideo.fmt, YtVideo.weekday, YtVideo.hour, func.count(), func.sum(YtVideo.views),
               func.sum(YtVideo.likes + YtVideo.comments))
        .where(inr).group_by(YtVideo.channel, YtVideo.fmt, YtVideo.weekday, YtVideo.hour))]
    # channel × how it was published (upload, premiere, live stream …) × format: videos, views, likes, comments
    places = [[c, g or "national", p or "", f, t or "other", n, int(v or 0), int(l or 0), int(cm or 0)] for c, g, p, f, t, n, v, l, cm in db.execute(
        select(YtVideo.channel, YtVideo.geo, YtVideo.place, YtVideo.fmt, YtVideo.topic, func.count(), func.sum(YtVideo.views),
               func.sum(YtVideo.likes), func.sum(YtVideo.comments)).where(inr)
        .group_by(YtVideo.channel, YtVideo.geo, YtVideo.place, YtVideo.fmt, YtVideo.topic))]
    # channel × category × part of the category × format: videos, views, likes, comments
    subs = [[c, t or "other", sb or "other", f, n, int(v or 0), int(l or 0), int(cm or 0)] for c, t, sb, f, n, v, l, cm in db.execute(
        select(YtVideo.channel, YtVideo.topic, YtVideo.sub, YtVideo.fmt, func.count(), func.sum(YtVideo.views), func.sum(YtVideo.likes),
               func.sum(YtVideo.comments)).where(inr, YtVideo.sub.is_not(None)).group_by(YtVideo.channel, YtVideo.topic, YtVideo.sub, YtVideo.fmt))]
    kinds = [[c, k or "unchecked", f, n, int(v or 0), int(l or 0), int(cm or 0)] for c, k, f, n, v, l, cm in db.execute(
        select(YtVideo.channel, YtVideo.kind, YtVideo.fmt, func.count(), func.sum(YtVideo.views), func.sum(YtVideo.likes),
               func.sum(YtVideo.comments)).where(inr).group_by(YtVideo.channel, YtVideo.kind, YtVideo.fmt))]
    chan = {}
    for c, smin, smax in db.execute(select(YtVideo.channel, func.min(YtVideo.subscribers), func.max(YtVideo.subscribers))
                                    .where(inr).group_by(YtVideo.channel)):
        chan[c] = {"name": c, "subscribers": smax, "subscribers_start": smin, "median": {}, "hits_100k": {}, "hits_1m": {}}
    views = defaultdict(list)
    dur = defaultdict(lambda: [0, 0, 0, 0, []])            # (channel, length bucket, format) -> videos, views, likes, comments, [views]
    top = defaultdict(lambda: [0, 0, 0, 0, []])            # (channel, topic, format) -> the same
    fine = defaultdict(lambda: [0, 0, 0, 0])               # (channel, fine length group, format) -> videos, views, likes, comments
    for c, f, v, ln, lk, cm, tp in db.execute(select(YtVideo.channel, YtVideo.fmt, YtVideo.views, YtVideo.length_s,
                                                     YtVideo.likes, YtVideo.comments, YtVideo.topic).where(inr)):
        views[(c, f)].append(v)
        for o in (dur[(c, length_bucket(ln), f)], top[(c, tp or "other", f)]):
            o[0] += 1; o[1] += v; o[2] += lk; o[3] += cm; o[4].append(v)
        o = fine[(c, fine_bucket(ln), f)]
        o[0] += 1; o[1] += v; o[2] += lk; o[3] += cm
    for (c, f), vs in views.items():
        chan[c]["median"][f] = statistics.median(vs)
        chan[c]["hits_100k"][f] = sum(1 for x in vs if x >= 100_000)
        chan[c]["hits_1m"][f] = sum(1 for x in vs if x >= 1_000_000)
    durations = [[c, b, f, n, v, lk, cm, statistics.median(vs)] for (c, b, f), (n, v, lk, cm, vs) in sorted(dur.items())]
    topics = [[c, t, f, n, v, lk, cm, statistics.median(vs), max(vs)] for (c, t, f), (n, v, lk, cm, vs) in sorted(top.items())]
    out = {"empty": False, "start": s.isoformat(), "end": e.isoformat(), "days_available": [d.isoformat() for d in days_all],
           "channels": sorted(chan.values(), key=lambda x: x["name"]), "days": days, "hours": hours,
           "durations": durations, "buckets": [b for b, _ in BUCKETS],
           "topics": topics, "topic_names": TOPIC_NAMES, "subs": subs, "sub_names": SUB_NAMES, "kinds": kinds, "places": places,
           "sorting": TOPIC_JOB["running"],
           "lengths": [[c, b, f, n, v, lk, cm] for (c, b, f), (n, v, lk, cm) in sorted(fine.items())],
           "length_groups": [b for b, _ in FINE]}
    for k in [k for k in _cache if k[0] == "data"]:
        _cache.pop(k)
    if not TOPIC_JOB["running"]:
        _cache[key] = out
    return out


# ---------- deep analysis: what lifted our videos, what we missed, where we lag ----------

HOUR_BLOCKS = [(0, 6, "12–6 AM"), (6, 9, "6–9 AM"), (9, 12, "9 AM–12 PM"), (12, 15, "12–3 PM"), (15, 18, "3–6 PM"), (18, 21, "6–9 PM"), (21, 24, "9 PM–12 AM")]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_DEV = re.compile(r"[\u0900-\u097F]")
_LAT = re.compile(r"[A-Za-z]")
_NUM = re.compile(r"\d")


def title_traits(t: str) -> list[str]:
    """Simple, checkable features of a title."""
    t = t or ""
    low = t.lower()
    dev, lat = len(_DEV.findall(t)), len(_LAT.findall(t))
    out = ["script_hindi" if dev > lat else "script_english"]
    if "?" in t:
        out.append("question")
    if "!" in t:
        out.append("exclaim")
    if t.count("#") >= 3:
        out.append("hashtags3")
    elif "#" not in t:
        out.append("no_hashtag")
    if "live" in low or "लाइव" in t:
        out.append("says_live")
    if any(w in low for w in ("breaking", "big news", "बड़ी खबर", "ब्रेकिंग")):
        out.append("breaking")
    if any(w in low for w in ("exclusive", "एक्सक्लूसिव")):
        out.append("exclusive")
    if "|" in t:
        out.append("pipes")
    if _NUM.search(t):
        out.append("number")
    out.append("long_title" if len(t) > 80 else "short_title")
    return out


def _seg_keys(row) -> list[tuple[str, str]]:
    topic, ln, hour, wd, title = row
    hb = next(lbl for a, b, lbl in HOUR_BLOCKS if a <= hour < b)
    return ([("topic", topic or "other"), ("length", length_bucket(ln)), ("hour", hb), ("weekday", WEEKDAYS[wd])]
            + [("title", t) for t in title_traits(title)])


@router.get("/insights")
def insights(fmt: str, start: str | None = None, end: str | None = None, channel: str = "Aaj Tak", db: Session = Depends(get_db)):
    """For one format: our videos and every competitor's, grouped by category, length, posting hour (IST), weekday
    and title style. Per group: videos, share of the channel's videos, middle views, actions per video,
    actions per 1,000 views. The page turns these into 'what worked', 'what we missed' and 'where we lag'."""
    if fmt not in ("short", "video", "live"):
        raise HTTPException(400, "fmt must be short, video or live")
    ensure_topics(db)
    rng = span(db, start, end)
    if not rng:
        return {"empty": True}
    key = ("ins", fmt, rng, channel, db.scalar(select(func.max(YtUpload.id))), db.scalar(select(func.count()).select_from(YtVideo)))
    if key in _cache:
        return _cache[key]
    s, e = rng
    seg = defaultdict(lambda: [0, [], 0])                 # (channel, dim, key) -> videos, [views], actions
    base = defaultdict(lambda: [0, [], 0])                # channel -> the same, all videos of the format
    ours = []
    for c, topic, ln, hour, wd, title, v, lk, cm, url, day in db.execute(
            select(YtVideo.channel, YtVideo.topic, YtVideo.length_s, YtVideo.hour, YtVideo.weekday, YtVideo.title,
                   YtVideo.views, YtVideo.likes, YtVideo.comments, YtVideo.url, YtVideo.day)
            .where(YtVideo.day >= s, YtVideo.day <= e, YtVideo.fmt == fmt)):
        a = lk + cm
        b = base[c]; b[0] += 1; b[1].append(v); b[2] += a
        for dim, k in _seg_keys((topic, ln, hour, wd, title)):
            o = seg[(c, dim, k)]; o[0] += 1; o[1].append(v); o[2] += a
        if c == channel:
            ours.append((v, a, title, url, day.isoformat(), hour, topic or "other", ln))

    def stats(o, total_n):
        n, vs, a = o
        tv = sum(vs)
        return {"n": n, "share": round(n / total_n * 100, 1) if total_n else None, "med": statistics.median(vs) if vs else None,
                "avg": round(tv / n) if n else None,
                "apv": round(a / n, 1) if n else None, "apk": round(a / tv * 1000, 2) if tv else None}

    channels = sorted(base)
    out_base = {c: stats(base[c], base[c][0]) for c in channels}
    segs = defaultdict(dict)
    for (c, dim, k), o in seg.items():
        segs[f"{dim}|{k}"][c] = stats(o, base[c][0])
    # our most and least engaging videos (actions per 1,000 views), among videos with at least our middle views
    floor = out_base.get(channel, {}).get("med") or 0
    pool = [x for x in ours if x[0] >= max(floor, 1)]
    rate = lambda x: x[1] / x[0] * 1000 if x[0] else 0
    vid = lambda x: {"views": x[0], "actions": x[1], "apk": round(rate(x), 2), "title": x[2], "url": x[3], "day": x[4], "hour": x[5], "topic": x[6], "length_s": x[7]}
    out = {"empty": False, "fmt": fmt, "channel": channel, "start": s.isoformat(), "end": e.isoformat(), "channels": channels,
           "base": out_base, "segments": segs, "topic_names": TOPIC_NAMES, "hour_blocks": [h for _, _, h in HOUR_BLOCKS],
           "weekdays": WEEKDAYS, "buckets": [b for b, _ in BUCKETS],
           "most_engaging": [vid(x) for x in sorted(pool, key=rate, reverse=True)[:8]],
           "least_engaging": [vid(x) for x in sorted(pool, key=rate)[:5]]}
    _cache[key] = out
    return out


@router.get("/top")
def top(start: str | None = None, end: str | None = None, channel: str = "", fmt: str = "", topic: str = "",
        limit: int = 10, db: Session = Depends(get_db)):
    ensure_topics(db)
    rng = span(db, start, end)
    if not rng:
        return []
    q = select(YtVideo).where(YtVideo.day >= rng[0], YtVideo.day <= rng[1])
    if channel:
        q = q.where(YtVideo.channel == channel)
    if fmt in ("short", "video", "live"):
        q = q.where(YtVideo.fmt == fmt)
    if topic:
        q = q.where(YtVideo.topic == topic)
    rows = db.scalars(q.order_by(YtVideo.views.desc()).limit(max(1, min(limit, 100)))).all()
    return [{"channel": v.channel, "title": v.title, "url": v.url, "day": v.day.isoformat(), "hour": v.hour, "fmt": v.fmt,
             "length_s": v.length_s, "views": v.views, "likes": v.likes, "comments": v.comments, "topic": v.topic} for v in rows]


def _video_filters(channel="", topic="", fmt="", q="", start=None, end=None, upload_id=None, len_min=None, len_max=None,
                   hour_from=None, hour_to=None, weekday=None, kind="", geo="", place="", sub="", ids=""):
    w = []
    if ids:
        w.append(YtVideo.id.in_([int(x) for x in ids.split(",")[:2000] if x.strip().isdigit()]))
    if sub:
        w.append(YtVideo.sub == sub)
    if channel:
        w.append(YtVideo.channel == channel)
    if topic:
        w.append(YtVideo.topic == topic)
    if fmt in ("short", "video", "live"):
        w.append(YtVideo.fmt == fmt)
    if q.strip():
        w.append(YtVideo.title.ilike(f"%{q.strip()[:100]}%"))
    if start:
        w.append(YtVideo.day >= date.fromisoformat(start))
    if end:
        w.append(YtVideo.day <= date.fromisoformat(end))
    if upload_id:
        w.append(YtVideo.upload_id == upload_id)
    if len_min is not None:
        w.append(YtVideo.length_s >= len_min)
    if len_max is not None:
        w.append(YtVideo.length_s <= len_max)
    if hour_from is not None:
        w.append(YtVideo.hour >= hour_from)
    if hour_to is not None:
        w.append(YtVideo.hour < hour_to)
    if weekday is not None:
        w.append(YtVideo.weekday == weekday)
    if kind:
        w.append(YtVideo.kind.in_(kind.split(",")))
    if geo:
        w.append(YtVideo.geo == geo)
    if place:
        w.append(YtVideo.place == place)
    return w


@router.get("/videos/breakdown")
def videos_breakdown(by: str = "day", channel: str = "", topic: str = "", fmt: str = "", q: str = "", start: str | None = None,
                     end: str | None = None, upload_id: int | None = None, len_min: int | None = None, len_max: int | None = None,
                     hour_from: int | None = None, hour_to: int | None = None, weekday: int | None = None, kind: str = "",
                     geo: str = "", place: str = "", sub: str = "", ids: str = "", db: Session = Depends(get_db)):
    """The videos behind a number, added up by day, channel, category, format, hour or weekday: the rows sum to the total."""
    col = {"day": YtVideo.day, "channel": YtVideo.channel, "topic": YtVideo.topic, "fmt": YtVideo.fmt, "hour": YtVideo.hour,
           "weekday": YtVideo.weekday, "sub": YtVideo.sub}.get(by)
    if col is None:
        raise HTTPException(400, "by must be day, channel, topic, sub, fmt, hour or weekday")
    w = _video_filters(channel, topic, fmt, q, start, end, upload_id, len_min, len_max, hour_from, hour_to, weekday, kind, geo, place, sub, ids)
    rows = db.execute(select(col, func.count(), func.sum(YtVideo.views), func.sum(YtVideo.likes), func.sum(YtVideo.comments))
                      .where(*w).group_by(col).order_by(col)).all()
    return {"by": by, "rows": [{"k": k.isoformat() if hasattr(k, "isoformat") else k, "n": n, "views": int(v or 0), "likes": int(l or 0),
                                "comments": int(c or 0)} for k, n, v, l, c in rows]}


@router.get("/videos.csv")
def videos_csv(channel: str = "", topic: str = "", fmt: str = "", q: str = "", start: str | None = None, end: str | None = None,
               upload_id: int | None = None, len_min: int | None = None, len_max: int | None = None, hour_from: int | None = None,
               hour_to: int | None = None, weekday: int | None = None, kind: str = "", geo: str = "", place: str = "", sub: str = "", ids: str = "",
               db: Session = Depends(get_db)):
    """Every video behind a number, as CSV (opens in Excel), with a totals row: to check the number yourself."""
    import csv, io
    from fastapi.responses import Response
    w = _video_filters(channel, topic, fmt, q, start, end, upload_id, len_min, len_max, hour_from, hour_to, weekday, kind, geo, place, sub, ids)
    buf = io.StringIO()
    out = csv.writer(buf)
    out.writerow(["Channel", "Title", "Link", "Published date (IST)", "Hour (IST)", "Format", "Published as", "Category", "Place",
                  "Length (s)", "Views", "Likes", "Comments", "Likes + Comments"])
    n = tv = tl = tc = 0
    for v in db.scalars(select(YtVideo).where(*w).order_by(YtVideo.views.desc(), YtVideo.id).execution_options(yield_per=5000)):
        out.writerow([v.channel, v.title, v.url, v.day.isoformat(), v.hour, v.fmt, v.kind or "", v.topic or "", v.place or v.geo or "",
                      v.length_s, v.views, v.likes, v.comments, v.likes + v.comments])
        n += 1; tv += v.views; tl += v.likes; tc += v.comments
    out.writerow([])
    out.writerow(["TOTAL", f"{n} videos", "", "", "", "", "", "", "", "", tv, tl, tc, tl + tc])
    out.writerow(["PER POST", "", "", "", "", "", "", "", "", "", round(tv / n, 2) if n else "", round(tl / n, 2) if n else "",
                  round(tc / n, 2) if n else "", round((tl + tc) / n, 2) if n else ""])
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": 'attachment; filename="videos_behind_the_number.csv"'})


@router.get("/videos")
def videos(channel: str = "", topic: str = "", fmt: str = "", q: str = "", start: str | None = None, end: str | None = None,
           upload_id: int | None = None, sort: str = "views", offset: int = 0, limit: int = 50,
           len_min: int | None = None, len_max: int | None = None, hour_from: int | None = None, hour_to: int | None = None,
           weekday: int | None = None, kind: str = "", geo: str = "", place: str = "", sub: str = "", ids: str = "", db: Session = Depends(get_db)):
    """The stored videos the analysis uses, page by page, with filters (length in seconds, both ends included;
    hour_from <= IST hour < hour_to; weekday 0 = Monday). Also returns the totals of the matching videos."""
    ensure_topics(db)
    w = _video_filters(channel, topic, fmt, q, start, end, upload_id, len_min, len_max, hour_from, hour_to, weekday, kind, geo, place, sub, ids)
    order = {"views": YtVideo.views.desc(), "newest": YtVideo.published.desc(), "oldest": YtVideo.published.asc(),
             "likes": YtVideo.likes.desc(), "comments": YtVideo.comments.desc(),
             "actions": (YtVideo.likes + YtVideo.comments).desc()}.get(sort, YtVideo.views.desc())
    total, tv, tl, tc = db.execute(select(func.count(), func.sum(YtVideo.views), func.sum(YtVideo.likes), func.sum(YtVideo.comments))
                                   .select_from(YtVideo).where(*w)).one()
    rows = db.scalars(select(YtVideo).where(*w).order_by(order, YtVideo.id).offset(max(0, offset)).limit(max(1, min(limit, 200))))
    chans = [c for (c,) in db.execute(select(YtVideo.channel).distinct().order_by(YtVideo.channel))]
    before = {"views": 0, "likes": 0, "comments": 0}        # totals of the videos on earlier pages, for the running total
    if offset > 0:
        sub = select(YtVideo.views, YtVideo.likes, YtVideo.comments).where(*w).order_by(order, YtVideo.id).limit(offset).subquery()
        bv, bl, bc = db.execute(select(func.sum(sub.c.views), func.sum(sub.c.likes), func.sum(sub.c.comments))).one()
        before = {"views": int(bv or 0), "likes": int(bl or 0), "comments": int(bc or 0)}
    return {"total": total, "sums": {"views": int(tv or 0), "likes": int(tl or 0), "comments": int(tc or 0)}, "before": before, "offset": offset, "channels": chans, "topic_names": TOPIC_NAMES, "rows": [
        {"channel": v.channel, "title": v.title, "url": v.url, "published_utc": v.published.isoformat(), "day": v.day.isoformat(),
         "hour": v.hour, "minute": (v.published + IST).minute, "fmt": v.fmt, "topic": v.topic, "length_s": v.length_s,
         "views": v.views, "likes": v.likes, "comments": v.comments, "subscribers": v.subscribers, "upload_id": v.upload_id,
         "shape": v.shape, "kind": v.kind, "sub": v.sub, "geo": v.geo, "place": v.place} for v in rows]}


SH.on_change = lambda: _cache.clear()
