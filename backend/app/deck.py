"""One-click presentation: the monthly YouTube review deck, built from the stored videos.

build_spec() works out every slide as plain data (title, chart, takeaways, tables); the page previews that
spec and deck_pptx.render() turns the same spec into a PowerPoint file with native, editable charts.
Takeaways are written from the numbers by rules; the executive summary can be reworded by the local
AI model (Qwen through Ollama, on this computer) when asked, and falls back to the rule-written text.
"""
import re
import statistics as st
from collections import Counter, defaultdict
from datetime import date, datetime

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import market as MARKET
from .db import get_db
from .models import YtDeck, YtUpload, YtVideo
from .topics import TOPIC_NAMES

router = APIRouter(prefix="/api/yt")
US = "Aaj Tak"
WINDOWS = [("12–7 AM", 0, 6), ("7–10 AM", 7, 9), ("10 AM–1 PM", 10, 12), ("1–5 PM", 13, 16), ("5–9 PM", 17, 20), ("9–11 PM", 21, 22), ("11 PM–12 AM", 23, 23)]
SHORT_LEN = [("1–10 s", 10), ("11–30 s", 30), ("31–60 s", 60), ("Over 1 min", 10 ** 9)]
FMT = {"short": "Shorts", "video": "Long form", "live": "Live"}
TN = {k: en for k, en, _ in TOPIC_NAMES}
_cache: dict = {}


def M(v):              # views in millions, 1 decimal
    return round(v / 1e6, 1)


def mn(v):             # "992.4M" / "88.3K"
    return f"{v / 1e9:.2f}B" if v >= 1e9 else f"{v / 1e6:.1f}M" if v >= 1e6 else f"{v / 1e3:.1f}K" if v >= 1e3 else f"{v:,.0f}"


def pct(a, b, d=0):
    return round(a / b * 100, d) if b else 0


def ordinal_rank(order, ch):
    return order.index(ch) + 1 if ch in order else None


