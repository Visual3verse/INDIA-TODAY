"""YouTube check: for each video, its shape (vertical = Short) and how it was published (upload, premiere,
live stream). Asks the official YouTube Data API v3: videos.list with part=player,snippet,contentDetails,
liveStreamingDetails. 50 videos per request, 1 quota unit each (free limit: 10,000 units a day). Only public
video IDs are sent. The key comes from the YT_API_KEY environment variable, never the code or the database.

kind, from liveStreamingDetails (only broadcasts have it) and the gap between the broadcast and the video:
  upload          no live details: a normal upload
  live_now        broadcasting at the time of the check;   upcoming: scheduled, not started
  nosave   was broadcast live, but the saved video is under 1 minute: the recording was not kept
  premiere        broadcast 45 s to 11 min longer than the video: the premiere countdown before it plays
                  (a live stream trimmed by that much would look the same: a close estimate)
  stream          was broadcast live and is saved as a video (streams over 12 hours keep only ~12 hours)
  gone            not returned: deleted, private or blocked

Formats then: live streams (stream, nosave, live_now, upcoming) are Live; uploads and premieres are
Shorts when vertical and Long videos when horizontal; videos not checked yet keep the length / #shorts rule.
"""
import json
import os
import re
from datetime import datetime as _dt
import threading
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from fastapi import APIRouter, HTTPException
from sqlalchemy import case, func, select, update

from .db import SessionLocal
from .models import YtVideo

router = APIRouter(prefix="/api/yt/shapes")
API = "https://www.googleapis.com/youtube/v3/videos"
_ID = re.compile(r"(?:v=|youtu\.be/|/shorts/)([A-Za-z0-9_-]{6,20})")
STATE = {"running": False, "done": 0, "todo": 0, "error": None, "started": None, "finished": None}
_lock = threading.Lock()
on_change = lambda: None            # set by youtube.py: clears its summaries


def api_key() -> str:
    return os.getenv("YT_API_KEY", "").strip()


def video_id(url: str) -> str | None:
    m = _ID.search(url or "")
    return m.group(1) if m else None


class Fatal(RuntimeError):
    """Quota used up, bad key, API not enabled: no point retrying."""


def fetch_with_retry(ids: list[str], key: str, tries: int = 4) -> dict[str, str]:
    """Network hiccups and Google's 5xx are retried (1, 2, 4 s); quota and key problems stop the check."""
    import time
    for n in range(tries):
        try:
            return fetch_shapes(ids, key)
        except Fatal:
            raise
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(2 ** n)


def fetch_shapes(ids: list[str], key: str) -> dict[str, str]:
    """{video id: 'v' | 'h'} for the ids YouTube returns. Raises RuntimeError with Google's reason on errors."""
    q = urllib.parse.urlencode({"part": "player,snippet,contentDetails,liveStreamingDetails", "id": ",".join(ids),
                                "maxHeight": 1000, "key": key})
    try:
        with urllib.request.urlopen(f"{API}?{q}", timeout=30) as r:
            data = json.load(r)
    except urllib.error.HTTPError as e:
        try:
            reason = json.load(e).get("error", {}).get("errors", [{}])[0].get("reason", "")
        except Exception:
            reason = ""
        msg = f"YouTube API {e.code} {reason}".strip()
        raise (Fatal(msg) if e.code in (400, 401, 403) else RuntimeError(msg))
    out = {}
    for it in data.get("items", []):
        p = it.get("player") or {}
        w, h = int(p.get("embedWidth") or 0), int(p.get("embedHeight") or 0)
        out[it["id"]] = {"shape": ("v" if h > w else "h") if w and h else None, "kind": kind_of(it)}
    return out


