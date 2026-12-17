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
from collections import Counter, defaultdict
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


MONTHS = {"jan": 1, "january": 1, "जनवरी": 1, "feb": 2, "february": 2, "फरवरी": 2, "फ़रवरी": 2, "mar": 3, "march": 3, "मार्च": 3,
          "apr": 4, "april": 4, "अप्रैल": 4, "may": 5, "मई": 5, "jun": 6, "june": 6, "जून": 6, "jul": 7, "july": 7, "जुलाई": 7,
          "aug": 8, "august": 8, "अगस्त": 8, "sep": 9, "sept": 9, "september": 9, "सितंबर": 9, "oct": 10, "october": 10, "अक्टूबर": 10,
          "nov": 11, "november": 11, "नवंबर": 11, "नवम्बर": 11, "dec": 12, "december": 12, "दिसंबर": 12, "दिसम्बर": 12}
WEEKDAY_WORDS = {0: ("monday", "सोमवार"), 1: ("tuesday", "मंगलवार"), 2: ("wednesday", "बुधवार"), 3: ("thursday", "गुरुवार"), 4: ("friday", "शुक्रवार"),
                 5: ("saturday", "शनिवार"), 6: ("sunday", "रविवार")}
KIND_WORDS = {"premiere": ("premiere", "प्रीमियर"), "upload": ("normal upload", "regular upload", "सामान्य अपलोड"), "stream": ("kept as video", "saved live", "live kept"),
              "nosave": ("not saved", "nosave", "सेव नहीं")}
TIME_WORDS = {"hour": ("hour", "hourly", "time", "when", "घंटे", "घंटा", "समय", "कब", "बजे"), "day": ("day", "daily", "date", "trend", "दिन", "रोज", "रोज़", "तारीख"),
              "week": ("week", "weekly", "हफ्ते", "हफ़्ते", "सप्ताह"), "month": ("month", "monthly", "महीने"), "weekday": ("weekday", "day of the week", "which day", "किस दिन"),
              "length": ("length", "duration", "long are", "seconds", "लंबाई", "सेकंड")}
METRIC_WORDS = {"likes": ("like", "लाइक"), "comments": ("comment", "कमेंट"), "posts": ("how many video", "how many post", "uploads", "number of video", "count", "कितने वीडियो", "कितनी पोस्ट", "पोस्ट"),
                "views_per_post": ("per post", "per video", "per short", "average", "avg", "प्रति", "औसत"), "views": ("view", "व्यूज़", "व्यूज", "देखा")}
EXPLAIN_WORDS = ("why", "should", "behind", "lagging", "losing", "how to", "how can", "improve", "lacking", "lag", "weak", "strength", "strategy", "suggest", "recommend", "advice", "what to do",
                 "grow", "increase", "better", "problem", "missing", "क्यों", "क्या करें", "क्या करना", "सुधार", "कैसे बढ़", "रणनीति", "कमज़ोर", "कमजोर", "सुझाव")
FOLLOW_WORDS = ("and ", "what about", "same for", "how about", "also ", "now for", "instead", "और ", "उसी", "वही", "अब ")


def has(q, words):
    """English words match as whole words (plural allowed: like/likes, but week does not match weekends); Hindi as text."""
    for w in words:
        if w.isascii() and w.strip():
            if re.search(r"(?<![a-z0-9])" + re.escape(w.strip()) + r"(?:s|es)?(?![a-z0-9])", q):
                return True
        elif w in q:
            return True
    return False


def question_dates(q: str, lo: date, hi: date):
    """Dates named in the question, inside the data. Relative words count back from the latest day of data."""
    import re as _re
    from datetime import timedelta as _td
    found = []
    for m in _re.finditer(r"(20\d\d)-(\d\d)-(\d\d)", q):
        found.append(date(int(m[1]), int(m[2]), int(m[3])))
    mon = "|".join(sorted(MONTHS, key=len, reverse=True))
    for m in _re.finditer(rf"(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:of\s+)?({mon})\b|({mon})\s+(\d{{1,2}})(?:st|nd|rd|th)?\b", q):
        d, mo = (m[1], m[2]) if m[1] else (m[4], m[3])
        for y in (hi.year, lo.year, hi.year - 1):
            try:
                x = date(y, MONTHS[mo], int(d))
            except ValueError:
                continue
            if lo <= x <= hi:
                found.append(x); break
    if found:
        return min(found), max(found)
    n = _re.search(r"(?:last|past|पिछले)\s+(\d{1,3})\s*(?:days|day|दिन)", q)
    if n:
        return max(lo, hi - _td(days=int(n[1]) - 1)), hi
    if has(q, ("yesterday", "कल ")):
        return hi - _td(days=1), hi - _td(days=1)
    if has(q, ("today", "आज के दिन")):
        return hi, hi
    if has(q, ("this week", "last week", "past week", "इस हफ्ते", "इस हफ़्ते", "पिछले हफ्ते", "पिछले हफ़्ते")):
        return max(lo, hi - _td(days=6)), hi
    if has(q, ("first week", "पहले हफ्ते", "पहले हफ़्ते")):
        return lo, min(hi, lo + _td(days=6))
    return None


