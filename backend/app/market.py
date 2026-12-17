"""Insights: the market view, content lift, timing and an Aaj Tak strategy, from the stored videos.

Video types: Shorts (vertical), Regular video (horizontal upload), Premiere, Live (live streams).
Lift: a video's views divided by the typical (median) views of the same channel in the same type.
1.00 is the channel's normal; 1.39 means 39% better than normal. A group's lift is the median of
its videos' lifts, so one viral video does not decide it.
Views are lifetime views in the uploaded file (counted when the file was made), so newer videos have
had less time; lifts compare videos of the same channel and type, which softens that.
"""
import re
import statistics as st
from collections import Counter, defaultdict
from datetime import date, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .db import SessionLocal, get_db
from .models import YtUpload, YtVideo
from .topics import TOPIC_NAMES
from .viral import find_stories

router = APIRouter(prefix="/api/yt")
_cache: dict = {}
IST = timedelta(hours=5, minutes=30)
TYPES = [("short", "Shorts", "शॉर्ट्स"), ("regular", "Regular video", "सामान्य वीडियो"), ("premiere", "Premiere", "प्रीमियर"), ("live", "Live", "लाइव")]
TN = {k: (en, hi) for k, en, hi in TYPES}
TOPN = {k: (en, hi) for k, en, hi in TOPIC_NAMES}
WD = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

# programme type, read from the title (first match wins)
FORMS = [
    ("rolling", "24×7 / rolling live", "24×7 / लगातार लाइव", r"live tv|24x7|24\*7|24 x 7|non ?stop|लगातार|nonstop"),
    ("results", "Results / counting", "नतीजे / गिनती", r"result|नतीजे|नतीजा|counting|मतगणना|exit poll|एग्जिट पोल"),
    ("bulletin", "Bulletin / headlines", "बुलेटिन / हेडलाइंस", r"top news|headlines|हेडलाइंस|superfast|सुपरफास्ट|100 news|100 खबरें|fatafat|फटाफट|bulletin|बुलेटिन|बड़ी खबरें|news updates"),
    ("astrology", "Astrology", "ज्योतिष", r"राशिफल|rashifal|horoscope|ज्योतिष|astro|राशि |kundli|कुंडली|vastu|वास्तु|शुभ मुहूर्त"),
    ("debate", "Debate / anchor show", "बहस / एंकर शो", r"debate|बहस|halla bol|dangal|black (?:and|&) white|\bdna\b|aaj ki baat|desh ki pathshala|taal thok|ताल ठोक|"
                                                       r"kurukshetra|कुरुक्षेत्र|mahaul kya hai|sawa+l india ka|khabardar|master stroke|news punch|chitra tripathi|rubika|"
                                                       r"sandeep chaudhary|anjana om kashyap|sushant sinha|amish devgan|arpita a+rya|sweta singh|kishore ajwani"),
    ("interview", "Interview / podcast", "इंटरव्यू / पॉडकास्ट", r"interview|इंटरव्यू|podcast|पॉडकास्ट|exclusive|एक्सक्लूसिव|बातचीत|summit|सम्मेलन|conclave|manch|मंच|masterclass"),
    ("explainer", "Explainer", "समझाने वाला", r"explain|explainer|समझिए|समझें|जानिए|क्या है|kya hai|why |क्यों|कैसे|analysis|विश्लेषण|decode"),
    ("speech", "Speech / statement", "भाषण / बयान", r"speech|भाषण|statement|बयान|press conference|प्रेस कॉन्फ्रेंस|बोले|reaction|प्रतिक्रिया"),
    ("viralclip", "Viral clip", "वायरल क्लिप", r"viral|वायरल|caught on camera|कैमरे में कैद|cctv|video सामने"),
]
_FORMS = [(k, en, hi, re.compile(p, re.I)) for k, en, hi, p in FORMS]
# festivals and scheduled events: the day with most mentions is "the day"
EVENTS = {
    "Diwali": r"diwali|दिवाली|दीपावली|deepawali",
    "Chhath": r"chhath|छठ",
    "Govardhan & Bhai Dooj": r"govardhan|गोवर्धन|bhai dooj|भाई दूज|भैया दूज",
    "Dhanteras": r"dhanteras|धनतेरस",
    "Dev Deepawali": r"dev deepawali|देव दीपावली|dev diwali",
    "Guru Nanak Jayanti": r"guru nanak|गुरु नानक|gurpurab|गुरुपर्व|प्रकाश पर्व",
    "Karwa Chauth": r"karwa chauth|करवा चौथ",
    "Navratri & Dussehra": r"navratri|नवरात्र|dussehra|दशहरा|durga puja|दुर्गा पूजा",
    "Election results": r"election result|चुनाव परिणाम|चुनाव नतीजे|counting|मतगणना",
}
_EVENTS = {k: re.compile(p, re.I) for k, p in EVENTS.items()}