def build_spec(db: Session, start: str | None, end: str | None, keywords: list[list[str]], ai: bool = False) -> dict:
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        raise HTTPException(400, "No YouTube data uploaded yet: upload the Excel file first.")
    s = date.fromisoformat(start) if start else lo
    e = date.fromisoformat(end) if end else hi
    rows = db.execute(select(YtVideo.id, YtVideo.channel, YtVideo.title, YtVideo.url, YtVideo.fmt, YtVideo.kind, YtVideo.day, YtVideo.hour,
                             YtVideo.length_s, YtVideo.views, YtVideo.likes, YtVideo.comments, YtVideo.topic)
                      .where(YtVideo.day >= s, YtVideo.day <= e)).all()
    if not rows:
        raise HTTPException(400, "No videos in this period.")
    per = defaultdict(lambda: defaultdict(lambda: {"n": 0, "v": 0, "l": 0, "c": 0}))
    for r in rows:
        for f in (r.fmt, "all"):
            o = per[r.channel][f]
            o["n"] += 1; o["v"] += r.views; o["l"] += r.likes; o["c"] += r.comments
    chans = sorted(per, key=lambda c: -per[c]["all"]["v"])
    if US not in chans:
        raise HTTPException(400, f"{US} has no videos in this period.")
    V = lambda c, f="all": per[c][f]["v"]
    N = lambda c, f="all": per[c][f]["n"]
    period = f"{s.strftime('%d %b %Y')} – {e.strftime('%d %b %Y')}"
    src = f"Source: YouTube data (uploaded Excel) · {len(chans)} Hindi news channels · {period} · views as counted when the file was made"
    slides = []

    # ---------------- cover ----------------
    slides.append({"type": "cover", "title": "YouTube Performance Review", "subtitle": "Hindi news channels · Aaj Tak against the market",
                   "period": period, "meta": f"{len(rows):,} videos · {len(chans)} channels · generated {datetime.now().strftime('%d %b %Y')}"})

    # ---------------- overall ----------------
    order_all = chans
    order_ns = sorted(chans, key=lambda c: -(V(c) - V(c, "short")))
    order_lf = sorted(chans, key=lambda c: -V(c, "video"))
    order_lv = sorted(chans, key=lambda c: -V(c, "live"))
    top1, top2 = chans[0], chans[1]
    sh = lambda c: pct(V(c, "short"), V(c))
    r_all, r_ns = ordinal_rank(order_all, US), ordinal_rank(order_ns, US)
    mk = MARKET.market(s.isoformat(), e.isoformat(), US, db)     # cached analysis: type wins, pools, strategy …
    types = [t for t, _, _ in MARKET.TYPES]
    our_m1 = sum((mk["typewins"][t]["rows"].get(US) or {}).get("m1", 0) for t in types)
    lead_m1 = max(sum((mk["typewins"][t]["rows"].get(c) or {}).get("m1", 0) for t in types) for c in chans)
    pools = mk.get("pools") or []
    led = [p for p in pools if p["lead"] == US]
    facts = [
        f"{top1} and {top2} lead total views ({mn(V(top1))} and {mn(V(top2))}), with {sh(top1):.0f}% and {sh(top2):.0f}% coming from Shorts.",
        (f"{US} ranks #{r_all} of {len(chans)} on total views but #{r_ns} when Shorts are left out" if r_all != r_ns else f"{US} ranks #{r_all} of {len(chans)} on total views, with or without Shorts") + f": {sh(US):.0f}% of our views come from Shorts.",
        f"Long form: {order_lf[0]} leads ({mn(V(order_lf[0], 'video'))}); {US} is #{ordinal_rank(order_lf, US)}. Live: {order_lv[0]} leads ({mn(V(order_lv[0], 'live'))}); {US} is #{ordinal_rank(order_lv, US)}.",
        f"{US} led {len(led)} of the {len(pools)} biggest stories of the period and has {our_m1} videos above 1M views (the leader has {lead_m1}).",
    ]
    summary_by_ai = False
    if ai:
        try:
            from .ask import _llm
            txt = _llm([{"role": "system", "content": "You write the executive summary of a monthly YouTube review for Aaj Tak's editors. "
                         "Rewrite the facts below as exactly 4 crisp bullet sentences, one per line, each starting with '- '. Keep every number and name exactly as given; add nothing new."},
                        {"role": "user", "content": "\n".join(f"- {x}" for x in facts)}], num_predict=320, timeout=150)
            ai_lines = [re.sub(r"^[-•*\d.)\s]+", "", x).strip() for x in txt.splitlines() if x.strip()]
            nums = lambda t: set(re.findall(r"\d+(?:\.\d+)?", t))
            names = [c for c in chans if c in " ".join(facts)]
            if len(ai_lines) >= 3 and nums(" ".join(ai_lines)) <= nums(" ".join(facts)) | {"1", "2", "3", "4"} and all(c in " ".join(ai_lines) for c in names):
                facts, summary_by_ai = ai_lines[:4], True       # only when no number was changed or invented
        except Exception:
            pass
    slides.append({"type": "summary", "title": "Executive summary", "section": "Overview",
                   "kpis": [{"label": "Rank on total views", "value": f"#{r_all}", "sub": f"of {len(chans)} channels"},
                            {"label": "Rank without Shorts", "value": f"#{r_ns}", "sub": "Long form + Live"},
                            {"label": "Our videos above 1M views", "value": f"{our_m1}", "sub": f"leader: {lead_m1}"},
                            {"label": "Big stories we led", "value": f"{len(led)} / {len(pools)}", "sub": "story pools"}],
                   "takeaways": facts, "by_ai": summary_by_ai, "source": src})
    slides.append({"type": "section", "title": "Where the views come from", "subtitle": "Shorts, Long form and Live, channel by channel"})
    slides.append({"type": "chart", "section": "Overview",
                   "title": f"Shorts drive the market: {top1} and {top2} lead; {US} is #{r_all} overall" + (f" but #{r_ns} without Shorts" if r_ns != r_all else ", with or without Shorts"),
                   "subtitle": "Video views (M) by format · channels ranked by total views",
                   "chart": {"type": "stacked_bar", "categories": chans, "unit": "M",
                             "series": [{"name": FMT[f], "values": [M(V(c, f)) for c in chans], "color": col} for f, col in (("short", "8A5FA8"), ("video", "3E6FA8"), ("live", "C08A2E"))]},
                   "takeaways": [f"{top1}: {mn(V(top1))} views, {sh(top1):.0f}% from Shorts.", f"{top2}: {mn(V(top2))} views, {sh(top2):.0f}% from Shorts.",
                                 f"{US}: {mn(V(US))} views, {sh(US):.0f}% from Shorts; #{r_all} with Shorts, #{r_ns} without.",
                                 f"Long form leader: {order_lf[0]} ({mn(V(order_lf[0], 'video'))}); Live leader: {order_lv[0]} ({mn(V(order_lv[0], 'live'))})."],
                   "source": src})

    vm = views_matrix(rows, chans)
    slides.append({**vm, "section": "Overview", "title": "Shorts lead view contribution while long form remains limited",
                   "subtitle": f"Video views (Mn) by format · {period} · {US} rank in the top row", "source": src})

    # daily trend
    days = sorted({r.day for r in rows})
    dv = defaultdict(lambda: defaultdict(int))
    for r in rows:
        dv[r.channel][r.day] += r.views
    trend_ch = [c for c in chans[:4]] + ([US] if US not in chans[:4] else [])
    ranks = []
    for d in days:
        od = sorted(chans, key=lambda c: -dv[c][d])
        ranks.append(od.index(US) + 1)
    best_d = max(days, key=lambda d: dv[US][d])
    slides.append({"type": "chart", "section": "Overview",
                   "title": f"Daily views: {US} ranked between #{min(ranks)} and #{max(ranks)} each day; its biggest day was {best_d.strftime('%d %b')}",
                   "subtitle": f"Views (M) of each day's uploads, by day of {days[0].strftime('%B')} · top channels and " + US,
                   "chart": {"type": "line", "categories": [d.strftime("%d") for d in days], "unit": "M",
                             "series": [{"name": c, "values": [M(dv[c][d]) for d in days]} for c in trend_ch]},
                   "takeaways": [f"{US} was #1 on {sum(1 for x in ranks if x == 1)} of {len(days)} days and in the top 3 on {sum(1 for x in ranks if x <= 3)}.",
                                 f"Best day for {US}: {best_d.strftime('%d %b')} with {mn(dv[US][best_d])} views.",
                                 (f"Market's biggest day: {date.fromisoformat(mk['spikes'][0]['day']).strftime('%d %b')} ({mn(mk['spikes'][0]['total'])} views across channels)." if mk.get('spikes') else "")],
                   "source": src})

    # upload windows
    win = defaultdict(lambda: [0] * len(WINDOWS))
    for r in rows:
        i = next(k for k, (_, a, b) in enumerate(WINDOWS) if a <= r.hour <= b)
        win[r.channel][i] += 1
    by_up = sorted(chans, key=lambda c: -N(c))
    wch = by_up[:4] + ([US] if US not in by_up[:4] else [])
    tot_w = [sum(win[c][i] for c in chans) for i in range(len(WINDOWS))]
    mid = sum(tot_w[2:5]) / (sum(tot_w) or 1) * 100
    peak = lambda c: WINDOWS[max(range(len(WINDOWS)), key=lambda i: win[c][i])][0]
    slides.append({"type": "chart", "section": "Overview",
                   "title": f"Uploads pile up between 10 AM and 9 PM ({mid:.0f}% of all videos); {US} peaks at {peak(US)}",
                   "subtitle": "Videos uploaded per time window (IST) · biggest uploaders and " + US,
                   "chart": {"type": "column", "categories": [w for w, _, _ in WINDOWS], "unit": "",
                             "series": [{"name": c, "values": [win[c][i] for i in range(len(WINDOWS))]} for c in wch]},
                   "takeaways": [f"{c}: {N(c):,} uploads, busiest at {peak(c)}." for c in wch[:3]] + ([f"{US}: {N(US):,} uploads, busiest at {peak(US)}."] if US not in wch[:3] else [f"{pct(sum(win[US][2:5]), N(US))}% of {US}'s uploads go out between 10 AM and 9 PM."]),
                   "source": src})

    # ---------------- Shorts ----------------
    slides.append({"type": "section", "title": "Shorts", "subtitle": "Volume, length, virality and timing"})
    sch = sorted(chans, key=lambda c: -V(c, "short"))
    vps = {c: V(c, "short") / N(c, "short") if N(c, "short") else 0 for c in chans}
    by_vps = sorted(chans, key=lambda c: -vps[c])
    slides.append({"type": "chart", "section": "Shorts",
                   "title": f"Shorts: {sch[0]} has the most views; {by_vps[0]} gets the most per Short ({mn(vps[by_vps[0]])}); {US} gets {mn(vps[US])}",
                   "subtitle": "Views per Short (K) · channels ranked",
                   "chart": {"type": "bar", "categories": by_vps, "unit": "K", "highlight": US, "series": [{"name": "Views per Short (K)", "values": [round(vps[c] / 1e3, 1) for c in by_vps]}]},
                   "kpis": [{"label": f"{US} Shorts", "value": f"{N(US, 'short'):,}", "sub": f"{pct(N(US, 'short'), N(US))}% of our uploads"},
                            {"label": f"{US} Shorts views", "value": mn(V(US, "short")), "sub": f"{sh(US):.0f}% of our views"},
                            {"label": "Rank on Shorts views", "value": f"#{ordinal_rank(sch, US)}", "sub": f"leader {sch[0]}: {mn(V(sch[0], 'short'))}"}],
                   "takeaways": [f"Most Shorts uploaded: {sorted(chans, key=lambda c: -N(c, 'short'))[0]} ({max(N(c, 'short') for c in chans):,}).",
                                 f"{sch[0]} has the most Shorts views ({mn(V(sch[0], 'short'))}), {sh(sch[0]):.0f}% of its total.",
                                 f"{US}: {N(US, 'short'):,} Shorts at {mn(vps[US])} views each (#{ordinal_rank(by_vps, US)} of {len(chans)})."],
                   "source": src})

    sl = defaultdict(lambda: [[0, 0] for _ in SHORT_LEN])
    for r in rows:
        if r.fmt == "short":
            i = next(k for k, (_, lim) in enumerate(SHORT_LEN) if (r.length_s or 0) <= lim)
            sl[r.channel][i][0] += 1; sl[r.channel][i][1] += r.views
    ultra = lambda c, k: pct(sl[c][0][k], sum(x[k] for x in sl[c]))
    slch = sch[:6] + ([US] if US not in sch[:6] else [])
    slides.append({"type": "chart", "section": "Shorts",
                   "title": f"Very short Shorts win: 1–10 s clips bring {ultra(sch[0], 1):.0f}% of {sch[0]}'s Shorts views; for {US} they bring {ultra(US, 1):.0f}%",
                   "subtitle": "Share of Shorts views by length (%)",
                   "chart": {"type": "stacked100_bar", "categories": slch, "unit": "%",
                             "series": [{"name": n, "values": [pct(sl[c][i][1], sum(x[1] for x in sl[c]), 1) for c in slch], "color": col}
                                        for i, ((n, _), col) in enumerate(zip(SHORT_LEN, ("5B2C83", "8A5FA8", "B89AD0", "DDD0EA")))]},
                   "takeaways": [f"{c}: {ultra(c, 0):.0f}% of Shorts are 1–10 s, bringing {ultra(c, 1):.0f}% of Shorts views." for c in slch[:3] if c != US]
                   + [f"{US}: {ultra(US, 0):.0f}% of Shorts are 1–10 s, bringing {ultra(US, 1):.0f}% of Shorts views."],
                   "source": src})

    vir = {}
    for c in chans:
        xs = [r.views for r in rows if r.channel == c and r.fmt == "short"]
        big = [v for v in xs if v > 100_000]
        vir[c] = (pct(len(big), len(xs), 1), pct(sum(big), sum(xs), 1))
    vch = sorted(chans, key=lambda c: -vir[c][0])
    slides.append({"type": "chart", "section": "Shorts",
                   "title": f"Virality: {vir[US][0]}% of {US}'s Shorts cross 1 lakh views, against {vir[vch[0]][0]}% for {vch[0]}",
                   "subtitle": "Shorts above 1 lakh views: share of uploads and share of Shorts views (%)",
                   "chart": {"type": "column", "categories": vch, "unit": "%", "highlight_cat": US,
                             "series": [{"name": "% of Shorts above 1 lakh", "values": [vir[c][0] for c in vch], "color": "8A5FA8"},
                                        {"name": "% of Shorts views from them", "values": [vir[c][1] for c in vch], "color": "C9B5DD"}]},
                   "takeaways": [f"{c}: {vir[c][0]}% of Shorts cross 1 lakh and bring {vir[c][1]}% of its Shorts views." for c in vch[:2]]
                   + [f"{US}: {vir[US][0]}% cross 1 lakh and bring {vir[US][1]}% of views: our Shorts rarely go viral."],
                   "source": src})

    hv = defaultdict(lambda: [0] * 24)
    hu = defaultdict(lambda: [0] * 24)
    for r in rows:
        if r.fmt == "short":
            hv[r.channel][r.hour] += r.views; hu[r.channel][r.hour] += 1
    hch = sch[:3] + ([US] if US not in sch[:3] else [])
    us_lead_h = [h for h in range(24) if max(chans, key=lambda c: hu[c][h]) == US]
    slides.append({"type": "chart", "section": "Shorts",
                   "title": f"Shorts by hour: {sch[0]} leads most hours; {US} leads uploads in {len(us_lead_h)} of 24 hours",
                   "subtitle": "Shorts views (M) by hour of upload (IST)",
                   "chart": {"type": "line", "categories": [f"{h:02d}" for h in range(24)], "unit": "M",
                             "series": [{"name": c, "values": [M(hv[c][h]) for h in range(24)]} for c in hch]},
                   "takeaways": [f"{c}: best hour {max(range(24), key=lambda h: hv[c][h]):02d}:00 ({mn(max(hv[c]))} views)." for c in hch]
                   + ([f"{US} uploads the most Shorts at {', '.join(f'{h:02d}:00' for h in us_lead_h[:4])}."] if us_lead_h else []),
                   "source": src})

    # ---------------- Long form & Live ----------------
    slides.append({"type": "section", "title": "Long form and Live", "subtitle": "Uploads, views and engagement"})
    eng = lambda c, f: pct(per[c][f]["l"] + per[c][f]["c"], per[c][f]["v"] or 1, 2) * 10   # per 1,000 views
    lf_tab = [[c, f"{N(c, 'video'):,}", mn(V(c, "video")), mn(V(c, "video") / N(c, "video")) if N(c, "video") else "–",
               f"{eng(c, 'video'):.1f}"] for c in order_lf]
    slides.append({"type": "chart", "section": "Long form",
                   "title": f"Long form: {order_lf[0]} leads views; {US} is #{ordinal_rank(order_lf, US)} with {mn(V(US, 'video'))}",
                   "subtitle": "Long form views (M) · normal uploads and premieres, no live streams",
                   "chart": {"type": "bar", "categories": order_lf, "unit": "M", "highlight": US, "series": [{"name": "Long form views (M)", "values": [M(V(c, "video")) for c in order_lf]}]},
                   "table": {"columns": ["Channel", "Videos", "Views", "Per video", "Likes+comments / 1K views"], "rows": lf_tab, "highlight": US},
                   "takeaways": [f"Most long-form videos: {max(chans, key=lambda c: N(c, 'video'))} ({max(N(c, 'video') for c in chans):,}).",
                                 f"Most engaging: {max(chans, key=lambda c: eng(c, 'video'))} ({max(eng(c, 'video') for c in chans):.1f} likes+comments per 1,000 views); {US}: {eng(US, 'video'):.1f}."],
                   "source": src})
    kinds = defaultdict(Counter)
    for r in rows:
        if r.fmt == "live":
            kinds[r.channel][r.kind or "unchecked"] += 1
    slides.append({"type": "chart", "section": "Live",
                   "title": f"Live: {order_lv[0]} leads live views; {US} is #{ordinal_rank(order_lv, US)} with {mn(V(US, 'live'))} from {N(US, 'live'):,} streams",
                   "subtitle": "Live views (M) · streams kept as videos and streams not saved",
                   "chart": {"type": "bar", "categories": order_lv, "unit": "M", "highlight": US, "series": [{"name": "Live views (M)", "values": [M(V(c, "live")) for c in order_lv]}]},
                   "takeaways": [f"Most streams: {max(chans, key=lambda c: N(c, 'live'))} ({max(N(c, 'live') for c in chans):,}).",
                                 f"Views per stream: {US} {mn(V(US, 'live') / max(1, N(US, 'live')))}; {order_lv[0]} {mn(V(order_lv[0], 'live') / max(1, N(order_lv[0], 'live')))}.",
                                 f"{US}: {kinds[US].get('stream', 0):,} streams kept as videos, {kinds[US].get('nosave', 0):,} not saved."],
                   "source": src})

    # ---------------- shows and top videos ----------------
    slides.append({"type": "section", "title": "Shows, top videos and stories", "subtitle": "What carried each channel"})
    host_share, host_top = {}, {}
    for c in chans:
        hits = Counter(); hv_ = 0
        for r in rows:
            if r.channel == c and r.fmt == "short":
                m_ = MARKET.HOSTS.search(r.title or "")
                if m_:
                    hv_ += r.views; hits[m_.group(0).lower()] += r.views
        host_share[c] = pct(hv_, V(c, "short"), 1)
        host_top[c] = hits.most_common(1)[0][0].title() if hits else None
    hch2 = sorted(chans, key=lambda c: -host_share[c])
    slides.append({"type": "chart", "section": "Shows",
                   "title": f"Anchor-led Shorts: {host_share[hch2[0]]:.0f}% of {hch2[0]}'s Shorts views come from named shows and anchors; {US}: {host_share[US]:.0f}%",
                   "subtitle": "Share of Shorts views from Shorts whose title names an anchor or a show (%)",
                   "chart": {"type": "bar", "categories": hch2, "unit": "%", "highlight": US, "series": [{"name": "% of Shorts views", "values": [host_share[c] for c in hch2]}]},
                   "takeaways": [f"{c}: led by “{host_top[c]}”." for c in hch2[:3] if host_top[c]] + [f"{US}: {host_share[US]:.0f}% of Shorts views from named shows."],
                   "source": src})

    top30 = {}
    for c in chans:
        xs = sorted((r for r in rows if r.channel == c), key=lambda r: -r.views)[:30]
        top30[c] = {"v": sum(r.views for r in xs), "shorts": sum(r.fmt == "short" for r in xs), "live": sum(r.fmt == "live" for r in xs)}
    t_ch = sorted(chans, key=lambda c: -top30[c]["v"])
    slides.append({"type": "chart", "section": "Top videos",
                   "title": f"Top 30 videos: {t_ch[0]}'s 30 biggest videos ({mn(top30[t_ch[0]]['v'])}) equal {pct(top30[t_ch[0]]['v'], V(US)):.0f}% of {US}'s whole month",
                   "subtitle": "Views (M) of each channel's 30 biggest videos · how many are Shorts",
                   "chart": {"type": "bar", "categories": t_ch, "unit": "M", "highlight": US, "series": [{"name": "Views of top 30 videos (M)", "values": [M(top30[c]["v"]) for c in t_ch]}]},
                   "table": {"columns": ["Channel", "Top-30 views", "% of channel", "Shorts in top 30", "= % of Aaj Tak's total"],
                             "rows": [[c, mn(top30[c]["v"]), f"{pct(top30[c]['v'], V(c))}%", f"{top30[c]['shorts']} / 30", f"{pct(top30[c]['v'], V(US))}%"] for c in t_ch], "highlight": US},
                   "takeaways": [f"{c}: {top30[c]['shorts']} of its top 30 are Shorts; they bring {pct(top30[c]['v'], V(c))}% of its views." for c in t_ch[:2]]
                   + [f"{US}: {top30[US]['shorts']} Shorts and {top30[US]['live']} live streams in its top 30, {pct(top30[US]['v'], V(US))}% of its views."],
                   "source": src})

    def vid_rows(xs):
        return [[i + 1, r.channel, (r.title or "")[:95], FMT.get(r.fmt, r.fmt), mn(r.views)] for i, r in enumerate(xs)]
    top_mk = sorted(rows, key=lambda r: -r.views)[:10]
    slides.append({"type": "table", "section": "Top videos", "title": f"The 10 biggest videos of the period: {sum(r.fmt == 'short' for r in top_mk)} are Shorts",
                   "subtitle": "All channels · views as counted when the file was made",
                   "table": {"columns": ["#", "Channel", "Video", "Format", "Views"], "rows": vid_rows(top_mk), "highlight": US, "widths": [0.5, 1.9, 7.6, 1.2, 1.0]},
                   "source": src})
    top_us = sorted((r for r in rows if r.channel == US), key=lambda r: -r.views)[:10]
    mix_us = Counter(FMT.get(r.fmt, r.fmt) for r in sorted((r for r in rows if r.channel == US), key=lambda r: -r.views)[:30])
    slides.append({"type": "table", "section": "Top videos",
                   "title": f"{US}'s 10 biggest videos; its top 30 mix: " + ", ".join(f"{n} {k}" for k, n in mix_us.most_common()),
                   "subtitle": f"{US} · views as counted when the file was made",
                   "table": {"columns": ["#", "Channel", "Video", "Format", "Views"], "rows": vid_rows(top_us), "highlight": None, "widths": [0.5, 1.9, 7.6, 1.2, 1.0]},
                   "source": src})

    # stories and keywords
    if pools:
        prow = [[p["name"], (p["title"] or "")[:70], mn(p["views"]), f"{p['lead']} ({p['lead_share']}%)",
                 ("led" if p["lead"] == US else f"#{p['ours_rank']} ({p['ours_share']}%)" if p["ours_n"] else "missed")] for p in pools[:10]]
        slides.append({"type": "table", "section": "Stories",
                       "title": f"Big stories: {US} led {len(led)} of the {len(pools)} biggest; " + (f"{Counter(p['lead'] for p in pools).most_common(1)[0][0]} led {Counter(p['lead'] for p in pools).most_common(1)[0][1]}" if pools else ""),
                       "subtitle": "Stories found from title words used by many channels within a week · share of the story's views",
                       "table": {"columns": ["Story words", "Biggest video", "Views", "Leader", f"{US}"], "rows": prow, "highlight": None, "widths": [2.2, 5.6, 1.1, 2.3, 1.4], "mark_col": 4},
                       "source": src})
    for words in keywords:
        rx = re.compile("|".join(re.escape(w.lower()) for w in words if w.strip()), re.I)
        kv = Counter(); kn = Counter()
        for r in rows:
            if rx.search(r.title or ""):
                kv[r.channel] += r.views; kn[r.channel] += 1
        if not kv:
            continue
        tot = sum(kv.values())
        kch = sorted(kv, key=lambda c: -kv[c])
        us_r = ordinal_rank(kch, US)
        slides.append({"type": "chart", "section": "Keywords",
                       "title": f"Keyword “{' | '.join(w.upper() for w in words)}”: {kch[0]} took {pct(kv[kch[0]], tot, 1)}% of {mn(tot)} views; "
                                + (f"{US} #{us_r} with {pct(kv[US], tot, 1)}%" if us_r else f"{US} had no video"),
                       "subtitle": "Views (M) of videos whose title has the keyword · share of the keyword's views",
                       "chart": {"type": "bar", "categories": kch, "unit": "M", "highlight": US, "series": [{"name": "Views (M)", "values": [M(kv[c]) for c in kch]}],
                                 "labels": [f"{pct(kv[c], tot, 1)}%" for c in kch]},
                       "takeaways": [f"{sum(kn.values()):,} videos, {mn(tot)} views across {len(kch)} channels.",
                                     f"{kch[0]}: {kn[kch[0]]:,} videos, {pct(kv[kch[0]], tot, 1)}% of views."]
                       + ([f"{US}: {kn[US]:,} videos, {pct(kv[US], tot, 1)}% of views (#{us_r})."] if us_r else [f"{US} did not use this keyword in any title."]),
                       "source": src})

    # categories
    cv = defaultdict(Counter)
    for r in rows:
        cv[r.channel][r.topic or "other"] += r.views
    allv = Counter()
    for c in chans:
        allv.update(cv[c])
    cats = [k for k, _ in allv.most_common() if k not in ("other",)][:8]
    us_sh = {k: pct(cv[US][k], V(US), 1) for k in cats}
    mk_sh = {k: pct(allv[k], sum(allv.values()), 1) for k in cats}
    gap = sorted(cats, key=lambda k: us_sh[k] - mk_sh[k])
    if len(cats) >= 3:
      slides.append({"type": "chart", "section": "Categories",
                   "title": f"Category mix: {US} is heavier than the market on {TN.get(gap[-1], gap[-1])}, lighter on {TN.get(gap[0], gap[0])}",
                   "subtitle": "Share of views by category (%) · " + US + " against all channels",
                   "chart": {"type": "column", "categories": [TN.get(k, k) for k in cats], "unit": "%",
                             "series": [{"name": US, "values": [us_sh[k] for k in cats], "color": "CB0F22"}, {"name": "All channels", "values": [mk_sh[k] for k in cats], "color": "9AA4B2"}]},
                   "takeaways": [f"{TN.get(k, k)}: {us_sh[k]}% of our views vs {mk_sh[k]}% of the market." for k in (gap[-1], gap[0], gap[1])],
                   "source": src})

    # ---------------- strategy ----------------
    slides.append({"type": "section", "title": "What to do", "subtitle": "SWOT and first steps, from this period's numbers"})
    stg = mk["strategy"]
    slides.append({"type": "swot", "section": "Strategy", "title": f"{US}: strengths, weaknesses, opportunities and threats",
                   "swot": {q: [f"{x['t'][0]}: {x['e'][0]}" for x in stg["swot"][q][:4]] for q in "SWOT"}, "source": src})
    slides.append({"type": "steps", "section": "Strategy", "title": "First steps, in order",
                   "steps": [x[0] for x in stg["steps"][:5]], "stop": [f"{x['t'][0]}: {x['e'][0]}" for x in stg["stop"][:3]], "source": src})
    slides.append({"type": "notes", "section": "Method", "title": "About this data",
                   "points": [f"Built from the uploaded YouTube Excel file: {len(rows):,} videos from {len(chans)} channels, {period}.",
                              "Views, likes and comments are lifetime counts on the day the file was made, so the last days of the period have had less time.",
                              "Formats come from the YouTube Data API check (vertical = Shorts; live streams kept or not saved).",
                              "Categories, shows and stories are read from video titles by rules, so they are close estimates.",
                              "Not in this data: live concurrency (average and peak viewers), CTV views (Comscore) and other channels such as AT2. Add those sources to bring those slides back."]})
    return {"start": s.isoformat(), "end": e.isoformat(), "period": period, "us": US, "channels": chans, "n_videos": len(rows),
            "slides": slides, "summary_by_ai": summary_by_ai, "suggested_keywords": [p["name"].split(" · ")[0] for p in pools[:6]]}


