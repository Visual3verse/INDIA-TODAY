"""YouTube content upload: reading, India-time days, formats, updates and the analysis summaries.
Uses a small made-up file in the same layout as the Shareablee YouTube export (one sheet per channel)."""
import io
import os
import sys
import tempfile
from pathlib import Path

import pytest
from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
os.environ.setdefault("DATABASE_URL", f"sqlite:///{Path(tempfile.mkdtemp()) / 'test.db'}")

from fastapi.testclient import TestClient   # noqa: E402
from app.main import app                    # noqa: E402
from app.youtube import channel_name, video_format   # noqa: E402

HDR = ["Property", "Category Name", "Country", "Link to post", "Title", "Content of Post", "Audience", "Comments", "Likes",
       "Total Video Views", "Content Tags", "Dislikes", "Video Length", "Promoted", "Sponsored", "Date Published (UTC)"]


def make_file(rows_by_sheet: dict) -> bytes:
    wb = Workbook()
    wb.remove(wb.active)
    for sheet, rows in rows_by_sheet.items():
        ws = wb.create_sheet(sheet)
        ws.append(HDR)
        for prop, url, title, views, likes, comments, length, when, subs in rows:
            ws.append([prop, "IN* Media", "IN", url, title, title, subs, comments, likes, views, None, 0, length, "n/a", "n/a", when])
    wb.create_sheet("Notes").append(["just a note"])          # no needed columns: skipped
    b = io.BytesIO()
    wb.save(b)
    return b.getvalue()


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_sub_parts():
    from app.topics import classify, sub_of
    for title, topic, sub in [("हत्या करके शव फेंका, पुलिस ने किया गिरफ्तार", "crime", "murder"), ("Virat Kohli century in ODI", "sports", "cricket"),
                              ("Gold price today सोने का भाव", "business", "prices"), ("दिल्ली में AQI 400 पार, प्रदूषण", "weather", "pollution"),
                              ("Trump tariff on India", "world", "us")]:
        tp = classify(title)[0]
        assert (tp, sub_of(tp, title)) == (topic, sub), title
    assert sub_of("other", "anything") is None and sub_of("crime", "some crime story") == "other"


def test_story_pools():
    from collections import namedtuple
    from datetime import date
    from app.market import story_pools
    R = namedtuple("R", "id channel title url day views")
    rows = [R(i, f"C{i % 5}", f"Kulgam attack update {i}", f"u{i}", date(2026, 11, 10 + i % 3), 1000 + i) for i in range(60)]
    rows += [R(100 + i, f"C{i % 5}", f"Random clip number {i}", f"v{i}", date(2026, 11, 1 + i % 28), 10) for i in range(60)]
    ps = story_pools(rows, "C0")
    assert ps and "kulgam" in ps[0]["name"] and ps[0]["videos"] == 60 and ps[0]["channels"] == 5
    assert abs(sum(c["pct"] for c in ps[0]["share"]) - 100) < 0.5 and ps[0]["ours_n"] == 12


def test_topics():
    from app.topics import topic_of
    from app.topics import classify
    assert topic_of("Aaj Tak LIVE TV: Kulgam Terrorist Attack | UP Election") == "security"     # one clear story wins
    assert topic_of("Superfast News LIVE: बड़ी खबरें फटाफट अंदाज में | Delhi | Bihar") == "bulletin"
    assert classify("Satna Road Accident : सतना में सवारियों से भरी बस पर गिरा डंपर, 26 की मौत! | Top News") == ("accident", "local", "Madhya Pradesh")
    assert topic_of("Diwali मनाने गांव जा रहा था परिवार, नदी में गिरी Car, 4 की मौत | Chhattisgarh") == "accident"
    assert topic_of("INDIA Bloc Rally LIVE: Rahul Gandhi की Speech | Ramlila Maidan | Congress") == "politics"
    assert topic_of("Gorakhpur में मां के प्रेमी ने 5 साल के मासूम को मार डाला! | #viralvideo #shorts") == "crime"
    assert topic_of("Mahaul Kya Hai | क्या CM योगी सब कुछ अच्छा कर रहे हैं? | #shorts #viral") == "politics"
    assert topic_of("Viral Video : पेट में फंसा 19 सेंटीमीटर का टूथब्रश! | #shorts") == "viral"
    assert classify("Bangladesh Violence : बांग्लादेश में फिर भड़की हिंसा!")[1] == "world"
    assert classify("Hema Malini on Delimitation Bill: परिसीमन बिल पर पलटवार")[1] == "national"
    assert topic_of("IPL में 2 नई टीमों की एंट्री") == "sports"
    assert topic_of("Delimitation Bill: सरकार ने संसद में पेश किया परिसीमन बिल") == "politics"
    assert topic_of("Mumbai: मुंबई में बड़ा हादसा, आपस में टकराईं कई गाड़ियां") == "accident"
    assert topic_of("Iran America War Update") == "world"
    assert topic_of("asdf qwer") == "other"


