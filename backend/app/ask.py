"""Ask AI: type a question about the YouTube data, get an answer, a chart and the table behind it.

How it works (the model never touches the database and never makes up numbers):
1. A local model (Qwen3 4B Instruct through Ollama, on this computer: nothing leaves it) turns the question
   into a small JSON *plan*: what to measure, how to group it, which filters, which chart.
2. The plan is checked against fixed lists (metrics, groupings, channels, categories ...) and corrected with
   simple rules read from the question itself (named channels, "every day", Shorts / Long form / Live).
3. The server runs the plan on the stored videos and builds the chart and the table.
4. The model writes two or three sentences from the computed table only. If the model is not reachable,
   a plain summary is written instead.
Settings: OLLAMA_URL (default http://localhost:11434; in Docker http://host.docker.internal:11434) and
OLLAMA_MODEL (default qwen3:4b-instruct-2507-q4_K_M).
"""
import json
import os
import re
import statistics as st
import urllib.request
from collections import defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import get_db
from .models import YtVideo
from .topics import SUB_NAMES, TOPIC_NAMES
from .youtube import FINE, fine_bucket

router = APIRouter(prefix="/api/yt")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://localhost:11434").rstrip("/")
MODEL = os.environ.get("OLLAMA_MODEL", "qwen3:4b-instruct-2507-q4_K_M")

METRICS = {   # key: (English, Hindi)
    "posts": ("Posts", "पोस्ट"), "views": ("Views", "व्यूज़"), "likes": ("Likes", "लाइक"), "comments": ("Comments", "कमेंट"),
    "actions": ("Likes + Comments", "लाइक + कमेंट"), "views_per_post": ("Views per post", "प्रति पोस्ट व्यूज़"),
    "likes_per_post": ("Likes per post", "प्रति पोस्ट लाइक"), "comments_per_post": ("Comments per post", "प्रति पोस्ट कमेंट"),
    "median_views": ("Typical views (median)", "आम व्यूज़ (मध्यिका)"), "share_100k": ("Share above 100K views %", "1 लाख+ व्यूज़ का हिस्सा %"),
}
GROUPS = {
    "channel": ("Channel", "चैनल"), "format": ("Format", "फ़ॉर्मेट"), "category": ("Category", "कैटेगरी"), "part": ("Part of category", "कैटेगरी का हिस्सा"),
    "day": ("Day", "दिन"), "week": ("Week", "हफ़्ता"), "month": ("Month", "महीना"), "hour": ("Hour (IST)", "घंटा (IST)"),
    "weekday": ("Weekday", "हफ़्ते का दिन"), "length": ("Video length", "वीडियो की लंबाई"), "published_as": ("Published as", "कैसे पब्लिश"),
    "place": ("State", "राज्य"), "scope": ("Local / national / world", "स्थानीय / राष्ट्रीय / दुनिया"),
}
TIME_GROUPS = {"day", "week", "month", "hour", "weekday", "length"}
FORMATS = {"short": ("Shorts", "शॉर्ट्स"), "video": ("Long form", "लंबे वीडियो"), "live": ("Live", "लाइव")}
KINDS = {"upload": "normal upload", "premiere": "premiere", "stream": "live kept as video", "nosave": "live not saved", "live_now": "live now"}
WD = [("Mon", "सोम"), ("Tue", "मंगल"), ("Wed", "बुध"), ("Thu", "गुरु"), ("Fri", "शुक्र"), ("Sat", "शनि"), ("Sun", "रवि")]
TOPIC_KEYS = [k for k, _, _ in TOPIC_NAMES]
SUB_KEYS = sorted({k for _, k, _, _ in SUB_NAMES} | {"other"})
CH_ALIASES = {   # words in a question -> channel
    "aaj tak": "Aaj Tak", "aajtak": "Aaj Tak", "आज तक": "Aaj Tak", "abp": "ABP News", "एबीपी": "ABP News", "news18": "News18 India",
    "न्यूज़18": "News18 India", "न्यूज18": "News18 India", "ndtv": "NDTV INDIA", "एनडीटीवी": "NDTV INDIA", "zee": "Zee News", "ज़ी": "Zee News",
    "जी न्यूज": "Zee News", "india tv": "India TV", "इंडिया टीवी": "India TV", "republic": "Republic Bharat", "रिपब्लिक": "Republic Bharat",
    "news24": "News24", "news 24": "News24", "न्यूज़24": "News24", "tv9": "TV9 Bharatvarsh", "टीवी9": "TV9 Bharatvarsh",
    "dd news": "DD News", "डीडी": "DD News", "times now": "Times Now Navbharat", "navbharat": "Times Now Navbharat", "टाइम्स नाउ": "Times Now Navbharat",
}