class Ask(BaseModel):
    question: str
    lang: str = "en"
    start: str | None = None
    end: str | None = None
    history: list[dict] = []          # the previous question and its plan, for follow-ups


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
Data: one row per video, published {start} to {end} (India time). Our channel is Aaj Tak: "I", "we", "our", "us", "my", "हम", "हमारा", "मेरा" in a question mean Aaj Tak.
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
OUR = "Aaj Tak"   # "I / we / our / हम / मेरा" in a question means this channel
_SELF = re.compile(r"(?<![a-z])(i|i'm|we|we're|our|ours|us|me|my|mine|myself|ourselves)(?![a-z])|हम|हमारा|हमारी|हमारे|हमें|मेरा|मेरी|मेरे|मैं|मुझे")


def means_us(q: str) -> bool:
    """True when the question speaks about our own channel ("how did we do", "हमारे शॉर्ट्स"), not the US (America)."""
    t = re.sub(r"\bus\s+(president|election|midterm|tariff|army|military|news|politics|government|dollar|state|senate|congress)", "america", q.lower())
    t = re.sub(r"\b(the|in|from|to|of|and)\s+us\b", " america", t)
    return bool(_SELF.search(t))


def _find_channels(q, channels):
    """Channels named in the question, typos included (aaj tk, nws18, abp nws …)."""
    import difflib
    t = " " + q.lower() + " "
    found = []
    for alias, ch in CH_ALIASES.items():
        if alias in t and ch in channels and ch not in found:
            found.append(ch)
    words = re.findall(r"[a-z0-9]+|[\u0900-\u097f]+", t)
    grams = words + [" ".join(words[i:i + 2]) for i in range(len(words) - 1)]
    keys = list(CH_ALIASES)
    for g in grams:
        if len(g) < 4 or g in ("news", "live", "india", "video", "videos", "views"):
            continue
        m = difflib.get_close_matches(g, keys, n=1, cutoff=0.8)
        if m and CH_ALIASES[m[0]] in channels and CH_ALIASES[m[0]] not in found:
            found.append(CH_ALIASES[m[0]])
    return found