def test_fine_lengths():
    from app.youtube import fine_bucket
    assert [fine_bucket(x) for x in (0, 1, 5, 6, 10, 15, 16, 30, 45, 60, 61, 120, 180, 300, 600, 1200, 1800, 3600, 3601)] == [
        "0", "0-5s", "0-5s", "5-10s", "5-10s", "10-15s", "15-30s", "15-30s", "30-45s", "45-60s", "1-2m", "1-2m", "2-3m",
        "3-5m", "5-10m", "10-20m", "20-30m", "30-60m", "60m+"]


def test_rules():
    from app.youtube import length_bucket
    assert [length_bucket(x) for x in (0, 1, 300, 301, 600, 1200, 3600, 3601)] == ["0", "0-5", "0-5", "5-10", "5-10", "10-20", "20-60", "60+"]
    assert channel_name("Republic Bharat  (IN)", "x") == "Republic Bharat"
    assert channel_name("", "Aaj Tak") == "Aaj Tak"
    assert video_format(0, "Aaj Tak LIVE TV") == "live"
    assert video_format(45, "anything") == "short"
    assert video_format(150, "clip #shorts") == "short"
    assert video_format(150, "clip") == "video"
    assert video_format(5000, "Election LIVE updates") == "live"
    assert video_format(5000, "Documentary") == "video"