PRIMARY_HOURS = 11.5   # an always-on feed is kept by YouTube in pieces of at most 12 hours


def views_matrix(rows, chans, us=US):
    """Views (Mn) by format per channel, with primary / secondary live, premieres, totals, ranks and % contribution."""
    t = {c: defaultdict(float) for c in chans}
    for r in rows:
        if r.channel not in t:
            continue
        o = t[r.channel]
        o[r.fmt] += r.views
        if r.fmt == "video" and r.kind == "premiere":
            o["prem"] += r.views
        if r.fmt == "live":
            o["prim" if ((r.length_s or 0) >= PRIMARY_HOURS * 3600 or r.kind == "live_now") else "sec"] += r.views
    for o in t.values():
        o["tot"] = o["short"] + o["video"] + o["live"]
    order = sorted(chans, key=lambda c: -t[c]["tot"])
    keys = ["short", "video", "live", "prim", "sec", "prem", "tot"]
    pk = ["short", "video", "live", "prem"]
    data = {c: [t[c][k] / 1e6 for k in keys] + [order.index(c) + 1] + [t[c][k] / (t[c]["tot"] or 1) * 100 for k in pk] for c in order}
    cols = len(keys) + 1 + len(pk)
    rank = []
    for j in range(cols):
        if j == len(keys):                       # the Rank column: our overall rank
            rank.append(data[us][j] if us in data else None)
            continue
        ranked = sorted(order, key=lambda c: -data[c][j])
        rank.append(ranked.index(us) + 1 if us in data else None)
    best = [None if j == len(keys) else max(order, key=lambda c: data[c][j]) for j in range(cols)]
    def fmt(v, j):
        if j == len(keys):
            return str(v)
        if j > len(keys):
            return f"{v:.0f}%"
        return f"{v:,.0f}" if v >= 100 else f"{v:.1f}"
    out_rows = [[c] + [fmt(v, j) for j, v in enumerate(data[c])] + ["n/a", "n/a"] for c in order]
    top1, top2 = order[0], order[1]
    sh = lambda c: data[c][len(keys) + 1]
    ns = sorted(order, key=lambda c: -(t[c]["video"] + t[c]["live"]))
    vod = max(order, key=lambda c: t[c]["video"])
    lv = max(order, key=lambda c: t[c]["live"])
    notes = [f"{top1} and {top2} top views, with {sh(top1):.0f}% and {sh(top2):.0f}% from Shorts.",
             f"{us} ranks #{order.index(us) + 1} with Shorts and #{ns.index(us) + 1} without Shorts." if us in data else "",
             f"{vod} leads VOD ({t[vod]['video'] / 1e6:,.0f}M); {lv} leads Live ({t[lv]['live'] / 1e6:,.0f}M)"
             + (f"; live is {data[us][len(keys) + 3]:.0f}% of {us}'s views." if us in data else ".")]
    return {"type": "matrix", "us": us,
            "groups": [["Video Views (Mn)", 8, "2F5597", "4472C4"], ["% Contribution", 4, "C55A11", "E07B39"], ["Legacy", 2, "1F1F1F", "595959"]],
            "cols": ["Shorts", "VOD", "Live Stream", "Primary Live Stream", "Secondary Live Stream", "VOD Premier", "Grand Total", "Rank",
                     "Shorts", "VOD", "Live Stream", "VOD Premier", "Views", "%"],
            "rank_row": [("–" if r is None else str(r)) for r in rank] + ["–", "–"],
            "rows": out_rows, "best": [best[j] for j in range(cols)] + [None, None], "takeaways": [n for n in notes if n],
            "footnote": f"VOD = uploads + premieres. Primary live = always-on feed (streams of {PRIMARY_HOURS:g} h or more; YouTube keeps a 24×7 feed in ~12 h pieces); "
                        "secondary = other live. Legacy (views of videos published before the period) is not in the uploaded data."}