def clean_plan(p: dict, question: str, channels: list[str], start: date, end: date, prev_q: str = "") -> dict:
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
    # --- what the question itself says (a follow-up also counts the previous question's words) ---
    ctx = q + " " + (prev_q or "").lower()
    named = _find_channels(q, channels) or (_find_channels((prev_q or "").lower(), channels) if prev_q else [])
    if means_us(q) and OUR in channels and OUR not in named:        # "we / our / हम" = Aaj Tak
        named = named + [OUR]
    if named and not out["channels"]:
        out["channels"] = named
    if named:
        out["channels"] = [c for c in out["channels"] if c in named] or named
    elif len(out["channels"]) > 1:
        out["channels"] = []
    fmt_words = {"short": ("short", "शॉर्ट"), "live": ("live", "लाइव"), "video": ("long", "लंबे", "लंबी", "regular", "सामान्य वीडियो", "vod", "premiere", "प्रीमियर")}
    said_q = [f for f, ws in fmt_words.items() if any(w in q for w in ws)]
    said = said_q or [f for f, ws in fmt_words.items() if any(w in ctx for w in ws)]   # a follow-up's own words replace the earlier ones
    out["formats"] = said                                                  # only formats the question names (kept even when grouping by format)
    cats = list(dict.fromkeys(c for w, c in CAT_WORDS.items() if w in q)) or list(dict.fromkeys(c for w, c in CAT_WORDS.items() if w in ctx))
    out["categories"] = [] if "category" in out["group_by"] else cats[:2]  # only categories the question names
    if "part" not in out["group_by"] and not any(k in ctx for k in out["parts"]):
        out["parts"] = []
    def own_or_ctx(fn):
        return fn(q) or fn(ctx)
    out["weekdays"] = own_or_ctx(lambda t: [d for d, ws in WEEKDAY_WORDS.items() if has(t, ws)] or ([5, 6] if "weekend" in t or "सप्ताहांत" in t else []))
    out["published_as"] = own_or_ctx(lambda t: [k for k, ws in KIND_WORDS.items() if has(t, ws)])
    if not has(ctx, ("hour", "बजे", "am", "pm", "morning", "evening", "night", "सुबह", "शाम", "रात")):
        out["hour_from"] = out["hour_to"] = None
    if not has(ctx, ("second", "minute", "sec", "min", "सेकंड", "मिनट", "length", "लंबाई")):
        out["min_length_s"] = out["max_length_s"] = None
    if not out["title_contains"]:
        km = re.search(r"(?:covered|cover|coverage of|about|regarding|related to|mention(?:ed|ing)?|keyword|on the topic of)\s+([a-z\u0900-\u097f][\w\u0900-\u097f-]{2,})", q) \
            or re.search(r"([\u0900-\u097f]{3,})\s+(?:पर|के बारे में|की खबर|से जुड़)", q)
        if km and not _find_channels(km.group(1), channels) and km.group(1) not in CAT_WORDS and km.group(1) not in ("the", "most", "which", "what", "this", "last", "मुद्दे", "विषय"):
            out["title_contains"] = km.group(1)
    tc = out["title_contains"].lower().strip()
    if tc and (tc not in ctx or any(a in tc or tc in a for a in CH_ALIASES) or any(w in tc for w in CAT_WORDS) or len(tc) < 3):
        out["title_contains"] = ""                                          # only a word that is really in the question
    who = has(q, ("who", "which channel", "कौन", "किस चैनल", "किसने"))
    if out["title_contains"] and who:
        out["group_by"] = ["channel"]
        if not has(q, ("post", "video", "upload", "पोस्ट", "वीडियो")):
            out["metric"] = "views"
    # rank / position questions: every channel, so our place can be read
    if has(q, ("rank", "position", "where do we stand", "where does", "compared to others", "रैंक", "स्थान", "नंबर पर")):
        out["group_by"], out["mode"] = ["channel"], "aggregate"
        out["formats"] = said
        if len(named) <= 1:
            out["channels"] = []
    # time groupings only when the question talks about time
    allowed = {g for g, ws in TIME_WORDS.items() if has(ctx, ws)}
    out["group_by"] = [g for g in out["group_by"] if g not in TIME_GROUPS or g in allowed or (g == "day" and "week" in allowed)]
    # "best time to post": typical views by hour (or by weekday)
    if has(q, ("best time", "when to post", "when should", "best hour", "best day", "कब पोस्ट", "किस समय", "सबसे अच्छा समय")):
        out["metric"] = "median_views"
        out["group_by"] = ["weekday"] if has(q, ("day", "दिन")) and not has(q, ("time", "hour", "समय", "घंटे")) else ["hour"]
    mw = [m for m, ws in METRIC_WORDS.items() if has(q, ws)]
    if mw and out["metric"] not in mw and out["metric"] not in ("median_views", "share_100k", "likes_per_post", "comments_per_post") and not prev_q:
        out["metric"] = "views_per_post" if "views_per_post" in mw else mw[0]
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
    if out["mode"] == "videos":
        out["group_by"], out["chart"] = [], "table"
        out["limit"] = out["limit"] or 20
        if out["metric"] not in ("views", "likes", "comments", "actions"):
            out["metric"] = "views"
    # two or more channels and nothing else asked: a side-by-side comparison of every measure
    if len(named) >= 2 and len(out["channels"]) >= 2 and out["mode"] == "aggregate" and set(out["group_by"]) <= {"channel"} and not allowed and not has(q, ("top", "biggest", "सबसे बड़े")):
        out["mode"] = "compare"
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


def run_compare(pl, db, lang="en"):
    """Every measure side by side for the named channels, overall and per format."""
    w = _filters(pl)
    agg = defaultdict(lambda: {"n": 0, "views": 0, "likes": 0, "comments": 0, "vs": []})
    for r in db.execute(select(YtVideo.channel, YtVideo.fmt, YtVideo.views, YtVideo.likes, YtVideo.comments).where(*w)):
        for k in ((r.channel, "all"), (r.channel, r.fmt)):
            o = agg[k]
            o["n"] += 1; o["views"] += r.views; o["likes"] += r.likes; o["comments"] += r.comments; o["vs"].append(r.views)
    chans = pl["channels"]
    i = 1 if lang == "hi" else 0
    ms = ["posts", "views", "likes", "comments", "views_per_post", "median_views", "share_100k"]
    rows = []
    for m in ms:
        row = {"x": METRICS[m][i], "key": m}
        for c in chans:
            row[c] = value(m, agg[(c, "all")]) if agg.get((c, "all")) else None
        rows.append(row)
    fmt_rows = []
    for f in ("short", "video", "live"):
        row = {"x": FORMATS[f][i], "key": f}
        for c in chans:
            row[c] = agg[(c, f)]["views"] if (c, f) in agg else 0
        fmt_rows.append(row)
    return {"kind": "compare", "rows": rows, "chart_rows": fmt_rows, "series": chans, "series_keys": chans,
            "n_videos": sum(agg[(c, "all")]["n"] for c in chans if (c, "all") in agg),
            "x_label": "Measure" if i == 0 else "पैमाना", "metric_label": "Views by format" if i == 0 else "फ़ॉर्मेट के हिसाब से व्यूज़"}