def test_upload_and_analysis(client):
    for u in client.get("/api/yt/uploads").json():           # clean start in a shared test database
        client.delete(f"/api/yt/uploads/{u['id']}")
    f1 = make_file({
        "Aaj Tak": [
            ("Aaj Tak (IN)", "https://y/a1", "LIVE TV", 1000, 10, 0, 0, "2026-11-01T17:32:41Z", 75700000),
            ("Aaj Tak (IN)", "https://y/a2", "news #shorts", 300, 5, 1, 40, "2026-11-01T20:00:00Z", 75700000),   # 01:30 IST on 2 Nov
            ("Aaj Tak (IN)", "https://y/a3", "report", 500, 7, 2, 400, "2026-11-03T04:00:00Z", 75700000),
        ],
        "ABP": [
            ("ABP News (IN)", "https://y/b1", "story", 2000, 20, 3, 300, "2026-11-01T05:00:00Z", 51500000),
            ("ABP News (IN)", "https://y/b2", "short", 100, 1, 0, 30, "2026-11-02T05:00:00Z", 51500000),
        ],
    })
    r = client.post("/api/yt/upload", files={"file": ("yt.xlsx", f1)})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["videos"] == 5 and j["replaced"] == 0 and j["skipped_sheets"] == ["Notes"]
    assert {c["name"]: c["videos"] for c in j["channels"]} == {"Aaj Tak": 3, "ABP News": 2}

    d = client.get("/api/yt/data").json()
    assert d["start"] == "2026-11-01" and d["end"] == "2026-11-03"
    days = {(c, day, f): (n, v) for c, day, f, t, n, v, l, cm, mx in d["days"]}
    assert days[("Aaj Tak", "2026-11-01", "live")] == (1, 1000)          # 23:02 IST, still 1 Nov
    assert days[("Aaj Tak", "2026-11-02", "short")] == (1, 300)          # 01:30 IST moves to 2 Nov
    hours = {(c, f, w, h): n for c, f, w, h, n, v, a in d["hours"]}
    assert hours[("Aaj Tak", "short", 0, 1)] == 1                        # 2 Nov 2026 is a Monday, 1 AM
    ch = {c["name"]: c for c in d["channels"]}
    assert ch["Aaj Tak"]["subscribers"] == 75700000 and ch["Aaj Tak"]["median"] == {"live": 1000, "short": 300, "video": 500}
    assert ch["ABP News"]["hits_100k"] == {"video": 0, "short": 0}
    tp = {(c, t, f): (n, v, mx) for c, t, f, n, v, lk, cm, med, mx in d["topics"]}
    assert tp[("Aaj Tak", "bulletin", "live")] == (1, 1000, 1000)        # "LIVE TV"
    assert ("Aaj Tak", "other", "video") in tp and d["topic_names"][0][0] == "bulletin"
    assert all(len(r) == 9 for r in d["days"])                          # … videos, views, likes, comments, top video views
    assert d["buckets"] == ["0", "0-5", "5-10", "10-20", "20-60", "60+"]
    dur = {(c, b, f): (n, v) for c, b, f, n, v, *_ in d["durations"]}
    assert dur[("Aaj Tak", "0", "live")] == (1, 1000) and dur[("Aaj Tak", "0-5", "short")] == (1, 300) and dur[("Aaj Tak", "5-10", "video")] == (1, 500)
    assert dur[("ABP News", "0-5", "video")] == (1, 2000) and dur[("ABP News", "0-5", "short")] == (1, 100)
    ln = {(c, b, f): (n, v, l, cm) for c, b, f, n, v, l, cm in d["lengths"]}
    assert ln[("Aaj Tak", "0", "live")] == (1, 1000, 10, 0)              # no length
    assert ln[("Aaj Tak", "30-45s", "short")] == (1, 300, 5, 1)           # 40 s
    assert ln[("Aaj Tak", "5-10m", "video")][0] == 1                     # 400 s
    assert ln[("ABP News", "3-5m", "video")][0] == 1 and ln[("ABP News", "15-30s", "short")][0] == 1   # 300 s, 30 s
    assert d["length_groups"][:3] == ["0", "0-5s", "5-10s"] and d["length_groups"][-1] == "60m+"

    ins = client.get("/api/yt/insights?fmt=short").json()
    assert ins["base"]["Aaj Tak"]["n"] == 1 and ins["base"]["ABP News"]["avg"] == 100 and ins["base"]["Aaj Tak"]["avg"] == 300
    seg = ins["segments"]
    assert seg["hour|12–6 AM"]["Aaj Tak"]["n"] == 1 and seg["weekday|Mon"]["Aaj Tak"]["share"] == 100
    assert "title|script_english" in seg
    assert ins["most_engaging"][0]["url"] == "https://y/a2"
    assert client.get("/api/yt/insights?fmt=all").status_code == 400

    part = client.get("/api/yt/data?start=2026-11-02&end=2026-11-02").json()
    assert {(c, f) for c, day, f, t, *_ in part["days"]} == {("Aaj Tak", "short"), ("ABP News", "short")}

    top = client.get("/api/yt/top?channel=Aaj Tak&limit=2").json()
    assert [v["url"] for v in top] == ["https://y/a1", "https://y/a3"]
    assert client.get("/api/yt/top?fmt=short").json()[0]["url"] == "https://y/a2"

    # a newer file with the same video updates it instead of adding a copy
    f2 = make_file({"Aaj Tak": [("Aaj Tak (IN)", "https://y/a1", "LIVE TV", 5000, 50, 0, 0, "2026-11-01T17:32:41Z", 75800000)]})
    j2 = client.post("/api/yt/upload", files={"file": ("yt2.xlsx", f2)}).json()
    assert j2["replaced"] == 1
    d2 = client.get("/api/yt/data").json()
    days2 = {(c, day, f): (n, v) for c, day, f, t, n, v, l, cm, mx in d2["days"]}
    assert days2[("Aaj Tak", "2026-11-01", "live")] == (1, 5000)
    ups = client.get("/api/yt/uploads").json()
    assert [u["stored"] for u in ups] == [1, 4]

    v = client.get("/api/yt/videos?channel=Aaj Tak&sort=views").json()
    assert v["total"] == 3 and v["rows"][0]["url"] == "https://y/a1" and v["rows"][0]["views"] == 5000
    assert v["rows"][0]["day"] == "2026-11-01" and v["rows"][0]["hour"] == 23 and v["rows"][0]["minute"] == 2
    assert client.get("/api/yt/videos?q=report").json()["total"] == 1
    csv_text = client.get("/api/yt/videos.csv?channel=Aaj Tak").text
    assert "TOTAL,3 videos" in csv_text and ",5000," in csv_text
    v2 = client.get("/api/yt/videos?channel=Aaj Tak&len_min=1&len_max=60").json()
    assert v2["total"] == 1 and v2["sums"] == {"views": 300, "likes": 5, "comments": 1}
    assert client.get("/api/yt/videos?channel=Aaj Tak&hour_from=23&hour_to=24").json()["total"] == 1
    assert client.get("/api/yt/videos?weekday=0").json()["total"] == 2           # Mon 2 Nov: a2 and b2
    assert client.get("/api/yt/videos?fmt=short&start=2026-11-02&end=2026-11-02").json()["total"] == 2

    bd = client.get("/api/yt/videos/breakdown?by=day&channel=Aaj Tak").json()["rows"]      # the parts add up to the total
    assert sum(r["views"] for r in bd) == 5800 and sum(r["n"] for r in bd) == 3 and bd[0]["k"] == "2026-11-01"
    assert {r["k"]: r["views"] for r in client.get("/api/yt/videos/breakdown?by=channel").json()["rows"]} == {"Aaj Tak": 5800, "ABP News": 2100}
    assert client.get("/api/yt/videos/breakdown?by=nope").status_code == 400
    d3 = client.get("/api/yt/data").json()
    assert "subs" in d3 and any(r[0] == "politics" for r in d3["sub_names"])
    p2 = client.get("/api/yt/videos?channel=Aaj Tak&sort=views&offset=1&limit=1").json()
    assert p2["before"]["views"] == 5000 and p2["rows"][0]["views"] == 500       # running total carries across pages

    mk = client.get("/api/yt/market").json()                        # Insights: market, timing and the strategy
    assert mk["channel"] == "Aaj Tak" and mk["channels"] == ["ABP News", "Aaj Tak"]
    assert mk["typewins"]["live"]["rows"]["Aaj Tak"]["n"] == 1 and mk["typewins"]["live"]["leader"] == "Aaj Tak"
    assert mk["typewins"]["regular"]["rows"]["ABP News"]["med"] == 2000
    assert mk["concentration"]["Aaj Tak"]["n"] == 3 and round(mk["concentration"]["__all__"]["top1"], 1) == round(5000 / 7900 * 100, 1)
    assert sum(x["total"] for x in mk["daily"]) == 7900 and len(mk["hours"]) == 24 and len(mk["weekdays"]) == 7
    assert set(mk["strategy"]) == {"glance", "swot", "stop", "rules", "steps"}
    assert {g["type"] for g in mk["strategy"]["glance"]} == {"short", "regular", "live"}
    for k in ("league", "mix", "lengths", "top_videos", "top_live", "pools", "hosts", "measures", "capture"):
        assert k in mk
    assert {r["ch"] for r in mk["league"]} == {"Aaj Tak", "ABP News"} and mk["top_videos"][0]["views"] == 5000
    assert mk["mix"]["Aaj Tak"]["live"]["n"] == 1 and sum(r["counts"][0] for r in mk["capture"]["rows"]) == 2
    assert all("do" in x for x in mk["strategy"]["stop"])

    assert client.post("/api/yt/upload", files={"file": ("x.csv", b"a,b")}).status_code == 400
    client.delete(f"/api/yt/uploads/{ups[0]['id']}")
    assert len(client.get("/api/yt/uploads").json()) == 1