def vtype(fmt, kind):
    if fmt == "short":
        return "short"
    if fmt == "live":
        return "live"
    return "premiere" if kind == "premiere" else "regular"


def form_of(title):
    t = (title or "").lower()
    return next((k for k, _, _, rx in _FORMS if rx.search(t)), None)


def med(xs):
    return st.median(xs) if xs else None


def r2(x, d=2):
    return None if x is None else round(x, d)


@router.get("/market")
def market(start: str | None = None, end: str | None = None, channel: str = "Aaj Tak", db: Session = Depends(get_db)):
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        return {"empty": True}
    s, e = (date.fromisoformat(start) if start else lo), (date.fromisoformat(end) if end else hi)
    key = (s, e, channel, db.scalar(select(func.max(YtUpload.id))), db.scalar(select(func.count()).select_from(YtVideo)),
           db.scalar(select(func.count()).select_from(YtVideo).where(YtVideo.kind.is_(None))))
    if key in _cache:
        return _cache[key]
    rows = db.execute(select(YtVideo.id, YtVideo.channel, YtVideo.title, YtVideo.url, YtVideo.published, YtVideo.day, YtVideo.hour,
                             YtVideo.weekday, YtVideo.fmt, YtVideo.kind, YtVideo.topic, YtVideo.length_s, YtVideo.views,
                             YtVideo.likes, YtVideo.comments).where(YtVideo.day >= s, YtVideo.day <= e)).all()
    if not rows:
        return {"empty": True}
    P = channel
    chans = sorted({r.channel for r in rows})
    T = [vtype(r.fmt, r.kind) for r in rows]
    F = [form_of(r.title) for r in rows]

    # ---- per channel and type: typical views, hits ----
    views = defaultdict(list)
    for r, t in zip(rows, T):
        views[(r.channel, t)].append(r.views)
    base = {k: med(v) or 1 for k, v in views.items()}
    lift = [r.views / base[(r.channel, t)] for r, t in zip(rows, T)]

    def stats(vs):
        n = len(vs)
        return {"n": n, "views": sum(vs), "med": med(vs), "vpu": sum(vs) / n if n else None,
                "m1": sum(v >= 1_000_000 for v in vs), "k100": sum(v >= 100_000 for v in vs),
                "p100k": sum(v >= 100_000 for v in vs) / n * 100 if n else None}

    typewins = {}
    for t, _, _ in TYPES:
        per = {c: stats(views[(c, t)]) for c in chans if views.get((c, t))}
        lead = max(per, key=lambda c: (per[c]["m1"], per[c]["views"])) if per else None
        typewins[t] = {"rows": per, "leader": lead}

    # ---- concentration ----
    by_ch = defaultdict(list)
    for r in rows:
        by_ch[r.channel].append(r.views)

    def conc(vs):
        vs = sorted(vs, reverse=True)
        tot = sum(vs) or 1
        n = len(vs)
        k1, k10 = max(1, round(n * 0.01)), max(1, round(n * 0.10))
        return {"n": n, "views": sum(vs), "top1": sum(vs[:k1]) / tot * 100, "top10": sum(vs[:k10]) / tot * 100,
                "bot50": sum(vs[n - n // 2:]) / tot * 100, "top10v": sum(vs[:10]) / tot * 100}
    concentration = {c: conc(v) for c, v in by_ch.items()}
    concentration["__all__"] = conc([r.views for r in rows])

    # ---- lift by topic and by programme type: market (all channels) and each channel ----
    def lift_table(keyf, min_n):
        mk, ch = defaultdict(list), defaultdict(list)
        hits = defaultdict(int)
        for r, t, l in zip(rows, T, lift):
            k = keyf(r)
            if k is None:
                continue
            mk[(t, k)].append(l)
            ch[(r.channel, t, k)].append((l, r.views))
            hits[(t, k)] += r.views >= 100_000
        market_rows = defaultdict(list)
        for (t, k), ls in mk.items():
            if len(ls) >= min_n:
                market_rows[t].append({"k": k, "n": len(ls), "lift": r2(med(ls)), "p100k": r2(hits[(t, k)] / len(ls) * 100, 1)})
        for t in market_rows:
            market_rows[t].sort(key=lambda x: -x["lift"])
        per = defaultdict(lambda: defaultdict(list))
        tot_ch = defaultdict(int)
        for (c, t), vs in views.items():
            tot_ch[(c, t)] = len(vs)
        for (c, t, k), lv in ch.items():
            if len(lv) >= max(10, min_n // 2):
                per[c][t].append({"k": k, "n": len(lv), "lift": r2(med([x for x, _ in lv])), "share": r2(len(lv) / tot_ch[(c, t)] * 100, 1),
                                  "views": sum(v for _, v in lv)})
        for c in per:
            for t in per[c]:
                per[c][t].sort(key=lambda x: -x["lift"])
        return {"market": market_rows, "channels": per}
    topics = lift_table(lambda r: r.topic or "other", 40)
    forms = lift_table(lambda r: form_of(r.title), 40)

    # ---- the month day by day: views of each day's uploads, and what drove the biggest days ----
    day_t = defaultdict(lambda: defaultdict(int))
    day_topic = defaultdict(lambda: defaultdict(int))
    day_top = defaultdict(list)
    for r, t in zip(rows, T):
        day_t[r.day][t] += r.views
        day_topic[r.day][r.topic or "other"] += r.views
        day_top[r.day].append(r)
    days = sorted(day_t)
    totals = {d: sum(day_t[d].values()) for d in days}
    typical_day = med(list(totals.values())) or 1
    daily = [{"day": d.isoformat(), **{t: day_t[d].get(t, 0) for t, _, _ in TYPES}, "total": totals[d]} for d in days]
    spikes = []
    for d in sorted(days, key=lambda d: -totals[d])[:6]:
        top3 = sorted(day_top[d], key=lambda r: -r.views)[:3]
        spikes.append({"day": d.isoformat(), "total": totals[d], "x_typical": r2(totals[d] / typical_day),
                       "topics": [{"k": k, "views": v} for k, v in sorted(day_topic[d].items(), key=lambda x: -x[1])[:4]],
                       "videos": [{"channel": r.channel, "title": r.title, "url": r.url, "views": r.views, "type": vtype(r.fmt, r.kind)} for r in top3]})

    # ---- hour and weekday: share of uploads and typical views ----
    hour_n, hour_v = Counter(), defaultdict(list)
    wd_n, wd_v = Counter(), defaultdict(list)
    for r in rows:
        hour_n[r.hour] += 1; hour_v[r.hour].append(r.views)
        wd_n[r.weekday] += 1; wd_v[r.weekday].append(r.views)
    n_wd = Counter(d.weekday() for d in days)
    total_n = len(rows)
    hours = [{"h": h, "share": r2(hour_n[h] / total_n * 100, 2), "med": med(hour_v[h]), "n": hour_n[h]} for h in range(24)]
    weekdays = [{"d": WD[w], "i": w, "per_day": r2(wd_n[w] / max(1, n_wd[w]), 1), "med": med(wd_v[w])} for w in range(7)]
    our_hours = defaultdict(list)
    for r in rows:
        if r.channel == P:
            our_hours[r.hour].append(r.views)
    for x in hours:
        x["ours_med"] = med(our_hours[x["h"]]) if len(our_hours[x["h"]]) >= 10 else None
        x["ours_n"] = len(our_hours[x["h"]])

    # ---- breaking stories: who is fast, and does being first pay ----
    stories = [x for x in find_stories(rows, 300) if len({rows[j].channel for j in x[1]}) >= 3]
    lag_by_ch = defaultdict(list)
    BUCKETS = [("0-3h", 3), ("3-12h", 12), ("12-24h", 24), ("day2", 48), ("day3-4", 96), ("later", 10 ** 9)]
    lag_lift = defaultdict(list)
    lag_lift_us = defaultdict(list)
    story_rows = []
    for i, members, sig in stories:
        t0 = min(rows[j].published for j in members)
        first = {}
        for j in members:
            r = rows[j]
            if r.channel not in first or r.published < first[r.channel]:
                first[r.channel] = r.published
            hrs = (r.published - t0).total_seconds() / 3600
            b = next(k for k, lim in BUCKETS if hrs < lim)
            lag_lift[b].append(lift[j])
            if r.channel == P:
                lag_lift_us[b].append(lift[j])
        for c, t in first.items():
            lag_by_ch[c].append((t - t0).total_seconds() / 3600)
        first_ch = min(first, key=first.get)
        story_rows.append({"title": rows[i].title, "url": rows[i].url, "channels": len(first), "first": first_ch,
                           "t0": (t0 + IST).isoformat(timespec="minutes"), "videos": len(members),
                           "views": sum(rows[j].views for j in members),
                           "our_lag": r2((first[P] - t0).total_seconds() / 3600, 1) if P in first else None})
    speed = sorted([{"ch": c, "stories": len(v), "lag": r2(med(v), 1), "w3": r2(sum(x <= 3 for x in v) / len(v) * 100, 1)}
                    for c, v in lag_by_ch.items() if len(v) >= max(3, len(stories) // 5)], key=lambda x: x["lag"])
    timing = {"buckets": [k for k, _ in BUCKETS],
              "all": {k: {"lift": r2(med(v)), "n": len(v)} for k, v in lag_lift.items()},
              "ours": {k: {"lift": r2(med(v)), "n": len(v)} for k, v in lag_lift_us.items()},
              "speed": speed, "stories": story_rows[:40], "n_stories": len(stories)}

    # ---- festivals and scheduled events: before, on the day, after ----
    events = []
    for name, rx in _EVENTS.items():
        idx = [k for k, r in enumerate(rows) if rx.search((r.title or "").lower())]
        if len(idx) < 60:
            continue
        peak = Counter(rows[k].day for k in idx).most_common(1)[0][0]
        phases = defaultdict(list); phases_us = defaultdict(list); per_ch = Counter()
        for k in idx:
            r = rows[k]
            ph = "before" if r.day < peak else "day" if r.day == peak else "after"
            phases[ph].append(lift[k]); per_ch[r.channel] += 1
            if r.channel == P:
                phases_us[ph].append(lift[k])
        events.append({"event": name, "day": peak.isoformat(), "n": len(idx),
                       "all": {p: {"lift": r2(med(v)), "n": len(v)} for p, v in phases.items()},
                       "ours": {p: {"lift": r2(med(v)), "n": len(v)} for p, v in phases_us.items()},
                       "channels": dict(per_ch.most_common())})
    events.sort(key=lambda x: -x["n"])

    # ---- Shorts length, for the strategy ----
    def band(sec):
        return "≤15 s" if sec <= 15 else "16–30 s" if sec <= 30 else "31–60 s" if sec <= 60 else "over 60 s"
    sh_len = defaultdict(lambda: defaultdict(list))
    for r, t in zip(rows, T):
        if t == "short":
            sh_len["__all__"][band(r.length_s)].append(r.views)
            if r.channel == P:
                sh_len[P][band(r.length_s)].append(r.views)
    shorts_len = {who: {b: {"n": len(v), "med": med(v)} for b, v in d.items()} for who, d in sh_len.items()}

    out = {"empty": False, "start": s.isoformat(), "end": e.isoformat(), "channel": P, "channels": chans,
           "types": TYPES, "topic_names": TOPIC_NAMES, "forms": [(k, en, hi) for k, en, hi, _ in FORMS],
           "typewins": typewins, "concentration": concentration, "topics": topics, "progforms": forms,
           "daily": daily, "typical_day": typical_day, "spikes": spikes, "hours": hours, "weekdays": weekdays,
           "timing": timing, "events": events, "shorts_len": shorts_len}
    out["strategy"] = strategy(out)
    while len(_cache) >= 4:
        _cache.pop(next(iter(_cache)))
    _cache[key] = out
    return out


SKIP = {"other", "bulletin", "viral"}          # too mixed to recommend


def strategy(m):
    """Aaj Tak's position per video type, SWOT, what to stop, timing rules and first steps: each with its numbers."""
    P = m["channel"]
    tw, tp = m["typewins"], m["topics"]
    pct = lambda x: f"{x:.1f}%"
    k = lambda x: f"{x:,.0f}"

    def tname(t):
        return TN[t]
    glance, S, W, O, Tt, stop, steps = [], [], [], [], [], [], []
    for t, en, hi in TYPES:
        rows = tw[t]["rows"]
        if P not in rows:
            continue
        us, lead = rows[P], tw[t]["leader"]
        ld = rows[lead]
        rk_m1 = sorted(rows, key=lambda c: -rows[c]["m1"]).index(P) + 1
        rk_p = sorted(rows, key=lambda c: -(rows[c]["p100k"] or 0)).index(P) + 1
        mkt_med = med([r["med"] for c, r in rows.items() if c != P and r["med"]])
        mine = [x for x in tp["channels"].get(P, {}).get(t, []) if x["k"] not in SKIP]
        best = next((x for x in mine if x["n"] >= 25), None)
        worst = next((x for x in reversed(mine) if x["n"] >= 50), None)
        leading = lead == P
        line_en = (f"Leads {en}: {us['m1']} videos above 1M, {pct(us['p100k'] or 0)} cross 100K." if leading else
                   f"#{rk_m1} on 1M+ videos ({us['m1']} vs {lead} {ld['m1']}); {pct(us['p100k'] or 0)} cross 100K vs {pct(ld['p100k'] or 0)}.")
        line_hi = (f"{hi} में आगे: 10 लाख+ वाले {us['m1']} वीडियो, {pct(us['p100k'] or 0)} 1 लाख पार।" if leading else
                   f"10 लाख+ वीडियो में #{rk_m1} ({us['m1']}, {lead} {ld['m1']}); 1 लाख पार {pct(us['p100k'] or 0)}, उनके {pct(ld['p100k'] or 0)}।")
        do_en = (f"Keep it; push {TOPN.get(best['k'], (best['k'],))[0]} (lift {best['lift']})." if best and leading else
                 f"Close the gap: more {TOPN.get(best['k'], (best['k'],))[0]} (our best, lift {best['lift']})" + (f"; less {TOPN.get(worst['k'], (worst['k'],))[0]} (lift {worst['lift']})." if worst and worst['lift'] < 0.8 else ".") if best else "Not enough videos to read.")
        do_hi = (f"जारी रखें; {TOPN.get(best['k'], ('', best['k']))[1]} बढ़ाएँ (लिफ़्ट {best['lift']})।" if best and leading else
                 f"अंतर कम करें: {TOPN.get(best['k'], ('', best['k']))[1]} ज़्यादा (हमारा सबसे अच्छा, लिफ़्ट {best['lift']})" + (f"; {TOPN.get(worst['k'], ('', worst['k']))[1]} कम (लिफ़्ट {worst['lift']})।" if worst and worst['lift'] < 0.8 else "।") if best else "पढ़ने के लिए पर्याप्त वीडियो नहीं।")
        glance.append({"type": t, "now": [line_en, line_hi], "do": [do_en, do_hi], "lead": lead, "rank_m1": rk_m1, "rank_p100k": rk_p,
                       "us": us, "leader": ld, "market_med": mkt_med})
        if leading or rk_m1 <= 2:
            S.append({"t": [f"Strong in {en}", f"{hi} में मज़बूत"], "e": [f"{us['m1']} videos above 1M (#{rk_m1} of {len(rows)}).", f"10 लाख+ वाले {us['m1']} वीडियो ({len(rows)} में #{rk_m1})।"], "type": t})
        elif (us["p100k"] or 0) < (ld["p100k"] or 0) / 2:
            W.append({"t": [f"Behind in {en}", f"{hi} में पीछे"], "e": [f"{pct(us['p100k'] or 0)} of our {en.lower()} cross 100K; {lead}: {pct(ld['p100k'] or 0)}.",
                                                                     f"हमारे {pct(us['p100k'] or 0)} {hi} 1 लाख पार; {lead}: {pct(ld['p100k'] or 0)}।"], "type": t})
        for x in mine:
            if x["n"] >= 30 and x["lift"] >= 1.4:
                S.append({"t": [f"{TOPN.get(x['k'], (x['k'],))[0]} in {en}", f"{hi} में {TOPN.get(x['k'], ('', x['k']))[1]}"],
                          "e": [f"Lift {x['lift']} on {x['n']} videos.", f"{x['n']} वीडियो पर लिफ़्ट {x['lift']}।"], "type": t, "k": x["k"]})
            if x["n"] >= 100 and x["lift"] <= 0.7:
                stop.append({"t": [f"{TOPN.get(x['k'], (x['k'],))[0]} {en.lower()}", f"{TOPN.get(x['k'], ('', x['k']))[1]} {hi}"],
                             "e": [f"{k(x['n'])} videos ({x['share']}% of our {en.lower()}) at {x['lift']} of normal.",
                                   f"{k(x['n'])} वीडियो (हमारे {hi} का {x['share']}%) सामान्य के {x['lift']} पर।"], "type": t, "k": x["k"]})
        for x in [y for y in tp["market"].get(t, []) if y["k"] not in SKIP]:
            ours = next((y for y in tp["channels"].get(P, {}).get(t, []) if y["k"] == x["k"]), None)
            if x["lift"] >= 1.3 and (ours is None or ours["share"] < 3) and not any(y.get("k") == x["k"] and y["type"] == t for y in S):
                O.append({"t": [f"{TOPN.get(x['k'], (x['k'],))[0]} in {en}", f"{hi} में {TOPN.get(x['k'], ('', x['k']))[1]}"],
                          "e": [f"Market lift {x['lift']} on {k(x['n'])} videos; " + (f"only {ours['share']}% of ours." if ours else "we barely post it."),
                                f"बाज़ार में {k(x['n'])} वीडियो पर लिफ़्ट {x['lift']}; " + (f"हमारे सिर्फ़ {ours['share']}%।" if ours else "हम लगभग नहीं करते।")], "type": t, "k": x["k"]})
        if not leading and ld["m1"] >= max(5, 3 * max(1, us["m1"])):
            Tt.append({"t": [f"{lead} dominates {en}", f"{hi} में {lead} हावी"], "e": [f"{ld['m1']} videos above 1M against our {us['m1']}.", f"10 लाख+ वाले {ld['m1']} वीडियो, हमारे {us['m1']}।"], "type": t})
    # programme types to stop
    for x in m["progforms"]["channels"].get(P, {}).get("regular", []) + m["progforms"]["channels"].get(P, {}).get("premiere", []):
        if x["n"] >= 80 and x["lift"] <= 0.7:
            nm = next((en for kk, en, hi, _ in FORMS if kk == x["k"]), x["k"]); nh = next((hi for kk, en, hi, _ in FORMS if kk == x["k"]), x["k"])
            stop.append({"t": [f"{nm} videos", f"{nh} वीडियो"], "e": [f"{k(x['n'])} videos at {x['lift']} of normal.", f"{k(x['n'])} वीडियो सामान्य के {x['lift']} पर।"], "type": "regular"})
    # long Shorts
    sl = m["shorts_len"].get(P, {})
    if sl.get("over 60 s", {}).get("n", 0) >= 30 and sl.get("≤15 s", {}).get("med"):
        long_, short_ = sl["over 60 s"], sl["≤15 s"]
        if long_["med"] < short_["med"] * 0.7:
            stop.append({"t": ["Shorts over 60 seconds", "60 सेकंड से लंबे शॉर्ट्स"], "e": [f"{k(long_['n'])} of them, typical {k(long_['med'])} views; ≤15 s Shorts get {k(short_['med'])}.",
                                                                                     f"{k(long_['n'])} शॉर्ट्स, आम {k(long_['med'])} व्यूज़; ≤15 सेकंड वाले {k(short_['med'])}।"], "type": "short"})
    # timing rules
    hrs = m["hours"]
    busy = sorted(hrs, key=lambda x: -x["share"])[:6]
    best_h = sorted([x for x in hrs if x["n"] >= 200], key=lambda x: -(x["med"] or 0))[:3]
    wk = m["weekdays"]
    wkend = [x for x in wk if x["i"] >= 5]; wkday = [x for x in wk if x["i"] < 5]
    rules = []
    if best_h:
        bh = ", ".join(f"{x['h']}:00" for x in best_h)
        bz = ", ".join(f"{x['h']}:00" for x in busy[:3])
        rules.append([f"Best hours to post (market): {bh} IST, typical {k(best_h[0]['med'])} views. Busiest hours: {bz}.",
                      f"पोस्ट के सबसे अच्छे घंटे (बाज़ार): {bh} IST, आम {k(best_h[0]['med'])} व्यूज़। सबसे व्यस्त: {bz}।"])
    if wkend and wkday:
        a, b = med([x["med"] for x in wkend if x["med"]]), med([x["med"] for x in wkday if x["med"]])
        u1, u2 = med([x["per_day"] for x in wkend]), med([x["per_day"] for x in wkday])
        if a and b and u1 and u2:
            rules.append([f"Weekends: {abs(round((u1 / u2 - 1) * 100))}% {'fewer' if u1 < u2 else 'more'} uploads than weekdays; the typical video gets {abs(round((a / b - 1) * 100))}% {'more' if a > b else 'fewer'} views.",
                          f"सप्ताहांत: कार्यदिवस से {abs(round((u1 / u2 - 1) * 100))}% {'कम' if u1 < u2 else 'ज़्यादा'} अपलोड; आम वीडियो को {abs(round((a / b - 1) * 100))}% {'ज़्यादा' if a > b else 'कम'} व्यूज़।"])
    sp = m["timing"]["speed"]
    me = next((x for x in sp if x["ch"] == P), None)
    first = m["timing"]["all"].get("0-3h", {}).get("lift")
    if me:
        rules.append([f"Breaking news: we post our first video {me['lag']} h after the first channel (#{sp.index(me) + 1} of {len(sp)}); within 3 h on {me['w3']}% of stories." + (f" Videos in the first 3 h run at {first} of normal." if first else ""),
                      f"ब्रेकिंग न्यूज़: पहले चैनल के {me['lag']} घंटे बाद हमारा पहला वीडियो ({len(sp)} में #{sp.index(me) + 1}); {me['w3']}% खबरों पर 3 घंटे में।" + (f" पहले 3 घंटों के वीडियो सामान्य के {first} पर।" if first else "")])
    # first steps: the biggest gaps and stops, in order
    for g in sorted([x for x in glance if x["lead"] != P], key=lambda x: x["rank_m1"])[:2]:
        steps.append(g["do"])
    for x in stop[:2]:
        steps.append([f"Stop or move: {x['t'][0]} ({x['e'][0]})", f"रोकें या हटाएँ: {x['t'][1]} ({x['e'][1]})"])
    if me and me["w3"] < 70:
        steps.append(["Race on big stories: a Short and a live stream within 3 hours.", "बड़ी खबरों पर तेज़ी: 3 घंटे में एक शॉर्ट और एक लाइव स्ट्रीम।"])
    return {"glance": glance, "swot": {"S": S[:6], "W": W[:6], "O": O[:6], "T": Tt[:6]}, "stop": stop[:6], "rules": rules, "steps": steps[:6]}


def warm():
    """Work out the whole period once in the background after start-up, so the first visit does not wait."""
    import threading

    def run():
        try:
            with SessionLocal() as db:
                market(None, None, "Aaj Tak", db)
        except Exception:
            pass
    threading.Thread(target=run, daemon=True).start()