def run_plan(pl, db, lang="en"):
    if pl["mode"] == "compare":
        return run_compare(pl, db, lang)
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
    v = float(v)
    a = abs(v)
    return (f"{v / 1e9:.2f}B" if a >= 1e9 else f"{v / 1e6:.1f}M" if a >= 1e6 else f"{v / 1e3:.1f}K" if a >= 1e4
            else f"{v:,.0f}" if v.is_integer() or a >= 100 else f"{v:,.2f}")


def facts(pl, res, lang, us="Aaj Tak"):
    """The key numbers, worked out here (the model only puts them into words)."""
    hi = lang == "hi"
    F = []
    if res["kind"] == "videos":
        F.append(("Videos that match", "मेल खाने वाले वीडियो", f"{res['total']:,}"))
        for i, v in enumerate(res["rows"][:3]):
            F.append((f"#{i + 1} by {pl['metric']}", f"#{i + 1}", f"{v['channel']}: {v['title'][:70]} ({short(v['views'])} views)"))
        return [(b if hi else a, c) for a, b, c in F]
    if res["kind"] == "compare":
        for r in res["rows"]:
            vals = {c: r[c] for c in res["series"] if r.get(c) is not None}
            if len(vals) >= 2:
                lead = max(vals, key=vals.get)
                rest = sorted(vals.values(), reverse=True)
                second = sorted(vals, key=vals.get, reverse=True)[1]
                F.append((r["x"], r["x"], f"{lead} {short(vals[lead])}" + "; " + "; ".join(f"{c} {short(v)}" for c, v in vals.items() if c != lead)
                          + (f" ({lead} = {vals[lead] / rest[1]:.1f}× {second})" if rest[1] else "")))
        return [(b if hi else a, c) for a, b, c in F]
    rows, m = res["rows"], res["metric_label"]
    if not rows:
        return []
    timeline = pl["group_by"][0] in ("day", "week", "month")
    if not res["series"]:
        vals = [(r["x"], r["value"]) for r in rows if r["value"] is not None]
        if not vals:
            return []
        if pl["metric"] in ("posts", "views", "likes", "comments", "actions"):
            tot = sum(v for _, v in vals)
            F.append(("Total", "कुल", f"{tot:,}" + (f" ({short(tot)})" if tot >= 1e4 else "") + f" {res['metric_label'].lower()} · " + plan_text(pl, "en")))
        top, low = max(vals, key=lambda x: x[1]), min(vals, key=lambda x: x[1])
        if len(vals) > 1:                       # one row: the total says it all
            F += [("Highest", "सबसे ज़्यादा", f"{top[0]}: {short(top[1])}"), ("Lowest", "सबसे कम", f"{low[0]}: {short(low[1])}")]
            if pl["metric"] in ("posts", "views", "likes", "comments", "actions") and pl["group_by"][0] != "channel":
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
            "Use ONLY the facts given; copy numbers exactly as written; do not calculate anything new; do not rank anything that is not ranked in the facts. "
            "The first sentence must answer exactly what was asked (for who / which / best: name the top one first). "
            "For 'how many' or 'total' questions, answer first with the Total fact: it already applies every filter in the question (channel, format, dates, weekdays, premiere …). No headings, no lists."},
           {"role": "user", "content": f"Question: {question}\nWhat was measured: {plan_text(pl, 'en')}\nFacts (all correct):\n{facts_txt}"}]
    return _llm(msg, num_predict=200, timeout=120).strip()


def insight_facts(db, pl, start, end, us="Aaj Tak"):
    """For why / what-should questions: the findings of the Insights analysis that fit the question."""
    from . import market as MK
    m = MK.market(start, end, us, db)
    st = m["strategy"]
    want = {"short": ["short"], "video": ["regular", "premiere"], "live": ["live"]}
    types = [t for f in (pl["formats"] or ["short", "video", "live"]) for t in want[f]]
    F = []
    for g in st["glance"]:
        if g["type"] in types:
            F.append((f"{MK.TN[g['type']][0]} now", g["now"][0]))
            F.append((f"{MK.TN[g['type']][0]}: what to do", g["do"][0]))
    for x in (m.get("measures") or []):
        if x["type"] in types:
            F.append((x["name"][0], f"{us} {x['ours']}{x['unit']}, best rival {x['best']} {x['best_v']}{x['unit']}, market {x['market']}{x['unit']} (#{x['rank']} of {x['of']})"))
    if "short" in types:
        sh = (m.get("lengths") or {}).get("short") or []
        if sh:
            F.append(("Shorts of 15 s or less", f"{sh[0]['share_n']}% of all Shorts but {sh[0]['share_v']}% of Shorts views; typical {short(sh[0]['med'])} views (ours {short(sh[0]['ours_med'])})"))
        hs = m.get("hosts") or {}
        if us in hs:
            best = max((c for c in hs if c != us), key=lambda c: hs[c]["share"], default=None)
            if best:
                F.append(("Anchor/show-led Shorts", f"{best} {hs[best]['share']}% of its Shorts (lift {hs[best]['lift']}); {us} {hs[us]['share']}%"))
    pools = m.get("pools") or []
    if pools:
        led = sum(1 for x in pools if x["lead"] == us)
        F.append(("Big stories", f"{us} led {led} of the {len(pools)} biggest stories; ranked " + ", ".join(f"#{x['ours_rank']}" if x["ours_n"] else "missed" for x in pools[:6])))
    for q_ in "WS":
        for it in st["swot"][q_][:3]:
            if it["type"] in types:
                F.append(("Weakness" if q_ == "W" else "Strength", f"{it['t'][0]}: {it['e'][0]}"))
    for it in st["stop"][:3]:
        if it["type"] in types:
            F.append(("Stop or move", f"{it['t'][0]}: {it['e'][0]}"))
    for r in st["rules"][:2]:
        F.append(("Timing", r[0]))
    return F[:16]