def test_kind_rules():
    from app.shapes import kind_of
    lv = lambda a, b, dur, bc="none": {"snippet": {"liveBroadcastContent": bc}, "contentDetails": {"duration": dur},
                                      "liveStreamingDetails": {"actualStartTime": a, "actualEndTime": b}}
    assert kind_of({"snippet": {"liveBroadcastContent": "none"}, "contentDetails": {"duration": "PT5M"}}) == "upload"
    assert kind_of(lv("2026-11-01T10:00:00Z", "2026-11-01T12:00:00Z", "PT2H")) == "stream"                  # same length
    assert kind_of(lv("2026-11-01T10:00:00Z", "2026-11-01T10:12:00Z", "PT10M")) == "premiere"               # 2 min countdown
    assert kind_of(lv("2026-11-01T00:00:00Z", "2026-11-01T16:00:00Z", "PT11H54M56S")) == "stream"            # 12 h cap
    assert kind_of(lv("2026-11-01T10:00:00Z", "2026-11-01T11:00:00Z", "PT3S")) == "nosave"
    assert kind_of(lv("2026-11-01T10:00:00Z", None, "P0D", "live")) == "live_now"


def test_shorts_check(client, monkeypatch):
    """Vertical videos become Shorts, horizontal ones Long videos; Live stays Live; no key, no check."""
    from app import shapes as SH
    for u in client.get("/api/yt/uploads").json():
        client.delete(f"/api/yt/uploads/{u['id']}")
    monkeypatch.delenv("YT_API_KEY", raising=False)
    f = make_file({"Aaj Tak": [
        ("Aaj Tak (IN)", "https://www.youtube.com/watch?v=AAAAAAAAAA1", "clip", 100, 1, 0, 30, "2026-11-05T05:00:00Z", 1),    # rule: short, really horizontal
        ("Aaj Tak (IN)", "https://www.youtube.com/watch?v=AAAAAAAAAA2", "story", 200, 2, 0, 120, "2026-11-05T05:00:00Z", 1),  # rule: video, really vertical
        ("Aaj Tak (IN)", "https://www.youtube.com/watch?v=AAAAAAAAAA3", "LIVE TV", 300, 3, 0, 0, "2026-11-05T05:00:00Z", 1),  # live: not checked
        ("Aaj Tak (IN)", "https://www.youtube.com/watch?v=AAAAAAAAAA4", "gone", 400, 4, 0, 30, "2026-11-05T05:00:00Z", 1),    # not on YouTube any more
    ]})
    assert client.post("/api/yt/upload", files={"file": ("s.xlsx", f)}).status_code == 200
    st = client.get("/api/yt/shapes").json()
    assert st["has_key"] is False and st["unchecked"] == 4          # live videos are checked too now
    assert client.post("/api/yt/shapes/start").status_code == 400

    asked = []
    def fake(ids, key):
        asked.append(list(ids))
        return {"AAAAAAAAAA1": {"shape": "h", "kind": "upload"}, "AAAAAAAAAA2": {"shape": "v", "kind": "upload"},
                "AAAAAAAAAA3": {"shape": "h", "kind": "stream"}}
    monkeypatch.setattr(SH, "fetch_shapes", fake)
    monkeypatch.setenv("YT_API_KEY", "test-key")
    assert SH.start(background=False)
    assert sorted(asked[0]) == ["AAAAAAAAAA1", "AAAAAAAAAA2", "AAAAAAAAAA3", "AAAAAAAAAA4"]
    st = client.get("/api/yt/shapes").json()
    assert (st["vertical"], st["horizontal"], st["unavailable"], st["unchecked"]) == (1, 2, 1, 0)
    assert st["kinds"] == {"upload": 2, "stream": 1, "gone": 1}
    assert st["by_channel"]["Aaj Tak"] == {"posts": 4, "short": 2, "upload": 1, "premiere": 0, "saved": 1, "nosave": 0, "now": 0}
    assert (st["now_short"], st["now_long"]) == (1, 1) and st["error"] is None
    rows = {r["url"][-1]: r for r in client.get("/api/yt/videos?limit=10").json()["rows"]}
    assert rows["1"]["fmt"] == "video" and rows["2"]["fmt"] == "short" and rows["3"]["fmt"] == "live" and rows["4"]["fmt"] == "short"
    assert rows["2"]["shape"] == "v" and rows["3"]["kind"] == "stream"
    assert client.get("/api/yt/videos?kind=stream").json()["total"] == 1
    assert {(k, f) for c, k, f, *_ in client.get("/api/yt/data").json()["kinds"]} == {("upload", "video"), ("upload", "short"), ("stream", "live"), ("gone", "short")}
    d = client.get("/api/yt/data").json()
    assert {(f, n) for c, day, f, t, n, *_ in d["days"]} == {("video", 1), ("short", 2), ("live", 1)}

    # a half-finished later check must keep the shapes found earlier (kind cleared = not rechecked yet)
    from app.db import SessionLocal
    from app.models import YtVideo
    with SessionLocal() as db:
        db.query(YtVideo).update({YtVideo.kind: None})
        db.commit()
        SH.apply_shapes(db)
    rows = {r["url"][-1]: r for r in client.get("/api/yt/videos?limit=10").json()["rows"]}
    assert rows["1"]["fmt"] == "video" and rows["2"]["fmt"] == "short" and rows["4"]["fmt"] == "short"
    with SessionLocal() as db:                                           # put the kinds back
        for end, k in (("1", "upload"), ("2", "upload"), ("3", "stream"), ("4", "gone")):
            db.query(YtVideo).filter(YtVideo.url.like(f"%{end}")).update({YtVideo.kind: k}, synchronize_session=False)
        db.commit()

    # an API error (e.g. daily quota used up) stops the check and is reported
    def broken(ids, key):
        raise SH.Fatal("YouTube API 403 quotaExceeded")
    monkeypatch.setattr(SH, "fetch_shapes", broken)
    client.post("/api/yt/upload", files={"file": ("t.xlsx", make_file({"Aaj Tak": [
        ("Aaj Tak (IN)", "https://www.youtube.com/watch?v=AAAAAAAAAA5", "x", 1, 0, 0, 20, "2026-11-06T05:00:00Z", 1)]}))})
    SH.STATE["running"] = False
    SH.start(background=False)
    st = client.get("/api/yt/shapes").json()
    assert "quotaExceeded" in st["error"] and st["unchecked"] == 1
    # a timeout is retried, not fatal
    calls = []
    def flaky(ids, key):
        calls.append(1)
        if len(calls) == 1:
            raise TimeoutError("The read operation timed out")
        return {"AAAAAAAAAA5": {"shape": "v", "kind": "upload"}}
    monkeypatch.setattr(SH, "fetch_shapes", flaky)
    monkeypatch.setattr("time.sleep", lambda s: None)
    SH.start(background=False)
    st = client.get("/api/yt/shapes").json()
    assert st["error"] is None and st["unchecked"] == 0 and len(calls) == 2
    assert SH.video_id("https://youtu.be/N4pnAdZNejk") == "N4pnAdZNejk" and SH.video_id("https://www.youtube.com/shorts/N4pnAdZNejk") == "N4pnAdZNejk"


