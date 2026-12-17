"""Viral stories: which big stories every channel covered, who was first, and what we missed.

There is no story field in the file, so stories are found from titles:
1. Words: each title is cleaned (show names, anchors, generic hashtags removed), split into words, and
   common words (का, की, news, live …) are dropped. A word is *distinctive* when it appears in few titles.
2. Seeds: the most-viewed videos of the period are the viral candidates.
3. A story collects every video (any channel) published within 3 days of its seed whose title shares
   at least two of the seed's distinctive words. Seeds already inside a bigger story are skipped.
4. Per story and channel: first video (IST), videos, views and the biggest video. The story's first
   channel, when we covered it and how late, or that we missed it.
It is a close estimate: two stories that share two unusual words can be joined, and a story told with
completely different words is not found.
"""
import math
import re
from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import get_db
from .models import YtUpload, YtVideo
from .topics import _clean, classify

router = APIRouter(prefix="/api/yt")
IST = timedelta(hours=5, minutes=30)
_cache: dict = {}

STOP = set("""
का की के को में है हैं से पर और ने भी यह वह ये वो क्या क्यों कैसे कब कहां कौन एक दो तीन बड़ा बड़ी बड़े खबर खबरें ख़बर समाचार न्यूज़ लाइव वीडियो
तक हुआ हुई हुए हो होगा होगी रहे रहा रही गया गई गए किया किए कर करते करने करें बाद पहले साथ लिए लेकर दिया दी दिए अब आज कल फिर बोले बोला बोली कहा
मचा मची सबसे कुछ सब नहीं नही अपने अपनी उनके उनकी इस उस जो जब तो ही या एक नया नई नए बात बयान मामले मामला सामने आया आई देखिए देखें जानिए पूरी पूरा
the a an of to in on at for and or is are was be by with from as this that it its live news video videos breaking latest update updates hindi today big
full show episode exclusive shorts short viral trending top new now day said says how why what who when vs ji
""".split())
_WORD = re.compile(r"[a-z0-9]+|[ऀ-ॿ]+")


def words(title: str) -> set[str]:
    t = _clean(title or "").lower()
    t = re.sub(r"#\S+", " ", t)
    return {w for w in _WORD.findall(t) if w not in STOP and len(w) >= 3 and not w.isdigit()}


def find_stories(rows, seeds: int = 300):
    """[(seed index, member indices, distinctive words)] for the biggest videos, biggest first (see module notes)."""
    W = [words(r.title) for r in rows]
    df = Counter(w for ws in W for w in ws)
    n_docs = len(rows)
    rare_max = max(30, int(n_docs * 0.004))            # a distinctive word is in at most ~0.4% of titles
    idf = {w: math.log(n_docs / c) for w, c in df.items()}
    index = defaultdict(list)
    for i, ws in enumerate(W):
        for w in ws:
            if 3 <= df[w] <= rare_max:
                index[w].append(i)
    order = sorted(range(n_docs), key=lambda i: rows[i].views, reverse=True)
    taken = set()
    out = []
    for i in order[:max(20, min(seeds, 1000))]:
        if i in taken:
            continue
        sig = sorted((w for w in W[i] if 3 <= df[w] <= rare_max), key=lambda w: -idf[w])[:6]
        if len(sig) < 2:
            continue
        t0 = rows[i].published
        hits = Counter()
        for w in sig:
            for j in index[w]:
                hits[j] += 1
        members = [j for j, c in hits.items() if c >= 2 and abs((rows[j].published - t0).total_seconds()) <= 3 * 86400]
        if i not in members:
            members.append(i)
        members = [j for j in members if j not in taken] or [i]
        taken.update(members)
        out.append((i, members, sig))
    return out


@router.get("/viral")
def viral(start: str | None = None, end: str | None = None, fmt: str = "", seeds: int = 300, channel: str = "Aaj Tak",
          db: Session = Depends(get_db)):
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        return {"empty": True}
    s, e = (date.fromisoformat(start) if start else lo), (date.fromisoformat(end) if end else hi)
    key = (s, e, fmt, seeds, channel, db.scalar(select(func.max(YtUpload.id))), db.scalar(select(func.count()).select_from(YtVideo)))
    if key in _cache:
        return _cache[key]
    q = select(YtVideo.id, YtVideo.channel, YtVideo.title, YtVideo.url, YtVideo.published, YtVideo.views, YtVideo.likes,
               YtVideo.comments, YtVideo.fmt, YtVideo.topic, YtVideo.geo, YtVideo.place).where(YtVideo.day >= s, YtVideo.day <= e)
    if fmt in ("short", "video", "live"):
        q = q.where(YtVideo.fmt == fmt)
    rows = db.execute(q).all()
    if not rows:
        return {"empty": True}
    stories = []
    for i, members, sig in find_stories(rows, seeds):
        per = {}
        for j in members:
            r = rows[j]
            c = per.setdefault(r.channel, {"videos": 0, "views": 0, "likes": 0, "comments": 0, "first": r.published, "top": r})
            c["videos"] += 1; c["views"] += r.views; c["likes"] += r.likes; c["comments"] += r.comments
            if r.published < c["first"]:
                c["first"] = r.published
            if r.views > c["top"].views:
                c["top"] = r
        first_ch = min(per, key=lambda c: per[c]["first"])
        first_t = per[first_ch]["first"]
        ours = per.get(channel)
        lag = round((ours["first"] - first_t).total_seconds() / 3600, 1) if ours else None
        seed = rows[i]
        tp, geo, place = classify(seed.title)
        stories.append({
            "title": seed.title, "url": seed.url, "seed_channel": seed.channel, "seed_views": seed.views,
            "words": sig, "topic": seed.topic or tp, "geo": seed.geo or geo, "place": seed.place or place,
            "first_channel": first_ch, "first_ist": (first_t + IST).isoformat(timespec="minutes"),
            "ours": bool(ours), "our_first_ist": (ours["first"] + IST).isoformat(timespec="minutes") if ours else None,
            "lag_hours": lag, "channels_covering": len(per),
            "status": "missed" if not ours else "first" if first_ch == channel else ("late" if lag and lag > 2 else "on time"),
            "channels": sorted([{"channel": c, "videos": v["videos"], "views": v["views"], "likes": v["likes"], "comments": v["comments"],
                                 "first_ist": (v["first"] + IST).isoformat(timespec="minutes"),
                                 "top_title": v["top"].title, "top_url": v["top"].url, "top_views": v["top"].views}
                                for c, v in per.items()], key=lambda x: x["first_ist"]),
        })
    multi = [st for st in stories if st["channels_covering"] >= 2]
    out = {"empty": False, "start": s.isoformat(), "end": e.isoformat(), "channel": channel, "stories": multi[:150],
           "single": [st for st in stories if st["channels_covering"] < 2][:50],
           "summary": {"stories": len(multi), "covered": sum(st["ours"] for st in multi), "first": sum(st["status"] == "first" for st in multi),
                       "late": sum(st["status"] == "late" for st in multi), "missed": sum(st["status"] == "missed" for st in multi)}}
    _cache.clear()
    _cache[key] = out
    return out