def _parse_keywords(kw: str) -> list[list[str]]:
    return [[w.strip() for w in grp.split("|") if w.strip()] for grp in (kw or "").split(";") if grp.strip()][:8]


def _norm_kw(kw: str) -> str:
    return "; ".join("|".join(g) for g in _parse_keywords(kw))


def _data_key(db) -> str:
    return f"{db.scalar(select(func.max(YtUpload.id))) or 0}:{db.scalar(select(func.count()).select_from(YtVideo))}"


def _period(db, start, end):
    lo, hi = db.execute(select(func.min(YtVideo.day), func.max(YtVideo.day))).one()
    if not lo:
        raise HTTPException(400, "No YouTube data uploaded yet: upload the Excel file first.")
    return (start or lo.isoformat()), (end or hi.isoformat())


def _info(d: YtDeck, current: str) -> dict:
    return {"id": d.id, "created_at": d.created_at.isoformat() if d.created_at else None, "start": d.start, "end": d.end,
            "keywords": d.keywords, "ai": bool(d.ai), "slides": d.slides, "has_pdf": d.pdf is not None,
            "stale": d.data_key != current, "size_kb": round(len(d.pptx) / 1024)}


def get_deck(db, start, end, keywords, ai, rebuild=False) -> YtDeck:
    """The saved presentation for these settings, or a new one (worked out once, then kept in the database)."""
    import json
    from .deck_pptx import render
    s, e = _period(db, start, end)
    kw = _norm_kw(keywords)
    if not rebuild:
        d = db.scalars(select(YtDeck).where(YtDeck.start == s, YtDeck.end == e, YtDeck.keywords == kw, YtDeck.ai == int(bool(ai)))
                       .order_by(YtDeck.id.desc()).limit(1)).first()
        if d:
            return d
    spec = build_spec(db, s, e, _parse_keywords(kw), ai)
    d = YtDeck(start=s, end=e, keywords=kw, ai=int(bool(ai)), data_key=_data_key(db), slides=len(spec["slides"]),
               spec=json.dumps(spec, ensure_ascii=False), pptx=render(spec))
    db.add(d)
    db.commit()
    db.refresh(d)
    return d