def test_ask(client, monkeypatch):
    """Ask AI: the model's plan is checked and corrected, the numbers come from the data (model replaced by a fake here)."""
    from datetime import date
    from app import ask as A
    for u in client.get("/api/yt/uploads").json():
        client.delete(f"/api/yt/uploads/{u['id']}")
    f = make_file({"Aaj Tak": [("Aaj Tak (IN)", "https://y/q1", "Murder case: police arrest", 900, 9, 1, 40, "2026-11-01T05:00:00Z", 1),
                               ("Aaj Tak (IN)", "https://y/q2", "Cricket match result", 100, 1, 0, 30, "2026-11-02T05:00:00Z", 1)],
                   "ABP": [("ABP News (IN)", "https://y/q3", "Murder in Delhi", 500, 5, 0, 20, "2026-11-01T06:00:00Z", 1)]})
    assert client.post("/api/yt/upload", files={"file": ("q.xlsx", f)}).status_code == 200
    calls = []

    def fake(messages, fmt=None, **kw):
        calls.append(fmt is not None)
        if fmt is not None:   # the plan: the model forgot the crime filter and picked a wrong chart
            return '{"mode":"aggregate","metric":"views","group_by":["channel"],"formats":["video"],"chart":"pie","title":"Crime views","limit":99999}'
        return "ABP News is ahead."
    monkeypatch.setattr(A, "_llm", fake)
    r = client.post("/api/yt/ask", json={"question": "Which channel got the most views on crime videos?", "lang": "en"})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["plan"]["categories"] == ["crime"] and j["plan"]["formats"] == [] and j["plan"]["limit"] == 200   # corrected from the question
    assert [(x["x"], x["value"]) for x in j["result"]["rows"]] == [("Aaj Tak", 900), ("ABP News", 500)]
    assert j["answer"] == "ABP News is ahead." and j["by_ai"] and calls == [True, False]
    assert any("Aaj Tak" in a for a, _ in j["facts"]) or any(k == "Highest" for k, _ in j["facts"])
    # every day + two channels -> day, then channel
    pl = A.clean_plan({"metric": "posts", "group_by": ["channel"], "chart": "bar", "title": "t"}, "aaj tak vs abp news every day",
                      ["ABP News", "Aaj Tak"], date(2026, 11, 1), date(2026, 11, 30))
    assert pl["group_by"] == ["day", "channel"] and pl["chart"] == "line" and set(pl["channels"]) == {"Aaj Tak", "ABP News"}

    def broken(*a, **k):
        raise OSError("no ollama")
    monkeypatch.setattr(A, "_llm", broken)
    assert client.post("/api/yt/ask", json={"question": "anything"}).status_code == 503