ADDITIVE = ("posts", "views", "likes", "comments", "actions")
COL = {"views": YtVideo.views, "likes": YtVideo.likes, "comments": YtVideo.comments}


def deep_facts(pl, res, db, us=OUR):
    """More analysis behind the result, worked out here from the database: shares, gaps, volume against
    efficiency, the videos behind it, mix against the market, trend, and the related Insights finding."""
    F = []
    if res["kind"] == "compare":
        w = _filters(pl)
        for r in res.get("chart_rows") or []:
            vals = {c: r.get(c) or 0 for c in res["series"]}
            F.append((f"{r['x']} views", "; ".join(f"{c} {short(v)}" for c, v in vals.items())))
        for c in res["series"]:
            vids = [f"“{(t or '')[:70]}” ({short(v)}, {FORMATS.get(f, (f,))[0]})" for t, v, f in
                    db.execute(select(YtVideo.title, YtVideo.views, YtVideo.fmt).where(*w, YtVideo.channel == c).order_by(YtVideo.views.desc()).limit(2))]
            if vids:
                F.append((f"{c}'s biggest videos", " | ".join(vids)))
        return F
    if res["kind"] != "aggregate" or not res["rows"]:
        return F
    rows, gs, m = res["rows"], pl["group_by"], pl["metric"]
    w = _filters(pl)
    d0, d1 = date.fromisoformat(pl["start"]), date.fromisoformat(pl["end"])
    F.append(("Period", f"{d0.strftime('%d %B %Y')} to {d1.strftime('%d %B %Y')}" if d0 != d1 else d0.strftime('%d %B %Y')))
    # one channel asked about: where it ranks among all channels on the same measure and filters
    if len(pl["channels"]) == 1 and m in ADDITIVE + ("views_per_post",):
        allw = _filters({**pl, "channels": []})
        agg = {"posts": func.count(), "views": func.sum(YtVideo.views), "likes": func.sum(YtVideo.likes), "comments": func.sum(YtVideo.comments),
               "actions": func.sum(YtVideo.likes + YtVideo.comments), "views_per_post": func.sum(YtVideo.views) * 1.0 / func.count()}[m]
        rk = sorted(((c, float(v or 0)) for c, v in db.execute(select(YtVideo.channel, agg).where(*allw).group_by(YtVideo.channel))), key=lambda x: -x[1])
        ch = pl["channels"][0]
        if ch in dict(rk) and len(rk) > 1:
            pos = [c for c, _ in rk].index(ch)
            F.append((f"{ch}'s rank among all channels", f"#{pos + 1} of {len(rk)} with {short(rk[pos][1])}; leader {rk[0][0]} {short(rk[0][1])}"
                      + (f"; next above {rk[pos - 1][0]} {short(rk[pos - 1][1])}" if pos > 0 else f"; second {rk[1][0]} {short(rk[1][1])}")))

    def top_videos(extra, n=3):
        out = []
        for c, t, v, f in db.execute(select(YtVideo.channel, YtVideo.title, YtVideo.views, YtVideo.fmt).where(*w, *extra)
                                     .order_by(YtVideo.views.desc()).limit(n)):
            out.append(f"{c}: “{(t or '')[:70]}” ({short(v)}, {FORMATS.get(f, (f,))[0]})")
        return out
    if not res["series"] and len(rows) == 1 and m in ("views", "likes", "comments", "posts"):
        vids = [f"{c}: “{(t or '')[:70]}” ({short(v)})" for c, t, v in
                db.execute(select(YtVideo.channel, YtVideo.title, YtVideo.views).where(*w).order_by(YtVideo.views.desc()).limit(3))]
        if vids:
            F.append(("Biggest videos in this result", " | ".join(vids)))
    if not res["series"]:
        vals = [(r["x"], r["value"], r.get("posts")) for r in rows if r["value"] is not None]
        tot = sum(v for _, v, _ in vals) or 1
        ranked = sorted(vals, key=lambda x: -x[1])
        if m in ADDITIVE and len(ranked) > 2:
            F.append(("Shares of the total", "; ".join(f"{x}: {v / tot * 100:.1f}%" for x, v, _ in ranked[:3])
                      + (f"; top 3 together {sum(v for _, v, _ in ranked[:3]) / tot * 100:.0f}%" if len(ranked) > 3 else "")))
        if gs[0] == "channel":
            pos = next((i for i, x in enumerate(ranked) if x[0] == us), None)
            if pos is not None:
                me = ranked[pos]
                if pos > 0:
                    up = ranked[pos - 1]
                    F.append((f"{us} against the channel just above", f"{up[0]} #{pos} has {short(up[1])}; {us} #{pos + 1} has {short(me[1])}, "
                              f"{short(up[1] - me[1])} behind" + (f" ({(up[1] / me[1] - 1) * 100:.0f}% more)" if me[1] else "")))
                if pos < len(ranked) - 1:
                    dn = ranked[pos + 1]
                    F.append((f"{us} against the channel just below", f"{dn[0]} #{pos + 2} has {short(dn[1])}"))
            if m == "views":       # volume against efficiency
                eff = []
                for x, v, n in [ranked[0]] + ([r for r in ranked if r[0] == us and r[0] != ranked[0][0]]):
                    if n:
                        eff.append(f"{x}: {short(v)} from {n:,} videos = {short(v / n)} per video")
                if eff:
                    F.append(("Volume against views per video", "; ".join(eff)))
                    per = sorted(((x, v / n) for x, v, n in vals if n), key=lambda z: -z[1])
                    if per:
                        F.append(("Most views per video", f"{per[0][0]} ({short(per[0][1])})" + (f"; {us} #{[x for x, _ in per].index(us) + 1} ({short(dict(per)[us])})" if us in dict(per) else "")))
            if m in ("views", "likes", "comments"):
                lead = ranked[0][0]
                tv = top_videos([YtVideo.channel == lead])
                if tv:
                    F.append((f"Biggest videos behind {lead}", " | ".join(tv)))
                if us in dict((x, v) for x, v, _ in vals) and us != lead:
                    tu = top_videos([YtVideo.channel == us], 2)
                    if tu:
                        F.append((f"{us}'s biggest videos here", " | ".join(tu)))
        elif gs[0] in ("category", "part", "format", "length") and len(pl["channels"]) == 1 and m in ("posts", "views", "likes", "comments") and len(rows) > 1:
            col = {"category": YtVideo.topic, "part": YtVideo.sub, "format": YtVideo.fmt, "length": None}[gs[0]]
            if col is not None:
                mw = _filters({**pl, "channels": []})
                agg = func.count() if m == "posts" else func.sum(COL[m])
                mk = {k: float(v or 0) for k, v in db.execute(select(col, agg).where(*mw).group_by(col))}
                mt = sum(mk.values()) or 1
                lines = []
                for r in rows[:6]:
                    k = r["key"].split("|")[1] if gs[0] == "part" else r["key"]
                    if k in mk:
                        ours_sh, mk_sh = (r["value"] or 0) / tot * 100, mk[k] / mt * 100
                        lines.append(f"{r['x']}: {ours_sh:.1f}% of ours vs {mk_sh:.1f}% of all channels ({'above' if ours_sh > mk_sh else 'below'} the market)")
                if lines:
                    F.append((f"{pl['channels'][0]}'s mix against the market", "; ".join(lines)))
            if m in ("views", "likes", "comments"):
                tv = top_videos([], 3)
                if tv:
                    F.append(("Biggest videos in this result", " | ".join(tv)))
        elif gs[0] in ("hour", "weekday") and not pl["channels"] and pl["metric"] in ("median_views", "views_per_post"):
            ours = run_plan({**pl, "channels": [us]}, db)
            ov = sorted(((r["x"], r["value"]) for r in ours["rows"] if r["value"] is not None), key=lambda z: -z[1])
            if ov:
                F.append((f"{us}'s best {GROUPS[gs[0]][0].lower()}s", ", ".join(f"{x} ({short(v)})" for x, v in ov[:3])
                          + f"; weakest {ov[-1][0]} ({short(ov[-1][1])})"))
            F.append(("Best three for all channels", ", ".join(f"{x} ({short(v)})" for x, v, _ in ranked[:3])))
        elif gs[0] in ("day", "week", "hour", "weekday") and len(vals) >= 4:
            half = len(vals) // 2
            a = sum(v for _, v, _ in vals[:half]) / half
            b = sum(v for _, v, _ in vals[half:]) / (len(vals) - half)
            F.append(("Trend", f"first half averages {short(a)}, second half {short(b)} ({(b / a - 1) * 100:+.0f}%)" if a else ""))
            F.append(("Best three", ", ".join(f"{x} ({short(v)})" for x, v, _ in ranked[:3])))
            if gs[0] == "day":
                from datetime import date as _d
                wk = [v for x, v, _ in vals if _d.fromisoformat(x).weekday() >= 5]
                wd = [v for x, v, _ in vals if _d.fromisoformat(x).weekday() < 5]
                if wk and wd:
                    F.append(("Weekends against weekdays", f"weekend days average {short(sum(wk) / len(wk))}, weekdays {short(sum(wd) / len(wd))}"))
                top_day = ranked[0][0]
                tv = [t for t in top_videos([YtVideo.day == date.fromisoformat(top_day)], 2)]
                if tv:
                    F.append((f"What drove {top_day}", " | ".join(tv)))
    else:   # one line per channel (or other series)
        wins = Counter()
        for r in rows:
            vs = {k: r.get(k) for k in res["series"] if r.get(k) is not None}
            if vs:
                wins[max(vs, key=vs.get)] += 1
        if wins:
            F.append((f"Who leads most {res['x_label'].lower()} values", "; ".join(f"{k} leads {n} of {len(rows)}" for k, n in wins.most_common(3))))
        if gs[1] == "channel" and m in ("views", "likes", "comments", "posts"):
            for c in res["series"][:3]:
                vids = [f"“{(t or '')[:70]}” ({short(v)} views)" for t, v in
                        db.execute(select(YtVideo.title, YtVideo.views).where(*w, YtVideo.channel == c).order_by(YtVideo.views.desc()).limit(2))]
                if vids:
                    F.append((f"{c}'s biggest videos here", " | ".join(vids)))
    # the related Insights finding (only when that analysis is already worked out: no waiting)
    broad = not pl["title_contains"] and not pl["categories"] and not pl["parts"] and gs[0] in ("channel", "format", "day", "week", "hour", "weekday")
    try:
        from . import market as MK
        mkt = MK.peek(pl["start"], pl["end"], us, db) if broad else None
        if mkt:
            want = {"short": "short", "video": "regular", "live": "live"}
            types = [want[f] for f in pl["formats"]] or ["short", "regular", "live"]
            for g in mkt["strategy"]["glance"]:
                if g["type"] in types[:2]:
                    F.append((f"Insights about {us} only ({MK.TN[g['type']][0]})", f"{us}: " + g["now"][0] + f" Suggested for {us}: " + g["do"][0]))
            F.append(("How to read lift", "lift = a video's views divided by the channel's normal views for that type; lift 2.16 means 2.16 times its normal, 0.59 means 59% of normal"))
    except Exception:
        pass
    return [(a, b) for a, b in F if b]


