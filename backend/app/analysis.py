"""Social media analysis: our channel against its competitors, platform by platform.

No sums: nothing is added up across platforms or across channels. Every number is one
channel's own value on one platform (or a ratio of two of its own values on that platform).

Per platform, for every channel:
  followers       Followers FB / Followers IG / Followers X / Subscribers YouTube
  engagement      Actions FB / Actions IG / Actions X / YouTube likes
  views           FB native video views / IG reel views / X video views / YouTube video views
  posts           FB posts / IG media / X posts / YouTube videos
  eng_per_post    engagement / posts
  eng_rate        engagement per 1,000 followers
  views_per_post  views / posts
Only approved uploads are used. "Private" / "n/a" are missing values, never 0.
Group membership comes from the Competitor Sets list.

The page gets the raw values (this month, last month, every month) and works out ranks,
gaps and the written summary itself, so the user can switch competitors on and off.
"""
import threading
from collections import defaultdict
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import CompetitorSet, MetricRow, Run, Segment
from .transform import platform_of

PLATFORMS = ["Facebook", "Instagram", "Twitter", "YouTube"]
BASE = {
    "Facebook": {"followers": "Followers FB", "engagement": "Actions (Total) FB",
                 "views": "Native Video Views (Lifetime Total) FB", "posts": "Posts (Total) FB"},
    "Instagram": {"followers": "Followers IG", "engagement": "Actions (Total) IG",
                  "views": "Reel Views (Total)", "posts": "Media (Total) IG"},
    "Twitter": {"followers": "Followers X", "engagement": "Actions (Total) X",
                "views": "Video Views (Total) X", "posts": "Posts (Total) X"},
    "YouTube": {"followers": "Subscribers YouTube", "engagement": "Likes (Total) YouTube",
                "views": "Views (Total) YouTube", "posts": "Videos (Total) YouTube"},
}
RATIOS = {"eng_per_post": ("engagement", "posts", 1.0), "eng_rate": ("engagement", "followers", 1000.0),
          "views_per_post": ("views", "posts", 1.0)}
KPIS = ["followers", "engagement", "views", "posts", "eng_per_post", "eng_rate", "views_per_post"]

DEFAULT_SEGMENTS = [
    ("english", "English", "अंग्रेज़ी", ["English", "English/Global News"], "INDIA TODAY (IN)"),
    ("hindi", "Hindi", "हिंदी", ["Hindi"], "Aaj Tak (IN)"),
    ("business", "Business", "बिज़नेस", ["Business"], "Business Today (IN)"),
]


def seed_segments(db: Session):
    if db.scalar(select(Segment).limit(1)):
        return
    for i, (k, en, hi, sets, prim) in enumerate(DEFAULT_SEGMENTS):
        db.add(Segment(key=k, name_en=en, name_hi=hi, sets="|".join(sets), primary_channel=prim, position=i))
    db.commit()


# ---------------------------------------------------------------- data cache
_lock = threading.Lock()
_cache: dict = {"version": -1, "data": None}
_version = 0


def invalidate():
    global _version
    _version += 1


class Data:
    def __init__(self, db: Session):
        approved = select(Run.id).where(Run.status == "approved")
        self.months: list[date] = sorted(set(db.scalars(select(Run.month).where(Run.status == "approved"))))
        self.master = {n.lower(): c for n, c in db.execute(select(CompetitorSet.name, CompetitorSet.competitor_set))}
        self.vals: dict[tuple[date, str], dict[str, float | None]] = {}
        self.row_set: dict[str, str] = {}
        q = (select(MetricRow.date, MetricRow.name, MetricRow.metric, MetricRow.data_value, MetricRow.competitor_set)
             .where(MetricRow.run_id.in_(approved)).order_by(MetricRow.date, MetricRow.position))
        for d, n, m, v, cs in db.execute(q):
            cell = self.vals.setdefault((d, n), {})
            if m not in cell:                      # first one wins: never a duplicate
                cell[m] = v                        # text ("Private", "n/a") is stored as None
            if cs:
                self.row_set[n] = cs
        self.present: dict[date, set[str]] = defaultdict(set)
        for d, n in self.vals:
            self.present[d].add(n)
        self.updated = db.scalar(select(Run.approved_at).where(Run.status == "approved")
                                 .order_by(Run.approved_at.desc()).limit(1))

    def group_of(self, name: str) -> str | None:
        return self.master.get(name.lower()) or self.row_set.get(name)

    def members(self, month: date, sets: list[str]) -> list[str]:
        s = set(sets)
        return sorted(n for n in self.present.get(month, ()) if self.group_of(n) in s)

    def kpi(self, month, name, platform, k):
        cell = self.vals.get((month, name))
        if cell is None:
            return None
        if k in RATIOS:
            a, b, f = RATIOS[k]
            x, y = self.kpi(month, name, platform, a), self.kpi(month, name, platform, b)
            return round(x / y * f, 2) if x is not None and y else None
        return cell.get(BASE[platform][k])

    def block(self, month, name):
        return {p: {k: self.kpi(month, name, p, k) for k in KPIS} for p in PLATFORMS}


