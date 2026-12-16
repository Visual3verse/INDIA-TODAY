"""Shorts check: is each video vertical? Asks the official YouTube Data API v3 (videos.list, part=player).

A Short is a vertical video: its player comes back taller than wide. 50 videos per request, 1 quota unit
each (free limit: 10,000 units a day). Only public video IDs are sent. The key comes from the YT_API_KEY
environment variable and is never stored in the code or the database.

After the check, Shorts and Long videos follow the shape; Live stays Live; videos not checked yet (or not
available on YouTube any more) keep the length / #shorts rule.
"""
import json
import os
import re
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
    q = urllib.parse.urlencode({"part": "player", "id": ",".join(ids), "maxHeight": 1000, "key": key})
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
        if w and h:
            out[it["id"]] = "v" if h > w else "h"
    return out


def apply_shapes(db):
    """Shorts and Long videos follow the checked shape; Live stays Live; unchecked keep the rule."""
    db.execute(update(YtVideo).where(YtVideo.fmt_guess.is_(None)).values(fmt_guess=YtVideo.fmt))
    db.execute(update(YtVideo).where(YtVideo.fmt_guess != "live", YtVideo.shape == "v").values(fmt="short"))
    db.execute(update(YtVideo).where(YtVideo.fmt_guess != "live", YtVideo.shape == "h").values(fmt="video"))
    db.execute(update(YtVideo).where(YtVideo.fmt_guess != "live", YtVideo.shape.is_(None) | (YtVideo.shape == "x"))
               .values(fmt=YtVideo.fmt_guess))
    db.commit()


def _todo(db):
    return db.execute(select(YtVideo.id, YtVideo.url)
                      .where(YtVideo.shape.is_(None), func.coalesce(YtVideo.fmt_guess, YtVideo.fmt) != "live")).all()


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
                    shape = got.get(vid, "x")                    # not returned: private, deleted or blocked
                    db.execute(update(YtVideo).where(YtVideo.id.in_(by_vid[vid])).values(shape=shape))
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
    return {**STATE, "has_key": bool(api_key()), "vertical": counts.get("v", 0), "horizontal": counts.get("h", 0),
            "unavailable": counts.get("x", 0), "unchecked": todo,
            "now_short": int(moved[0] or 0), "now_long": int(moved[1] or 0)}


@router.post("/start")
def start_check():
    if not api_key():
        raise HTTPException(400, "No YouTube API key. Set YT_API_KEY on the server (see README).")
    if STATE["running"]:
        return status()
    start()
    return status()