STRUCTURE = {
    "en": ("**Answer**", "**Key numbers**", "**What is driving it**", "**Where Aaj Tak stands**", "**What to do**"),
    "hi": ("**जवाब**", "**मुख्य आँकड़े**", "**इसके पीछे क्या है**", "**आज तक कहाँ है**", "**क्या करें**"),
}


def _numbers(t):
    return {x.replace(",", "") for x in re.findall(r"\d[\d,]*\.?\d*", t)}


def _detailed(question, pl, facts_all, lang, explain=False):
    """A detailed, structured answer written from the facts only; rewritten once if it brings in numbers that are not in the facts."""
    lang_name = "Hindi (Devanagari script; keep channel names in English)" if lang == "hi" else "English"
    H = STRUCTURE["hi" if lang == "hi" else "en"]
    facts_txt = "\n".join(f"- {a}: {b}" for a, b in facts_all)
    sysmsg = (f"You are a senior YouTube analyst writing for Aaj Tak's editors. Answer in {lang_name}, 150 to 260 words, in exactly this structure:\n"
              f"{H[0]} then 1-2 sentences that directly answer the question with the key number.\n"
              f"{H[1]} then 3-5 lines starting with '- ', each one figure with what it means.\n"
              f"{H[2]} then 2-3 lines starting with '- ' naming the specific channels, videos, days or categories behind the result.\n"
              f"{H[3]} then 1-2 sentences (Aaj Tak = our channel; leave the section out if the facts say nothing about Aaj Tak).\n"
              f"{H[4]} then 2-3 lines starting with '- ', concrete actions for Aaj Tak that follow from the facts.\n"
              "Rules: use ONLY the facts; copy every number exactly as written; never calculate or invent numbers; no other headings; no tables. "
              f"In {H[2]} name only videos, channels, days or categories that appear in the facts; if the facts name none, describe the pattern in the numbers instead. "
              "Never mention 'the facts' or the data you were given; write as the analyst. Put each bullet on its own line. When the facts list videos, quote at least one title with its views. Say 'lift' only as defined in the facts. Use the Period exactly as given. "
              f"Every action in {H[4]} must follow from a number in the facts about this question (for example volume against views per video, the gap to the next channel, the best day or the biggest videos).")
    user = f"Question: {question}\nWhat was measured: {plan_text(pl, 'en')}\nFacts (all correct):\n{facts_txt}"
    allowed = _numbers(facts_txt + " " + question) | {str(i) for i in range(11)}
    budget = 950 if lang == "hi" else 700
    txt = _llm([{"role": "system", "content": sysmsg}, {"role": "user", "content": user}], num_predict=budget, timeout=240).strip()
    def problems(t):
        nums = [x for x in _numbers(t) if x not in allowed and x.rstrip(".") not in allowed]
        quotes = [x for x in re.findall(r"[“\"]([^”\"]{8,})[”\"]", t) if x[:14] not in facts_txt]
        return nums, quotes
    bad, badq = problems(txt)
    if len(bad) >= 2 or badq:   # numbers or video titles that are not in the facts: ask once more, firmly
        what = (f"numbers not in the facts: {', '.join(bad[:6])}. " if len(bad) >= 2 else "") + (f"video titles not in the facts: {' | '.join(q_[:40] for q_ in badq[:3])}. " if badq else "")
        txt2 = _llm([{"role": "system", "content": sysmsg}, {"role": "user", "content": user},
                     {"role": "assistant", "content": txt},
                     {"role": "user", "content": f"Your answer used {what}Rewrite the whole answer in the same structure using only numbers and video titles that appear in the facts."}],
                    num_predict=budget, timeout=240).strip()
        bad2, badq2 = problems(txt2)
        if len(bad2) + 3 * len(badq2) < len(bad) + 3 * len(badq):
            txt = txt2
    return txt