def _spec_out(d: YtDeck, db) -> dict:
    import json
    return {**json.loads(d.spec), "deck": _info(d, _data_key(db))}


def _file(d: YtDeck, kind: str) -> Response:
    name = f"YouTube_Review_{d.start}_{d.end}.{kind}"
    if kind == "pptx":
        return Response(d.pptx, media_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
                        headers={"Content-Disposition": f'attachment; filename="{name}"'})
    return Response(d.pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}"'})


def _ensure_pdf(d: YtDeck, db):
    """Convert the saved PowerPoint to PDF once (LibreOffice on the server) and keep it."""
    import os, shutil, subprocess, tempfile
    if d.pdf is not None:
        return
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise HTTPException(503, "PDF needs LibreOffice on the server; download the PowerPoint instead.")
    with tempfile.TemporaryDirectory() as t:
        src = os.path.join(t, "deck.pptx")
        with open(src, "wb") as f:
            f.write(d.pptx)
        subprocess.run([soffice, f"-env:UserInstallation=file://{t}/profile", "--headless", "--norestore", "--convert-to", "pdf", "--outdir", t, src],
                       timeout=300, check=True, capture_output=True)
        with open(os.path.join(t, "deck.pdf"), "rb") as f:
            d.pdf = f.read()
    db.commit()