def test_deck(client):
    """One-click presentation: the slides as data and the same slides as a PowerPoint file."""
    for u in client.get("/api/yt/uploads").json():
        client.delete(f"/api/yt/uploads/{u['id']}")
    rows = []
    for i in range(12):
        rows.append(("Aaj Tak (IN)", f"https://y/d{i}", f"Trump news {i} #shorts", 1000 * (i + 1), 10, 1, 20 + i, f"2026-11-0{1 + i % 5}T0{i % 9}:00:00Z", 1))
    f = make_file({"Aaj Tak": rows, "ABP": [("ABP News (IN)", f"https://y/e{i}", f"Trump story {i}", 5000 + i, 5, 0, 300, f"2026-11-0{1 + i % 5}T10:00:00Z", 1) for i in range(8)]})
    assert client.post("/api/yt/upload", files={"file": ("d.xlsx", f)}).status_code == 200
    r = client.get("/api/yt/deck?keywords=Trump|US President")
    assert r.status_code == 200, r.text
    spec = r.json()
    types = [s["type"] for s in spec["slides"]]
    assert types[0] == "cover" and "summary" in types and "swot" in types and types.count("section") >= 4
    kw = [s for s in spec["slides"] if s.get("section") == "Keywords"]
    assert kw and "TRUMP" in kw[0]["title"] and kw[0]["chart"]["categories"][0] == "Aaj Tak"   # 66K vs 40K views
    p = client.get("/api/yt/deck.pptx?keywords=Trump|US President")
    assert p.status_code == 200 and p.headers["content-type"].startswith("application/vnd.openxmlformats")
    from pptx import Presentation
    deck = Presentation(io.BytesIO(p.content))
    assert len(deck.slides) == len(spec["slides"])
    # saved: asking again reuses it, it is listed, opens by id and can be deleted
    saved = client.get("/api/yt/decks").json()
    assert len(saved) == 1 and saved[0]["id"] == spec["deck"]["id"] and not saved[0]["stale"]
    again = client.get("/api/yt/deck?keywords=Trump | US President").json()      # same keywords, written differently
    assert again["deck"]["id"] == spec["deck"]["id"] and len(client.get("/api/yt/decks").json()) == 1
    assert client.get(f"/api/yt/decks/{spec['deck']['id']}/file.pptx").content == p.content
    fresh = client.get("/api/yt/deck?keywords=Trump|US President&rebuild=true").json()
    assert fresh["deck"]["id"] != spec["deck"]["id"] and len(client.get("/api/yt/decks").json()) == 2
    assert client.get("/api/yt/deck.pdf").status_code in (200, 503)                 # 503 where LibreOffice is not installed
    assert client.delete(f"/api/yt/decks/{fresh['deck']['id']}").status_code == 200
    assert client.get(f"/api/yt/decks/{fresh['deck']['id']}").status_code == 404
