"""Ask AI quality check (live): 20 questions, each graded against the true number computed straight from the database.
Needs the running stack with Ollama + the model. Run:  docker compose exec -T api python - < tests/ai_eval_live.py
Not part of pytest (the name does not start with test_). Dates are set for the November 2026 data below."""
import json, re, statistics, sys, time, urllib.request
from datetime import date
from sqlalchemy import func, select
from app.db import SessionLocal
from app.models import YtVideo as V

sys.stdout.reconfigure(encoding="utf-8")
S, E = date(2026, 11, 1), date(2026, 11, 30)
db = SessionLocal()
inr = (V.day >= S) & (V.day <= E)


def ask(q, history=None, lang="en"):
    body = {"question": q, "lang": lang, "start": S.isoformat(), "end": E.isoformat(), "history": history or []}
    req = urllib.request.Request("http://localhost:8000/api/yt/ask", json.dumps(body).encode(), {"Content-Type": "application/json"})
    t = time.time()
    r = json.load(urllib.request.urlopen(req, timeout=400))
    r["_t"] = time.time() - t
    return r


def scalar(*cols, where=()):
    return db.execute(select(*cols).where(inr, *where)).one()


def by(col, metric, where=()):
    rows = db.execute(select(col, metric).where(inr, *where).group_by(col)).all()
    return sorted(rows, key=lambda r: -(r[1] or 0))


def short(v):
    v = float(v)
    a = abs(v)
    return f"{v / 1e9:.2f}B" if a >= 1e9 else f"{v / 1e6:.1f}M" if a >= 1e6 else f"{v / 1e3:.1f}K" if a >= 1e4 else f"{v:,.0f}"


def mentions_num(r, v):
    """the number appears in the answer, the key facts or the table (exact, comma, or short form)"""
    v = int(v)
    blob = r["answer"] + " " + json.dumps(r["facts"], ensure_ascii=False) + " " + json.dumps(r["result"]["rows"], ensure_ascii=False)
    forms = {str(v), f"{v:,}", short(v)}
    return any(f in blob for f in forms)


def total_is(r, v):
    """the Total fact (which the answer leads with) equals the truth, and the answer says it"""
    v = int(v)
    t = next((b for a, b in r["facts"] if a in ("Total", "कुल")), "")
    return t.startswith(f"{v:,}") and (f"{v:,}" in r["answer"] or short(v) in r["answer"])


def first_x(r):
    rows = r["result"]["rows"]
    return rows[0]["x"] if rows else None


results = []


def check(name, q, fn, history=None, lang="en"):
    try:
        r = ask(q, history, lang)
        ok, why = fn(r)
    except Exception as e:
        r, ok, why = {"_t": 0, "answer": "", "plan_text": ""}, False, f"error {e}"
    results.append((name, ok))
    print(f"\n{'PASS' if ok else 'FAIL'} [{r.get('_t', 0):.0f}s] {q}\n  read as: {r.get('plan_text', '')}\n  check: {why}\n  answer: {r.get('answer', '')[:400]}", flush=True)
    return r


# 1. leader on Shorts views
lead = by(V.channel, func.sum(V.views), (V.fmt == "short",))[0][0]
check("shorts leader", "Which channel got the most views on Shorts?", lambda r: (first_x(r) == lead and lead in r["answer"], f"expected {lead}, table top {first_x(r)}"))

# 2. a single day
n6 = scalar(func.count(), where=(V.channel == "Aaj Tak", V.day == date(2026, 11, 6)))[0]
check("one day", "How many videos did Aaj Tak post on 6 Nov?", lambda r: (r["plan"]["start"] == r["plan"]["end"] == "2026-11-06" and total_is(r, n6), f"expected {n6} on 2026-11-06; plan {r['plan']['start']}..{r['plan']['end']}"))

# 3. last 7 days
v7 = scalar(func.sum(V.views), where=(V.channel == "Aaj Tak", V.day >= date(2026, 11, 24)))[0]
check("last 7 days", "What were Aaj Tak's total views in the last 7 days?", lambda r: (r["plan"]["start"] == "2026-11-24" and total_is(r, v7), f"expected {short(v7)} for 24–30 Nov"))

# 4. compare
check("compare", "Compare Aaj Tak with News18 India", lambda r: (r["plan"]["mode"] == "compare" and set(r["plan"]["channels"]) == {"Aaj Tak", "News18 India"}, f"mode {r['plan']['mode']} channels {r['plan']['channels']}"))

# 5. typos + likes
lk = {c: v for c, v in by(V.channel, func.sum(V.likes), (V.channel.in_(["Aaj Tak", "News18 India"]),))}
lk_lead = max(lk, key=lk.get)
check("typos", "aaj tk vs nws18 likes", lambda r: (set(r["plan"]["channels"]) == {"Aaj Tak", "News18 India"} and lk_lead in r["answer"] and mentions_num(r, lk[lk_lead]), f"expected {lk_lead} ahead with {short(lk[lk_lead])} likes"))

# 6. keyword coverage
dv = by(V.channel, func.sum(V.views), (V.title.ilike("%diwali%"),))
check("keyword", "Who covered Diwali the most?", lambda r: (r["plan"]["title_contains"].lower() == "diwali" and r["plan"]["group_by"] == ["channel"] and dv[0][0] in r["answer"], f"expected {dv[0][0]} (by views); read title_contains={r['plan']['title_contains']!r}"))