CAT_WORDS = {   # words in a question -> category
    "crime": "crime", "अपराध": "crime", "क्राइम": "crime", "politic": "politics", "राजनीति": "politics", "election": "politics", "चुनाव": "politics",
    "religion": "religion", "धर्म": "religion", "festival": "religion", "त्योहार": "religion", "astrolog": "religion", "ज्योतिष": "religion",
    "sport": "sports", "खेल": "sports", "cricket": "sports", "क्रिकेट": "sports", "entertainment": "entertainment", "मनोरंजन": "entertainment",
    "bollywood": "entertainment", "बॉलीवुड": "entertainment", "business": "business", "बिज़नेस": "business", "बिजनेस": "business", "money": "business",
    "weather": "weather", "मौसम": "weather", "pollution": "weather", "प्रदूषण": "weather", "health": "health", "सेहत": "health", "स्वास्थ्य": "health",
    "tech": "tech", "education": "tech", "शिक्षा": "tech", "world": "world", "दुनिया": "world", "international": "world", "विदेश": "world",
    "accident": "accident", "हादसे": "accident", "हादसा": "accident", "disaster": "accident", "defence": "security", "terror": "security",
    "आतंक": "security", "सेना": "security", "army": "security", "civic": "civic", "viral": "viral", "वायरल": "viral", "bulletin": "bulletin",
}


class Ask(BaseModel):
    question: str
    lang: str = "en"
    start: str | None = None
    end: str | None = None


# ---------------- the model ----------------
def _schema(channels):
    arr = lambda items: {"type": "array", "items": items}
    return {"type": "object", "properties": {
        "mode": {"type": "string", "enum": ["aggregate", "videos"]},
        "metric": {"type": "string", "enum": list(METRICS)},
        "group_by": arr({"type": "string", "enum": list(GROUPS)}),
        "channels": arr({"type": "string", "enum": channels}),
        "formats": arr({"type": "string", "enum": list(FORMATS)}),
        "categories": arr({"type": "string", "enum": TOPIC_KEYS}),
        "parts": arr({"type": "string", "enum": SUB_KEYS}),
        "published_as": arr({"type": "string", "enum": list(KINDS)}),
        "start": {"type": "string"}, "end": {"type": "string"},
        "hour_from": {"type": "integer"}, "hour_to": {"type": "integer"},
        "weekdays": arr({"type": "integer"}),
        "min_length_s": {"type": "integer"}, "max_length_s": {"type": "integer"},
        "title_contains": {"type": "string"},
        "sort": {"type": "string", "enum": ["desc", "asc"]},
        "limit": {"type": "integer"},
        "chart": {"type": "string", "enum": ["bar", "line", "pie", "table"]},
        "title": {"type": "string"},
    }, "required": ["mode", "metric", "group_by", "chart", "title"]}