def _secs(iso: str | None) -> int | None:
    m = re.match(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$", iso or "")
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s


def _ts(x: str | None):
    return _dt.fromisoformat(x.replace("Z", "+00:00")) if x else None


def kind_of(item: dict) -> str:
    """How the video was published (see the module notes)."""
    live = item.get("liveStreamingDetails")
    bc = (item.get("snippet") or {}).get("liveBroadcastContent")
    if bc == "live":
        return "live_now"
    if bc == "upcoming":
        return "upcoming"
    if not live:
        return "upload"
    dur = _secs((item.get("contentDetails") or {}).get("duration"))
    a, b = _ts(live.get("actualStartTime")), _ts(live.get("actualEndTime"))
    if not (a and b) or dur is None:
        return "stream"
    span = (b - a).total_seconds()
    if dur < 60 and span > 300:
        return "nosave"
    if 45 <= span - dur <= 660:
        return "premiere"
    return "stream"


LIVE_KINDS = ("stream", "nosave", "live_now", "upcoming")
BUCKETS = ("posts", "short", "upload", "premiere", "saved", "nosave", "now")


def bucket(kind, fmt) -> str:
    """Upload-page groups: Shorts, simple long uploads, premieres, live kept as video, live not saved, live now."""
    if kind in ("live_now", "upcoming"):
        return "now"
    if kind == "nosave":
        return "nosave"
    if kind == "stream" or (fmt == "live" and kind in (None, "gone")):
        return "saved"
    if fmt == "short":
        return "short"
    if kind == "premiere":
        return "premiere"
    return "upload"


def apply_shapes(db):
    """Live streams are Live; uploads and premieres follow the shape; not checked or gone keep the rule."""
    db.execute(update(YtVideo).where(YtVideo.fmt_guess.is_(None)).values(fmt_guess=YtVideo.fmt))
    db.execute(update(YtVideo).where(YtVideo.kind.in_(LIVE_KINDS)).values(fmt="live"))
    # uploads and premieres follow their shape; so do videos whose shape is known from an earlier check
    # but whose publish kind is not (yet): a half-finished check must never undo earlier results
    by_shape = YtVideo.kind.in_(("upload", "premiere")) | (
        (YtVideo.kind.is_(None) | (YtVideo.kind == "gone")) & (YtVideo.fmt_guess != "live"))
    db.execute(update(YtVideo).where(by_shape, YtVideo.shape == "v").values(fmt="short"))
    db.execute(update(YtVideo).where(by_shape, YtVideo.shape == "h").values(fmt="video"))
    # only videos with no usable answer at all keep the length rule
    no_answer = (YtVideo.kind.is_(None) | (YtVideo.kind == "gone")) & (YtVideo.shape.is_(None) | (YtVideo.shape == "x"))
    db.execute(update(YtVideo).where(no_answer).values(fmt=YtVideo.fmt_guess))
    db.commit()


def _todo(db):
    """Videos without a kind yet; live now / upcoming are asked again (they may have ended)."""
    return db.execute(select(YtVideo.id, YtVideo.url)
                      .where(YtVideo.kind.is_(None) | YtVideo.kind.in_(("live_now", "upcoming")))).all()


def _run(key: str):
    try:
        with SessionLocal() as db:
            rows = _todo(db)
        STATE.update(todo=len(rows), done=0)
        by_vid = {}
        for i, u in rows:
            vid = video_id(u)
            by_vid.setdefault(vid, []).append(i) if vid else None
        vids = list(by_vid)
        batches = [vids[i:i + 50] for i in range(0, len(vids), 50)]

        def one(batch):
            if STATE["error"]:
                return
            try:
                got = fetch_with_retry(batch, key)
            except Fatal:
                raise
            except Exception:                                    # still failing after retries: leave these unchecked
                return
            with SessionLocal() as db:
                for vid in batch:
                    g = got.get(vid)                             # not returned: private, deleted or blocked
                    vals = {"shape": g["shape"] or "x", "kind": g["kind"]} if g else {"shape": "x", "kind": "gone"}
                    db.execute(update(YtVideo).where(YtVideo.id.in_(by_vid[vid])).values(**vals))
                db.commit()
            with _lock:
                STATE["done"] += sum(len(by_vid[v]) for v in batch)

        with ThreadPoolExecutor(max_workers=4) as ex:
            for fut in [ex.submit(one, b) for b in batches]:
                try:
                    fut.result()
                except Exception as e:                           # quota used up, bad key …: stop, keep what we have
                    STATE["error"] = str(e)
        with SessionLocal() as db:
            apply_shapes(db)
    except Exception as e:
        STATE["error"] = str(e)
    finally:
        STATE.update(running=False, finished=datetime.utcnow().isoformat())
        on_change()


def start(background: bool = True) -> bool:
    key = api_key()
    if not key or STATE["running"]:
        return False
    STATE.update(running=True, done=0, todo=0, error=None, started=datetime.utcnow().isoformat(), finished=None)
    if background:
        threading.Thread(target=_run, args=(key,), daemon=True).start()
    else:
        _run(key)
    return True


@router.get("")
def status():
    with SessionLocal() as db:
        counts = dict(db.execute(select(YtVideo.shape, func.count()).group_by(YtVideo.shape)).all())
        moved = db.execute(select(
            func.sum(case(((YtVideo.fmt_guess == "video") & (YtVideo.fmt == "short"), 1), else_=0)),
            func.sum(case(((YtVideo.fmt_guess == "short") & (YtVideo.fmt == "video"), 1), else_=0)))).one()
        todo = len(_todo(db)) if not STATE["running"] else None
        kinds = dict(db.execute(select(YtVideo.kind, func.count()).group_by(YtVideo.kind)).all())
        per = {}
        for c, k, f, n in db.execute(select(YtVideo.channel, YtVideo.kind, YtVideo.fmt, func.count())
                                     .group_by(YtVideo.channel, YtVideo.kind, YtVideo.fmt)):
            row = per.setdefault(c, {b: 0 for b in BUCKETS})
            row[bucket(k, f)] += n
            row["posts"] += n
    return {**STATE, "has_key": bool(api_key()), "vertical": counts.get("v", 0), "horizontal": counts.get("h", 0),
            "unavailable": counts.get("x", 0), "unchecked": todo,
            "now_short": int(moved[0] or 0), "now_long": int(moved[1] or 0),
            "kinds": {k or "unchecked": v for k, v in kinds.items()},
            "by_channel": per}


@router.post("/start")
def start_check():
    if not api_key():
        raise HTTPException(400, "No YouTube API key. Set YT_API_KEY on the server (see README).")
    if STATE["running"]:
        return status()
    start()
    return status()