def get_data(db: Session) -> Data:
    with _lock:
        if _cache["version"] != _version or _cache["data"] is None:
            _cache["data"], _cache["version"] = Data(db), _version
        return _cache["data"]


def parse_month(D: Data, month: str | None) -> date | None:
    if not D.months:
        return None
    if month:
        try:
            y, m = map(int, month.split("-")[:2])
            if date(y, m, 1) in D.months:
                return date(y, m, 1)
        except ValueError:
            pass
    return D.months[-1]


def segments(db: Session) -> list[Segment]:
    return list(db.scalars(select(Segment).order_by(Segment.position)))


def pick_names(D: "Data", m, groups: list[str], q: str) -> list[str]:
    """Channels in any of the chosen categories, or whose name contains the keyword (case ignored)."""
    gs, ql = set(groups), q.strip().lower()
    return sorted(n for n in D.present.get(m, ()) if (gs and D.group_of(n) in gs) or (ql and ql in n.lower()))


def matrix(db: Session, key: str | None, month: str | None, primary: str | None = None,
           groups: str | None = None, q: str | None = None) -> dict:
    """Everything one analysis page needs, as raw per-platform values."""
    D = get_data(db)
    m = parse_month(D, month)
    if not m:
        return {"empty": True}
    segs = segments(db)
    if groups or q:                               # category / keyword analysis
        gl = [g for g in (groups or "").split("|") if g]
        names = pick_names(D, m, gl, q or "")
        if not names:
            return {"empty": True, "no_match": True}
        ours = [s.primary_channel for s in segs if s.primary_channel in names]
        best = lambda n: -(D.kpi(m, n, "Instagram", "followers") or D.kpi(m, n, "Facebook", "followers") or 0)
        prim = primary if primary in names else (ours[0] if ours else sorted(names, key=best)[0])
        label = " + ".join(gl) + (" · " if gl and q else "") + (f"“{q.strip()}”" if q else "")
        i = D.months.index(m)
        prev = D.months[i - 1] if i > 0 else None
        hist = D.months[: i + 1]
        return {
            "key": None, "name_en": label, "name_hi": label, "sets": gl, "query": q or "", "primary": prim,
            "month": m.isoformat(), "prev_month": prev.isoformat() if prev else None,
            "months": [x.isoformat() for x in hist], "platforms": PLATFORMS, "kpis": KPIS, "metrics": BASE,
            "channels": names, "groups": {n: D.group_of(n) for n in names},
            "cur": {n: D.block(m, n) for n in names},
            "prev": {n: D.block(prev, n) for n in names} if prev else {},
            "history": {n: {p: {k: [D.kpi(x, n, p, k) for x in hist] for k in ("followers", "engagement", "views", "posts")}
                            for p in PLATFORMS} for n in names},
            "raw": {n: dict(sorted(D.vals.get((m, n), {}).items())) for n in names},
        "raw_prev": {n: dict(sorted(D.vals.get((prev, n), {}).items())) for n in names} if prev else {},
            "metric_platform": {x: platform_of(x) for x in sorted({k for n in names for k in D.vals.get((m, n), {})})},
        }
    seg = next((s for s in segs if s.key == key), None)
    if primary and not seg:                      # a single channel: compare it inside its own comparison
        g = D.group_of(primary)
        seg = next((s for s in segs if g in s.sets.split("|")), None)
        sets = seg.sets.split("|") if seg else [g]
    elif seg:
        sets = seg.sets.split("|")
    else:
        seg = segs[0] if segs else None
        sets = seg.sets.split("|") if seg else []
    prim = primary or (seg.primary_channel if seg else None)
    names = D.members(m, sets)
    if prim and prim not in names and prim in D.present.get(m, ()):
        names = sorted(names + [prim])
    i = D.months.index(m)
    prev = D.months[i - 1] if i > 0 else None
    hist = D.months[: i + 1]
    return {
        "key": seg.key if seg else None,
        "name_en": seg.name_en if seg else (D.group_of(prim) or ""),
        "name_hi": seg.name_hi if seg else (D.group_of(prim) or ""),
        "sets": sets, "primary": prim, "month": m.isoformat(), "prev_month": prev.isoformat() if prev else None,
        "months": [x.isoformat() for x in hist],
        "platforms": PLATFORMS, "kpis": KPIS, "metrics": BASE,
        "channels": names, "groups": {n: D.group_of(n) for n in names},
        "cur": {n: D.block(m, n) for n in names},
        "prev": {n: D.block(prev, n) for n in names} if prev else {},
        "history": {n: {p: {k: [D.kpi(x, n, p, k) for x in hist] for k in ("followers", "engagement", "views", "posts")}
                        for p in PLATFORMS} for n in names},
        "raw": {n: dict(sorted(D.vals.get((m, n), {}).items())) for n in names},
        "raw_prev": {n: dict(sorted(D.vals.get((prev, n), {}).items())) for n in names} if prev else {},
        "metric_platform": {x: platform_of(x) for x in sorted({k for n in names for k in D.vals.get((m, n), {})})},
    }