def _explain(question, pl, IF, lang):
    lang_name = "Hindi (Devanagari script)" if lang == "hi" else "English"
    msg = [{"role": "system", "content": f"You are a senior YouTube analyst advising Aaj Tak's editors. Answer in {lang_name}. First 2-3 sentences: the diagnosis (why), "
            "then 'What to do:' with 2-3 concrete actions. Use ONLY the findings given; copy numbers exactly; no invented numbers; under 130 words."},
           {"role": "user", "content": f"Question: {question}\nFindings from this period's data (all correct):\n" + "\n".join(f"- {a}: {b}" for a, b in IF)}]
    return _llm(msg, num_predict=320, timeout=150).strip()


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
    prev = body.history[-1] if body.history else None
    follow = bool(prev) and (len(q.split()) <= 8 and has(q.lower() + " ", FOLLOW_WORDS))
    msgs = [{"role": "system", "content": _system(channels, s, e)}]
    if follow:
        msgs += [{"role": "user", "content": str(prev.get("question", ""))[:300]}, {"role": "assistant", "content": json.dumps(prev.get("plan", {}), ensure_ascii=False)[:1500]}]
        q_for_model = f"Follow-up to the previous question; keep everything the same except what this asks: {q}"
    else:
        q_for_model = q
    msgs.append({"role": "user", "content": q_for_model})
    try:
        raw = _llm(msgs, fmt=_schema(channels))
        p = json.loads(raw)
    except Exception as ex:   # the model is not running, not installed or gave no JSON
        raise HTTPException(503, f"The AI model could not answer ({type(ex).__name__}). Is Ollama running with {MODEL}?")
    pl = clean_plan(p, q, channels, s, e, prev.get("question", "") if follow else "")
    dts = question_dates(q.lower(), s, e)
    if dts:
        pl["start"], pl["end"] = dts[0].isoformat(), dts[1].isoformat()
        if dts[0] == dts[1] and pl["group_by"][:1] == ["day"]:
            pl["group_by"] = pl["group_by"][1:] or (["channel"] if len(pl["channels"]) != 1 else ["format"])
            pl["chart"] = "bar"
    explain = has(q.lower(), EXPLAIN_WORDS)
    if explain:   # supporting chart: views per post by channel in the format asked about
        pl.update(mode="aggregate", metric="views_per_post", group_by=["channel"], channels=[], chart="bar", limit=None,
                  title=("Views per post by channel" + (" · " + ", ".join(FORMATS[f][0] for f in pl["formats"]) if pl["formats"] else "")))
    res = run_plan(pl, db, body.lang)
    F = facts(pl, res, body.lang)
    answer, by_ai = None, False
    if explain:
        try:
            IF = insight_facts(db, pl, s.isoformat(), e.isoformat())
            answer, by_ai = _detailed(q, pl, IF + facts(pl, res, "en")[:4], body.lang, explain=True), True
            F = [(a, b) for a, b in IF[:8]] + F[:3]
        except Exception:
            answer = None
    if answer is None:
        try:
            DF = deep_facts(pl, res, db)
            answer, by_ai = _detailed(q, pl, facts(pl, res, "en") + DF, body.lang), True
            F = F + [(a, b) for a, b in DF]
        except Exception:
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
            "drill": drill, "facts": F, "model": MODEL, "explain": explain, "follow_up": follow, "group_labels": [GROUPS[g][1 if body.lang == "hi" else 0] for g in pl["group_by"]]}