@router.get("/deck")
def deck(start: str | None = None, end: str | None = None, keywords: str = "", ai: bool = False, rebuild: bool = False, db: Session = Depends(get_db)):
    """The presentation as data (for the preview): the saved one for these settings, built only the first time."""
    return _spec_out(get_deck(db, start, end, keywords, ai, rebuild), db)


@router.get("/deck.pptx")
def deck_pptx(start: str | None = None, end: str | None = None, keywords: str = "", ai: bool = False, db: Session = Depends(get_db)):
    return _file(get_deck(db, start, end, keywords, ai), "pptx")


@router.get("/deck.pdf")
def deck_pdf(start: str | None = None, end: str | None = None, keywords: str = "", ai: bool = False, db: Session = Depends(get_db)):
    d = get_deck(db, start, end, keywords, ai)
    _ensure_pdf(d, db)
    return _file(d, "pdf")


@router.get("/decks")
def decks(db: Session = Depends(get_db)):
    """Saved presentations, newest first."""
    cur = _data_key(db)
    return [_info(d, cur) for d in db.scalars(select(YtDeck).order_by(YtDeck.id.desc()).limit(50))]


def _one(db, deck_id) -> YtDeck:
    d = db.get(YtDeck, deck_id)
    if not d:
        raise HTTPException(404, "That presentation was deleted.")
    return d


@router.get("/decks/{deck_id}")
def deck_saved(deck_id: int, db: Session = Depends(get_db)):
    return _spec_out(_one(db, deck_id), db)


@router.get("/decks/{deck_id}/file.pptx")
def deck_saved_pptx(deck_id: int, db: Session = Depends(get_db)):
    return _file(_one(db, deck_id), "pptx")


@router.get("/decks/{deck_id}/file.pdf")
def deck_saved_pdf(deck_id: int, db: Session = Depends(get_db)):
    d = _one(db, deck_id)
    _ensure_pdf(d, db)
    return _file(d, "pdf")


@router.delete("/decks/{deck_id}")
def deck_delete(deck_id: int, db: Session = Depends(get_db)):
    db.delete(_one(db, deck_id))
    db.commit()
    return {"deleted": deck_id}