def _system(channels, start, end):
    cats = ", ".join(f"{k} ({en})" for k, en, _ in TOPIC_NAMES)
    parts = "; ".join(f"{t}: " + ", ".join(k for tt, k, _, _ in SUB_NAMES if tt == t) for t in dict.fromkeys(t for t, *_ in SUB_NAMES))
    return f"""You turn a question about YouTube videos of Hindi news channels into a JSON query plan. Reply with JSON only.
Data: one row per video, published {start} to {end} (India time). Our channel is Aaj Tak.
Channels: {", ".join(channels)}.
formats: short = Shorts, video = Long form (normal uploads and premieres), live = Live streams. Use a format only if the question names it.
categories: {cats}.
parts (sub-categories): {parts}.
published_as: upload, premiere, stream (live kept as video), nosave (live not saved), live_now.
metric: posts, views, likes, comments, actions (likes+comments), views_per_post, likes_per_post, comments_per_post, median_views (typical video), share_100k.
group_by (0 to 2 items; the first is the x-axis, the second makes one series per value): channel, format, category, part, day, week, month, hour, weekday, length, published_as, place (state), scope (local/national/world).
mode "videos" lists single videos (top videos, biggest videos, examples) instead of totals.
weekdays: 0 = Monday ... 6 = Sunday. hours are IST 0-23. Dates are YYYY-MM-DD.
chart: line for day/week/month/hour trends, pie only for shares of a whole with few parts, table when asked for a table, else bar.
Rules: comparing named channels over time or by hour => group_by [time, "channel"] and list those channels. "every day", "daily", "हर दिन", "रोज़" => group_by "day". Keep title short, in the question's language.
Examples:
Q: Which channel got the most views on Shorts? => {{"mode":"aggregate","metric":"views","group_by":["channel"],"formats":["short"],"sort":"desc","chart":"bar","title":"Shorts views by channel"}}
Q: How did Aaj Tak live views go day by day? => {{"mode":"aggregate","metric":"views","group_by":["day"],"channels":["Aaj Tak"],"formats":["live"],"chart":"line","title":"Aaj Tak live views per day"}}
Q: compare likes of aaj tak and abp news by hour => {{"mode":"aggregate","metric":"likes","group_by":["hour","channel"],"channels":["Aaj Tak","ABP News"],"chart":"line","title":"Likes by hour: Aaj Tak vs ABP News"}}
Q: top 10 Aaj Tak crime videos => {{"mode":"videos","metric":"views","group_by":[],"channels":["Aaj Tak"],"categories":["crime"],"limit":10,"sort":"desc","chart":"table","title":"Top Aaj Tak crime videos"}}
Q: आज तक की कैटेगरी के हिसाब से पोस्ट => {{"mode":"aggregate","metric":"posts","group_by":["category"],"channels":["Aaj Tak"],"chart":"bar","title":"आज तक: कैटेगरी के हिसाब से पोस्ट"}}
Q: which parts of politics get most views per post for each channel => {{"mode":"aggregate","metric":"views_per_post","group_by":["part","channel"],"categories":["politics"],"chart":"bar","title":"Politics parts: views per post by channel"}}
Q: share of shorts, long form and live in Aaj Tak posts => {{"mode":"aggregate","metric":"posts","group_by":["format"],"channels":["Aaj Tak"],"chart":"pie","title":"Aaj Tak posts by format"}}"""