def trends(db: Session, key: str | None, primary: str | None = None) -> dict:
    """Every approved month, for every channel that was in the comparison in any month.
    values[channel][platform][kpi] = one value per month (None where missing). No sums."""
    D = get_data(db)
    if not D.months:
        return {"empty": True}
    segs = segments(db)
    seg = next((s for s in segs if s.key == key), None)
    if primary and not seg:
        g = D.group_of(primary)
        seg = next((s for s in segs if g in s.sets.split("|")), None)
    seg = seg or (segs[0] if segs else None)
    sets = seg.sets.split("|") if seg else []
    prim = primary or (seg.primary_channel if seg else None)
    names = sorted({n for m in D.months for n in D.members(m, sets)} | ({prim} if prim and any(prim in D.present[m] for m in D.months) else set()))
    return {
        "key": seg.key if seg else None, "name_en": seg.name_en if seg else "", "name_hi": seg.name_hi if seg else "",
        "primary": prim, "months": [m.isoformat() for m in D.months], "platforms": PLATFORMS, "kpis": KPIS,
        "channels": names, "groups": {n: D.group_of(n) for n in names},
        "values": {n: {p: {k: [D.kpi(m, n, p, k) if (m, n) in D.vals else None for m in D.months] for k in KPIS}
                       for p in PLATFORMS} for n in names},
    }


def categories(db: Session, month: str | None) -> dict:
    """Every Competitor Set in the month: how many channels, and the #1 channel per platform and measure.
    Leaders only, never totals."""
    D = get_data(db)
    m = parse_month(D, month)
    if not m:
        return {"empty": True}
    by: dict[str, list[str]] = defaultdict(list)
    for n in D.present.get(m, ()):
        by[D.group_of(n) or "#N/A"].append(n)
    out = []
    for g, names in sorted(by.items(), key=lambda x: (-len(x[1]), x[0])):
        leaders = {}
        for p in PLATFORMS:
            leaders[p] = {}
            for k in ("followers", "engagement", "views"):
                vals = [(D.kpi(m, n, p, k), n) for n in names]
                vals = [x for x in vals if x[0] is not None]
                if vals:
                    v, n = max(vals)
                    leaders[p][k] = {"name": n, "value": v}
        out.append({"group": g, "count": len(names), "channels": sorted(names), "leaders": leaders})
    return {"month": m.isoformat(), "categories": out}


def meta(db: Session) -> dict:
    D = get_data(db)
    latest = D.months[-1] if D.months else None
    return {
        "months": [m.isoformat() for m in D.months],
        "from": D.months[0].isoformat() if D.months else None,
        "to": latest.isoformat() if latest else None,
        "updated": D.updated.isoformat() if D.updated else None,
        "channels": sorted(D.present.get(latest, ())) if latest else [],
        "groups": sorted({g for n in D.present.get(latest, ()) if (g := D.group_of(n))}) if latest else [],
        "segments": [{"key": s.key, "name_en": s.name_en, "name_hi": s.name_hi, "sets": s.sets.split("|"),
                      "primary": s.primary_channel} for s in segments(db)],
        "platforms": PLATFORMS, "kpis": KPIS,
    }