# 7. best time
hs = {}
for h, v in db.execute(select(V.hour, V.views).where(inr, V.fmt == "short")):
    hs.setdefault(h, []).append(v)
best_h = max(hs, key=lambda h: statistics.median(hs[h]))
check("best time", "What is the best time to post Shorts?", lambda r: (r["plan"]["metric"] == "median_views" and r["plan"]["group_by"] == ["hour"] and f"{best_h:02d}:00" in r["answer"], f"expected {best_h:02d}:00 (highest typical views)"))

# 8-9. why / should
check("why", "Why is Aaj Tak behind in Shorts?", lambda r: (r.get("explain") and "short" in r["answer"].lower() and len(r["answer"]) > 150, "expected an explanation from the Insights findings"))
check("should", "What should Aaj Tak do to get more views?", lambda r: (r.get("explain") and len(r["answer"]) > 150, "expected advice from the Insights findings"))

# 10. follow-up
first = ask("Aaj Tak Shorts views by day")
hist = [{"question": first["question"], "plan": first["plan"]}]
check("follow-up", "and for ABP News?", lambda r: (r["plan"]["channels"] == ["ABP News"] and r["plan"]["formats"] == ["short"] and "day" in r["plan"]["group_by"], f"read: channels {r['plan']['channels']} formats {r['plan']['formats']} group {r['plan']['group_by']}"), history=hist)

# 11. top videos
top_nd = [t for (t,) in db.execute(select(V.title).where(inr, V.channel == "NDTV INDIA").order_by(V.views.desc()).limit(5))]
check("top videos", "Top 5 NDTV videos", lambda r: (r["result"]["kind"] == "videos" and [x["title"] for x in r["result"]["rows"]] == top_nd, f"expected the 5 biggest NDTV videos; got {len(r['result']['rows'])} rows"))

# 12. category
cat = by(V.topic, func.sum(V.views), (V.channel == "Aaj Tak",))[0][0]
check("category", "Which category got the most views for Aaj Tak?", lambda r: (r["result"]["rows"][0].get("key") == cat, f"expected {cat}, got {r['result']['rows'][0].get('key')}"))

# 13. Hindi total
lv = scalar(func.sum(V.views), where=(V.channel == "Aaj Tak", V.fmt == "live"))[0]
check("hindi", "आज तक के लाइव वीडियो के कुल व्यूज़ कितने हैं?", lambda r: (r["plan"]["formats"] == ["live"] and r["plan"]["channels"] == ["Aaj Tak"] and total_is(r, lv), f"expected {short(lv)}"), lang="hi")

# 14. total of all
tv = scalar(func.sum(V.views))[0]
check("total", "Total views of all channels", lambda r: (mentions_num(r, tv) or abs(sum((x.get("value") or 0) for x in r["result"]["rows"]) - tv) < 1, f"expected {short(tv)} in all"))

# 15. rank
lvr = [c for c, _ in by(V.channel, func.sum(V.views), (V.fmt == "live",))]
rk = lvr.index("Aaj Tak") + 1
check("rank", "What is Aaj Tak's rank in live views?", lambda r: (f"#{rk}" in r["answer"] + json.dumps(r["facts"]), f"expected #{rk} of {len(lvr)}"))

# 16. weekends
wk = scalar(func.count(), where=(V.channel == "Aaj Tak", V.fmt == "short", V.weekday.in_([5, 6])))[0]
check("weekend", "How many Shorts did Aaj Tak post on weekends?", lambda r: (sorted(r["plan"]["weekdays"]) == [5, 6] and total_is(r, wk), f"expected {wk:,}"))

# 17. parts
pt = by(V.sub, func.sum(V.views), (V.channel == "Aaj Tak", V.topic == "crime"))[0][0]
check("parts", "Which parts of crime get the most views for Aaj Tak?", lambda r: (r["plan"]["categories"] == ["crime"] and pt in json.dumps(r["result"]["rows"]), f"expected part {pt} on top"))

# 18. range
vr = scalar(func.sum(V.views), where=(V.channel == "Aaj Tak", V.day <= date(2026, 11, 7)))[0]
check("range", "Views of Aaj Tak between 1 Nov and 7 Nov", lambda r: (r["plan"]["end"] == "2026-11-07" and total_is(r, vr), f"expected {short(vr)}"))

# 19. premieres
pr = scalar(func.count(), where=(V.channel == "NDTV INDIA", V.kind == "premiere"))[0]
check("premieres", "How many premieres did NDTV post?", lambda r: (r["plan"]["published_as"] == ["premiere"] and total_is(r, pr), f"expected {pr:,}"))

# 20. per short average
vps = {c: v / n for c, v, n in db.execute(select(V.channel, func.sum(V.views), func.count()).where(inr, V.fmt == "short").group_by(V.channel))}
best_vps = max(vps, key=vps.get)
check("per short", "Average views per Short for each channel", lambda r: (r["plan"]["metric"] == "views_per_post" and first_x(r) == best_vps, f"expected {best_vps} first ({short(vps[best_vps])})"))

ok = sum(1 for _, x in results if x)
print(f"\n==== {ok} / {len(results)} passed ====")
print("failed:", [n for n, x in results if not x])