def _llm(messages, fmt=None, num_predict=400, timeout=180):
    body = {"model": MODEL, "messages": messages, "stream": False, "options": {"temperature": 0, "num_predict": num_predict}}
    if fmt is not None:
        body["format"] = fmt
    req = urllib.request.Request(f"{OLLAMA_URL}/api/chat", json.dumps(body).encode(), {"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)["message"]["content"]


@router.get("/ask/status")
def status():
    try:
        with urllib.request.urlopen(f"{OLLAMA_URL}/api/tags", timeout=4) as r:
            names = [m["name"] for m in json.load(r).get("models", [])]
        return {"ok": MODEL in names, "reachable": True, "model": MODEL, "url": OLLAMA_URL, "installed": MODEL in names}
    except Exception as e:
        return {"ok": False, "reachable": False, "model": MODEL, "url": OLLAMA_URL, "error": type(e).__name__}


# ---------------- checking the plan ----------------
def _find_channels(q, channels):
    t = " " + q.lower() + " "
    found = []
    for alias, ch in CH_ALIASES.items():
        if alias in t and ch in channels and ch not in found:
            found.append(ch)
    return found


def clean_plan(p: dict, question: str, channels: list[str], start: date, end: date) -> dict:
    """Keep only known values, then correct the plan with what the question itself says."""
    q = question.lower()
    keep = lambda xs, ok: [x for x in (xs or []) if x in ok]
    out = {
        "mode": p.get("mode") if p.get("mode") in ("aggregate", "videos") else "aggregate",
        "metric": p.get("metric") if p.get("metric") in METRICS else "views",
        "group_by": list(dict.fromkeys(keep(p.get("group_by"), GROUPS)))[:2],
        "channels": keep(p.get("channels"), channels),
        "formats": keep(p.get("formats"), FORMATS),
        "categories": keep(p.get("categories"), TOPIC_KEYS),
        "parts": keep(p.get("parts"), SUB_KEYS),
        "published_as": keep(p.get("published_as"), KINDS),
        "weekdays": [w for w in (p.get("weekdays") or []) if isinstance(w, int) and 0 <= w <= 6],
        "sort": p.get("sort") if p.get("sort") in ("asc", "desc") else "desc",
        "chart": p.get("chart") if p.get("chart") in ("bar", "line", "pie", "table") else "bar",
        "title": str(p.get("title") or question)[:120],
        "title_contains": str(p.get("title_contains") or "")[:60],
    }
    for k in ("hour_from", "hour_to", "min_length_s", "max_length_s"):
        v = p.get(k)
        out[k] = v if isinstance(v, int) and v >= 0 else None
    lim = p.get("limit")
    out["limit"] = max(1, min(int(lim), 200)) if isinstance(lim, int) and lim > 0 else None
    for k, dflt in (("start", start), ("end", end)):
        try:
            d = date.fromisoformat(str(p.get(k)))
            out[k] = min(max(d, start), end).isoformat()
        except ValueError:
            out[k] = dflt.isoformat()
    # --- what the question itself says ---
    named = _find_channels(q, channels)
    if named and not out["channels"]:
        out["channels"] = named
    if named:
        out["channels"] = [c for c in out["channels"] if c in named] or named
    fmt_words = {"short": ("short", "शॉर्ट"), "live": ("live", "लाइव"), "video": ("long", "लंबे", "लंबी", "regular", "सामान्य वीडियो", "premiere", "प्रीमियर")}
    said = [f for f, ws in fmt_words.items() if any(w in q for w in ws)]
    out["formats"] = [] if "format" in out["group_by"] else ([f for f in out["formats"] if f in said] or said)
    cats = list(dict.fromkeys(c for w, c in CAT_WORDS.items() if w in q))
    if cats and not out["categories"] and "category" not in out["group_by"]:
        out["categories"] = cats[:2]
    tc = out["title_contains"].lower()
    if tc and (any(a in tc or tc in a for a in CH_ALIASES) or any(w in tc for w in CAT_WORDS) or tc in q and len(tc) < 4):
        out["title_contains"] = ""
    if any(w in q for w in ("every day", "daily", "day by day", "per day", "हर दिन", "रोज़", "रोजाना", "रोज़ाना", "दिन-ब-दिन", "दिन के हिसाब")) and not set(out["group_by"]) & TIME_GROUPS:
        out["group_by"] = ["day"] + out["group_by"][:1]
    if any(w in q for w in ("by hour", "hourly", "each hour", "घंटे")) and "hour" not in out["group_by"]:
        out["group_by"] = ["hour"] + [g for g in out["group_by"] if g not in TIME_GROUPS][:1]
    if len(out["channels"]) >= 2 and out["group_by"] and out["group_by"][0] != "channel" and "channel" not in out["group_by"]:
        out["group_by"] = [out["group_by"][0], "channel"]
    if out["mode"] == "aggregate" and not out["group_by"]:
        out["group_by"] = ["channel"] if len(out["channels"]) != 1 else ["format"]
    if out["group_by"] and out["group_by"][0] in ("day", "week", "month", "hour") and out["chart"] in ("bar", "pie"):
        out["chart"] = "line"
    if out["chart"] == "pie" and len(out["group_by"]) > 1:
        out["chart"] = "bar"
    if "format" in out["group_by"]:
        out["formats"] = []
    if out["mode"] == "videos":
        out["group_by"], out["chart"] = [], "table"
        out["limit"] = out["limit"] or 20
    return out


# ---------------- running the plan ----------------
def _filters(pl):
    w = [YtVideo.day >= date.fromisoformat(pl["start"]), YtVideo.day <= date.fromisoformat(pl["end"])]
    if pl["channels"]:
        w.append(YtVideo.channel.in_(pl["channels"]))
    if pl["formats"]:
        w.append(YtVideo.fmt.in_(pl["formats"]))
    if pl["categories"]:
        w.append(YtVideo.topic.in_(pl["categories"]))
    if pl["parts"]:
        w.append(YtVideo.sub.in_(pl["parts"]))
    if pl["published_as"]:
        w.append(YtVideo.kind.in_(pl["published_as"]))
    if pl["weekdays"]:
        w.append(YtVideo.weekday.in_(pl["weekdays"]))
    if pl["hour_from"] is not None:
        w.append(YtVideo.hour >= pl["hour_from"])
    if pl["hour_to"] is not None:
        w.append(YtVideo.hour <= pl["hour_to"])
    if pl["min_length_s"] is not None:
        w.append(YtVideo.length_s >= pl["min_length_s"])
    if pl["max_length_s"] is not None:
        w.append(YtVideo.length_s <= pl["max_length_s"])
    if pl["title_contains"]:
        w.append(YtVideo.title.ilike(f"%{pl['title_contains']}%"))
    return w


def _key(g, r):
    if g == "channel": return r.channel
    if g == "format": return r.fmt
    if g == "category": return r.topic or "other"
    if g == "part": return f"{r.topic}|{r.sub or 'other'}"
    if g == "day": return r.day.isoformat()
    if g == "week": return (r.day - timedelta(days=r.day.weekday())).isoformat()
    if g == "month": return r.day.strftime("%Y-%m")
    if g == "hour": return r.hour
    if g == "weekday": return r.weekday
    if g == "length": return fine_bucket(r.length_s)
    if g == "published_as": return r.kind or "unchecked"
    if g == "place": return r.place or "—"
    if g == "scope": return r.geo or "national"


TN = {k: (en, hi) for k, en, hi in TOPIC_NAMES}
SN = {f"{t}|{k}": (en, hi) for t, k, en, hi in SUB_NAMES}
FINE_ORDER = {b: i for i, (b, _) in enumerate(FINE)}


def label(g, k, lang):
    i = 1 if lang == "hi" else 0
    if g == "format": return FORMATS.get(k, (k, k))[i]
    if g == "category": return TN.get(k, (k, k))[i]
    if g == "part":
        t, s = k.split("|")
        return f"{TN.get(t, (t, t))[i]} · {SN.get(k, ('Other', 'अन्य'))[i]}"
    if g == "weekday": return WD[k][i]
    if g == "hour": return f"{k:02d}:00"
    if g == "published_as": return KINDS.get(k, k)
    return str(k)


def value(metric, o):
    n = o["n"]
    if metric == "posts": return n
    if metric in ("views", "likes", "comments"): return o[metric]
    if metric == "actions": return o["likes"] + o["comments"]
    if metric == "views_per_post": return round(o["views"] / n, 1) if n else None
    if metric == "likes_per_post": return round(o["likes"] / n, 2) if n else None
    if metric == "comments_per_post": return round(o["comments"] / n, 2) if n else None
    if metric == "median_views": return st.median(o["vs"]) if o["vs"] else None
    if metric == "share_100k": return round(sum(v >= 100_000 for v in o["vs"]) / n * 100, 2) if n else None


def run_plan(pl, db, lang="en"):
    w = _filters(pl)
    if pl["mode"] == "videos":
        order = {"views": YtVideo.views, "likes": YtVideo.likes, "comments": YtVideo.comments, "actions": YtVideo.likes + YtVideo.comments}.get(pl["metric"], YtVideo.views)
        rows = db.scalars(select(YtVideo).where(*w).order_by(order.asc() if pl["sort"] == "asc" else order.desc(), YtVideo.id).limit(pl["limit"])).all()
        total = db.scalar(select(func.count()).select_from(YtVideo).where(*w))
        return {"kind": "videos", "total": total, "rows": [
            {"channel": v.channel, "title": v.title, "url": v.url, "day": v.day.isoformat(), "format": label("format", v.fmt, lang),
             "category": label("category", v.topic or "other", lang), "views": v.views, "likes": v.likes, "comments": v.comments} for v in rows]}
    gs = pl["group_by"]
    cols = select(YtVideo.channel, YtVideo.fmt, YtVideo.topic, YtVideo.sub, YtVideo.day, YtVideo.hour, YtVideo.weekday, YtVideo.length_s,
                  YtVideo.kind, YtVideo.place, YtVideo.geo, YtVideo.views, YtVideo.likes, YtVideo.comments).where(*w)
    agg = defaultdict(lambda: {"n": 0, "views": 0, "likes": 0, "comments": 0, "vs": []})
    n_all = 0
    for r in db.execute(cols):
        k = tuple(_key(g, r) for g in gs)
        o = agg[k]
        o["n"] += 1; o["views"] += r.views; o["likes"] += r.likes; o["comments"] += r.comments; o["vs"].append(r.views)
        n_all += 1
    m = pl["metric"]
    xs = list(dict.fromkeys(k[0] for k in agg))
    natural = gs[0] in ("day", "week", "month", "hour", "weekday", "length")
    x_tot = defaultdict(float)                      # order of the x values when there are series: by their total
    additive = m in ("posts", "views", "likes", "comments", "actions")
    for k, o in agg.items():
        x_tot[k[0]] += (value(m, o) or 0) if additive else o["views"]
    if len(gs) == 1:
        x_val = {k[0]: value(m, o) for k, o in agg.items()}
    else:   # with series: order x by total (for counts) or by the first series
        x_val = {x: x_tot[x] for x in xs}
    if natural:
        xs.sort(key=lambda x: FINE_ORDER.get(x, 0) if gs[0] == "length" else x)
    else:
        xs.sort(key=lambda x: (x_val.get(x) is None, -(x_val.get(x) or 0) if pl["sort"] == "desc" else (x_val.get(x) or 0)))
        if pl["limit"]:
            xs = xs[:pl["limit"]]
        elif len(xs) > 25:
            xs = xs[:25]
    series = []
    if len(gs) == 2:
        s_tot = defaultdict(float)
        for k, o in agg.items():
            s_tot[k[1]] += o["n"] if m == "posts" else o["views"]
        series = sorted(s_tot, key=lambda s: -s_tot[s])[:8]
    rows = []
    for x in xs:
        row = {"x": label(gs[0], x, lang), "key": x}
        if series:
            for s in series:
                o = agg.get((x, s))
                row[label(gs[1], s, lang)] = value(m, o) if o else None
        else:
            row["value"] = value(m, agg[(x,)])
            row["posts"] = agg[(x,)]["n"]
        rows.append(row)
    return {"kind": "aggregate", "rows": rows, "series": [label(gs[1], s, lang) for s in series], "series_keys": series,
            "n_videos": n_all, "x_label": GROUPS[gs[0]][1 if lang == "hi" else 0], "metric_label": METRICS[m][1 if lang == "hi" else 0]}


def plan_text(pl, lang):
    i = 1 if lang == "hi" else 0
    bits = [METRICS[pl["metric"]][i]]
    if pl["mode"] == "videos":
        bits = [("Top videos by " if i == 0 else "सबसे ज़्यादा ") + METRICS[pl["metric"]][i].lower()]
    if pl["group_by"]:
        bits.append(("by " if i == 0 else "के हिसाब से: ") + " + ".join(GROUPS[g][i] for g in pl["group_by"]))
    f = []
    if pl["channels"]: f.append(", ".join(pl["channels"]))
    if pl["formats"]: f.append(", ".join(FORMATS[x][i] for x in pl["formats"]))
    if pl["categories"]: f.append(", ".join(TN[c][i] for c in pl["categories"]))
    if pl["parts"]: f.append(", ".join(pl["parts"]))
    if pl["published_as"]: f.append(", ".join(KINDS[k] for k in pl["published_as"]))
    if pl["weekdays"]: f.append(", ".join(WD[d][i] for d in pl["weekdays"]))
    if pl["hour_from"] is not None or pl["hour_to"] is not None: f.append(f"{pl['hour_from'] or 0}:00–{pl['hour_to'] if pl['hour_to'] is not None else 23}:59 IST")
    if pl["min_length_s"] is not None or pl["max_length_s"] is not None: f.append(f"{pl['min_length_s'] or 0}–{pl['max_length_s'] or '∞'} s")
    if pl["title_contains"]: f.append(f"“{pl['title_contains']}”")
    f.append(f"{pl['start']} → {pl['end']}")
    return " · ".join(bits) + " · " + " · ".join(f)


def short(v):
    if v is None: return "–"
    a = abs(v)
    return f"{v / 1e9:.2f}B" if a >= 1e9 else f"{v / 1e6:.1f}M" if a >= 1e6 else f"{v / 1e3:.1f}K" if a >= 1e4 else (f"{v:,.0f}" if float(v).is_integer() else f"{v:,.2f}")


def facts(pl, res, lang, us="Aaj Tak"):
    """The key numbers, worked out here (the model only puts them into words)."""
    hi = lang == "hi"
    F = []
    if res["kind"] == "videos":
        F.append(("Videos that match", "मेल खाने वाले वीडियो", f"{res['total']:,}"))
        for i, v in enumerate(res["rows"][:3]):
            F.append((f"#{i + 1} by {pl['metric']}", f"#{i + 1}", f"{v['channel']}: {v['title'][:70]} ({short(v['views'])} views)"))
        return [(b if hi else a, c) for a, b, c in F]
    rows, m = res["rows"], res["metric_label"]
    if not rows:
        return []
    timeline = pl["group_by"][0] in ("day", "week", "month", "hour")
    if not res["series"]:
        vals = [(r["x"], r["value"]) for r in rows if r["value"] is not None]
        if not vals:
            return []
        top, low = max(vals, key=lambda x: x[1]), min(vals, key=lambda x: x[1])
        F += [("Highest", "सबसे ज़्यादा", f"{top[0]}: {short(top[1])}"), ("Lowest", "सबसे कम", f"{low[0]}: {short(low[1])}")]
        avg = sum(v for _, v in vals) / len(vals)
        F.append(("Average per " + res["x_label"].lower(), "औसत", short(avg)))
        if timeline and len(vals) >= 2:
            a, b = vals[0][1], vals[-1][1]
            F.append(("First → last", "पहला → आख़िरी", f"{vals[0][0]} {short(a)} → {vals[-1][0]} {short(b)}" + (f" ({(b / a - 1) * 100:+.0f}%)" if a else "")))
        if pl["group_by"][0] == "channel":
            ranked = sorted(vals, key=lambda x: -x[1])
            pos = next((i for i, x in enumerate(ranked) if x[0] == us), None)
            if pos is not None:
                F.append((f"{us}'s place", f"{us} की जगह", f"#{pos + 1} of {len(ranked)} with {short(ranked[pos][1])}"
                          + (f"; the leader has {ranked[0][1] / ranked[pos][1]:.1f}× ours" if pos and ranked[pos][1] else "")))
    else:
        tot = {}
        for sname in res["series"]:
            xs = [r.get(sname) for r in rows if r.get(sname) is not None]
            if xs:
                peak = max(rows, key=lambda r: r.get(sname) or -1)
                tot[sname] = (sum(xs) if pl["metric"] in ("posts", "views", "likes", "comments", "actions") else sum(xs) / len(xs), peak["x"], peak.get(sname))
        order = sorted(tot, key=lambda k: -tot[k][0])
        word = ("total" if pl["metric"] in ("posts", "views", "likes", "comments", "actions") else "average")
        for k in order[:4]:
            F.append((f"{k}", k, f"{word} {short(tot[k][0])}; peak at {tot[k][1]} ({short(tot[k][2])})"))
        if us in order and order.index(us) >= 4:
            F.append((us, us, f"#{order.index(us) + 1} of {len(order)}: {word} {short(tot[us][0])}"))
        elif us in order:
            F.append((f"{us}'s place", f"{us} की जगह", f"#{order.index(us) + 1} of {len(order)}"))
    F.append(("Videos counted", "गिने गए वीडियो", f"{res['n_videos']:,}"))
    return [(b if hi else a, c) for a, b, c in F]


def _plain_summary(pl, res, lang):
    hi = lang == "hi"
    if res["kind"] == "videos":
        if not res["rows"]:
            return "कोई वीडियो नहीं मिला।" if hi else "No videos match."
        v = res["rows"][0]
        return (f"{res['total']:,} वीडियो मिले; सबसे ऊपर {v['channel']}: “{v['title'][:80]}” ({v['views']:,} व्यूज़)।" if hi else
                f"{res['total']:,} videos match; the top one is {v['channel']}: “{v['title'][:80]}” ({v['views']:,} views).")
    rows = res["rows"]
    if not rows:
        return "इन शर्तों पर कोई डेटा नहीं।" if hi else "No data for these conditions."
    if res["series"]:
        return (f"{res['n_videos']:,} वीडियो से, {len(rows)} {res['x_label']} × {len(res['series'])} श्रृंखला।" if hi else
                f"Built from {res['n_videos']:,} videos: {len(rows)} {res['x_label'].lower()} values × {len(res['series'])} series.")
    top = max(rows, key=lambda r: r["value"] or 0)
    return (f"{res['n_videos']:,} वीडियो से। सबसे ज़्यादा {res['metric_label']}: {top['x']} ({top['value']:,})।" if hi else
            f"From {res['n_videos']:,} videos. Highest {res['metric_label'].lower()}: {top['x']} ({top['value']:,}).")


def _ai_summary(question, pl, res, lang, F):
    lang_name = "Hindi (Devanagari script)" if lang == "hi" else "English"
    facts_txt = "\n".join(f"- {a}: {b}" for a, b in facts(pl, res, "en"))
    msg = [{"role": "system", "content": f"You are a data analyst for Aaj Tak, an Indian TV news channel. Answer the question in {lang_name}, in 2 to 3 short sentences. "
            "Use ONLY the facts given; copy numbers exactly as written; do not calculate anything new; do not rank anything that is not ranked in the facts. No headings, no lists."},
           {"role": "user", "content": f"Question: {question}\nWhat was measured: {plan_text(pl, 'en')}\nFacts (all correct):\n{facts_txt}"}]
    return _llm(msg, num_predict=200, timeout=120).strip()


@router.post("/ask")
def ask(body: Ask, db: Session = Depends(get_db)):
    q = (body.question or "").strip()[:500]
    if not q:
        raise HTTPException(400, "Type a question.")
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        raise HTTPException(400, "No YouTube data uploaded yet.")
    s = date.fromisoformat(body.start) if body.start else lo
    e = date.fromisoformat(body.end) if body.end else hi
    channels = [c for (c,) in db.execute(select(YtVideo.channel).distinct().order_by(YtVideo.channel))]
    try:
        raw = _llm([{"role": "system", "content": _system(channels, s, e)}, {"role": "user", "content": q}], fmt=_schema(channels))
        p = json.loads(raw)
    except Exception as ex:   # the model is not running, not installed or gave no JSON
        raise HTTPException(503, f"The AI model could not answer ({type(ex).__name__}). Is Ollama running with {MODEL}?")
    pl = clean_plan(p, q, channels, s, e)
    res = run_plan(pl, db, body.lang)
    F = facts(pl, res, body.lang)
    try:
        answer, by_ai = _ai_summary(q, pl, res, body.lang, F), True
    except Exception:
        answer, by_ai = _plain_summary(pl, res, body.lang), False
    drill = {k: v for k, v in {"channel": pl["channels"][0] if len(pl["channels"]) == 1 else None,
                               "fmt": pl["formats"][0] if len(pl["formats"]) == 1 else None,
                               "topic": pl["categories"][0] if len(pl["categories"]) == 1 else None,
                               "sub": pl["parts"][0] if len(pl["parts"]) == 1 and len(pl["categories"]) == 1 else None,
                               "start": pl["start"], "end": pl["end"]}.items() if v}
    return {"question": q, "plan": pl, "plan_text": plan_text(pl, body.lang), "result": res, "answer": answer, "by_ai": by_ai,
            "drill": drill, "facts": F, "model": MODEL, "group_labels": [GROUPS[g][1 if body.lang == "hi" else 0] for g in pl["group_by"]]}
