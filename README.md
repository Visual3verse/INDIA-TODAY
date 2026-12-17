# Social Media Analysis (Shareablee converter) · India Today Group

Upload one month's raw Shareablee file and download the output workbook (Sheet1 + Sheet3).
You check the output, then **approve** it. Only approved months go to the analysis.

## Start it

You only need **Docker Desktop**.

- **Windows:** double-click `start_windows.bat`
- **Mac / Linux:** run `./start_mac_linux.sh`
- Or: `docker compose up -d --build`

Then open **http://localhost:8080**. The first start takes a few minutes, because Docker
downloads what it needs. Stop it with `docker compose down`. Your data is kept in the Docker
volume `pgdata`. Only `docker compose down -v` deletes it.

To move it to another computer, zip this folder, unzip it there and start it the same way.

## Put it online (Render)

The repository has a `render.yaml` Blueprint and a root `Dockerfile`. On Render, the whole app runs as **one web service**, which serves both the pages and the API, plus a **PostgreSQL database**.

1. Sign in at https://render.com with the GitHub account that can see this repository.
2. Go to **New → Blueprint**, choose `Visual3verse/INDIA-TODAY` and click **Apply**. Render creates `india-today-social-analysis` (web) and `india-today-db` (PostgreSQL), and connects them.
3. Wait for the first build, which takes about 5–10 minutes. Then open the address Render shows, for example `https://india-today-social-analysis.onrender.com`.
4. Upload and approve the months again. The online database starts empty.

Every `git push` to `main` redeploys automatically.

Free plan limits (Render's rules):
- The web service sleeps after 15 minutes without visits, so the first visit after that takes about a minute.
- The free database expires 30 days after it is created. To keep the data, switch `india-today-db` to a paid plan in Render before then.
- Anyone with the address can open the app. There is no login.

## Data pages

| Page | What it does |
|---|---|
| **Upload & approve** | Choose or drop the raw .xlsx. It converts at once and shows **Download output**. Brands with no Competitor Set (#N/A) are listed, and you can give them a group there. Check the output table, then approve it for a month. |
| **All uploads** | Every upload is kept. Download it again, approve or undo approval, re-apply groups, or delete it (asks first). **Upload a final output file:** instead of raw data, upload a finished file. The app reads its Sheet3 (or an older Sheet2) with the columns Name, Data, Metrics, Competitor Set, Platform. The file is kept exactly as it is, #N/A means no group, and the month comes from its Date column or the month you pick. Approve it like any other upload. |
| **Competitor Sets** | Which group each brand belongs to. Edit, add, remove, or upload a whole list (.xlsx with `Name`, `Competitor Set`). |

Every page has **Download data** (CSV for Excel, or JSON), with a timestamped file name.
The whole app switches between English and Hindi (EN / हिं in the header).

### Conversion rules (`backend/app/transform.py`)

The output file `<original name>_output.xlsx` has exactly two sheets:

- **Sheet1**: the raw sheet, copied unchanged (values and formatting).
- **Sheet3**: `Name | Data | Metrics | Competitor Set | Platform`, with one row per brand per metric. Every brand is kept.
  - **Name** and **Data** are copied exactly: no trimming and no rounding. "Private" and "n/a" stay as text.
  - **Competitor Set** is looked up in the Competitor Sets list in the same way as Excel's VLOOKUP: case does not matter, but spaces do. If it isn't found, the cell is a real `#N/A` error.
  - **Platform** comes from the metric name: `FB` Facebook, `IG` Instagram, `X` Twitter, `YouTube` YouTube. Reels Plays = Facebook, Reel Views / Views (Total) = Instagram, Channel Views = YouTube.
  - Rows are sorted by Metrics, then Name.
  - The header is bold, there is a filter on A1:E, and the column widths are 18.44 / 22.44 / 32.55 / 14.44 / 19.44.

No month or other input is needed to convert. The month is chosen when you approve.

### Approval

- Each upload starts as **Waiting for approval**.
- You approve an upload for a month. Only one upload per month can be approved: approving another one for the same month replaces it, so a month is never counted twice.
- In the analysis, "Private" and "n/a" values are skipped. They are never treated as 0.

## YouTube analysis (home page)

The app opens on **YouTube analysis**. The Shareablee conversion pages (Upload & approve, All uploads, Competitor Sets) and their analysis are hidden from the menu for now; nothing is deleted. Set `SHOW_SHAREABLEE = true` in `frontend/src/App.jsx` to show them again.

- **Upload data:** the YouTube content Excel file, one sheet per channel, one row per video (needs Property, Link to post, Total Video Views, Date Published (UTC)). A newer file updates videos already stored (matched by link). A 68 MB file with about 144,000 videos takes about a minute.
- All days and hours are in **IST** (the file's UTC time + 5:30).
- **Actions** = likes + comments. Channels are compared, never added together.
- Our channel is always **Aaj Tak**; every other channel in the file is a competitor.
- **Everything is split into Shorts, Long videos and Live**; the only whole-channel number is subscribers. Tabs: **Dashboard**, **Shorts**, **Long videos**, **Live**.
- **Dashboard:** subscribers (the only whole-channel number), then for Shorts, Long videos and Live: Aaj Tak's posts, likes and comments in large type; every channel's posts, likes and comments sorted from most to least (no ranks, Aaj Tak in red); categories with our posts, likes and comments. Click a format or category to open it.
- **Numbers everywhere:** posts, views, likes, comments, views per post, likes per post, comments per post and views per day (views ÷ days in the period).
- **Views section** in each format tab: views, views per post, views per day and posts per day for us; every channel sorted on each; our views by category and by video length; views day by day for every channel.
- **Shorts check (vertical videos):** a Short is a vertical video. The app asks the official **YouTube Data API v3** (`videos.list`, `part=player`) for each video's player shape: taller than wide = Short. 50 videos per request, 1 quota unit each (free limit 10,000 a day, so about 140,000 videos a day); only public video IDs are sent. Shorts and Long videos then follow the shape; Live stays Live; videos not checked yet keep the length / #shorts rule. It runs by itself after each upload and can be started from **Upload data → Shorts check**. If the daily limit runs out it stops and continues on the next run.
  - **Key:** create a free API key in Google Cloud (APIs & Services → enable *YouTube Data API v3* → Credentials → API key; restrict it to that API). Locally put `YT_API_KEY=...` in a `.env` file next to `docker-compose.yml` (git-ignored). On Render set the `YT_API_KEY` environment variable in the dashboard. Never commit the key.
- **Live & Long form tab** (and *Posts by type* on the dashboard and Upload data): the YouTube check also reads each video's live details. Groups: Shorts (vertical), simple long uploads, premieres (broadcast 1–10 min longer than the video: the countdown; a close estimate), live streams kept as long videos, live streams not saved (video under a minute), live now / scheduled. Answers: long form in total with live recordings, long form without live, live in total, live kept as long videos, premieres; every channel compared, with notes, and every number opens its videos. Streams over 12 hours are saved only as their last ~12 hours.
- **Categories v2** (`backend/app/topics.py`): show names, anchors and generic hashtags are ignored; every category scores the title (strong words 3, supporting 1) and the highest wins, so stories are not mixed up; Viral only when nothing else fits; Live bulletins only for headline round-ups. New: Civic & local issues. Each video also gets a place: **Local** (with its state), National or International. Bump `VERSION` after changing the rules: stored videos are re-sorted in the background.
- **Local news tab:** local / national / international split for every channel; states where we are strong and where competitors cover more; local news by state × channel for any number; kinds of local stories.
- **Viral news tab** (`backend/app/viral.py`): stories are found from titles (videos sharing two distinctive words within 3 days of a big video). For each story: who was first and when (IST), when Aaj Tak covered it and how late, or that we missed it; every channel's videos, views, likes, comments and biggest video; CSV download.
- **Insights tab** (`backend/app/market.py`, `/api/yt/market`): five parts. *Market*: 1M+ videos and the share above 100K per channel and video type (Shorts, regular video, premiere, live) with the leader of each; how concentrated each channel's views are (top 1% / 10%, bottom half, 10 biggest); views of each day's uploads by type with the biggest days explained (top topics and videos); hour (IST) and weekday, uploads against typical views. *Content*: topic and programme-type **lift** (a video's views ÷ the typical views of the same channel in the same type) for the market and each channel. *Timing*: speed league on big stories (hours after the first channel, share within 3 h), lift by how long after the story broke, festivals and events before / on / after the day, story list. *Aaj Tak strategy*: each type at a glance, SWOT, what to stop, timing rules and first steps, every point with its numbers and opening its videos. *Method*: source, cleaning, definitions and limits. All rule-based (no outside AI); worked out once in the background after start-up and cached.
- **Ask AI** (its own page, first in the left menu: `#/ask`, a chat kept in the browser until "Clear chat"; "we / our / हम" = Aaj Tak) (`backend/app/ask.py`, `POST /api/yt/ask`): type a question in English or Hindi; get an answer, key numbers, a chart (bar / line / pie, switchable), the table behind it (sortable, CSV, PNG) and the videos. A **local** model, Qwen3 4B Instruct (`qwen3:4b-instruct-2507-q4_K_M`) in [Ollama](https://ollama.com) on the same computer, only turns the question into a checked JSON plan (metric, grouping, filters, chart); the server computes every number from the database and the key facts itself, and the model then words a 2–3 sentence answer from those facts. Nothing leaves the computer. Setup: install Ollama, `ollama pull qwen3:4b-instruct-2507-q4_K_M`; Docker reaches it at `OLLAMA_URL` (default `http://host.docker.internal:11434`). Without Ollama (e.g. on Render) the tab shows how to turn it on. An answer takes about 20–40 s on a laptop CPU.
  - The plan is corrected from the question's own words: dates ("on 6 Nov", "last 7 days", "this week", "6 नवंबर"), channels (typos too: "aaj tk", "nws18"), formats, weekdays, premieres, keywords ("who covered Diwali"), "best time" (typical views by hour), "rank" (every channel). Filters the question does not mention are dropped. Two or more channels → a side-by-side **compare** of every measure; **why / should / improve** questions are answered from the Insights findings (SWOT, type leaders, lengths, stories); follow-ups ("and for ABP News?") reuse the previous question. A **Total** fact leads every how-many answer.
  - **Detailed answers**: the server works out the analysis behind each result (shares, rank and the channels just above/below, volume against views per video, the biggest videos behind it, our mix against the market, trend and weekends, our best hours, the related Insights finding) and the model writes a structured answer: Answer · Key numbers · What is driving it · Where Aaj Tak stands · What to do. Numbers and quoted video titles must come from those facts, otherwise the answer is rewritten. About 40–80 s per answer on a laptop CPU.
  - Quality check: `tests/ai_eval_live.py` asks 20 questions and grades each against the database (currently 20/20).
- **Presentation tab** (`backend/app/deck.py`, `deck_pptx.py`; `GET /api/yt/deck`, `/api/yt/deck.pptx`): one click builds the monthly YouTube review (~28 slides) from the stored data and downloads it as PowerPoint with native, editable charts (python-pptx): executive summary with KPIs, views by format, daily trend, upload windows, Shorts (per Short, length, virality above 1 lakh, by hour), Long form, Live, anchor-led Shorts, top 30 / top 10 videos, big stories, a slide per tracked keyword, category mix, SWOT, first steps and data notes. Aaj Tak is always red; takeaways are written from the numbers; the executive summary can be worded by the local AI (kept only if no number or name changed). The page previews every slide before download. Slides from other sources in the old deck (live concurrency, Comscore CTV, AT2, top-Shorts snapshots) need those data sources.
  - Every generated presentation is **saved** (table `yt_decks`: slides, PowerPoint and PDF), so it reopens and downloads instantly; the page lists saved presentations (open, PPT, PDF, delete) and flags ones made before newer data was uploaded ("Rebuild with the latest data"). **PDF**: the server converts the PowerPoint with LibreOffice (in the Docker images, with Carlito for Calibri and Noto for Hindi) once, then keeps it. Endpoints: `/api/yt/deck.pdf`, `/api/yt/decks`, `/api/yt/decks/{id}`, `/api/yt/decks/{id}/file.pptx|.pdf`, `DELETE /api/yt/decks/{id}`.
- **Category parts** (`topics.SUBS`, `sub_of`): every category is split into parts read from the title (Politics → Elections, Parliament, Government, BJP, Opposition; Crime → Murder, Women, Fraud, Courts, Raids, Violence, Drugs, Police; …). Dashboard categories open into their parts for any channel; inside a category, "what it is made of" compares us with every channel. Stored in `yt_videos.sub` (VERSION 3 re-sorts in the background).
- **Insights additions**: Summary page of key findings; a type-wins chart (channels ranked by views, 1M+ videos, typical views or 100K+ share in each type); channel league (typical vs total, likes/comments per 1,000 views, top-10 share); type mix; biggest videos and live streams; video length per type; anchor/show-led Shorts; **story pools** (a word used by 40+ videos from 4+ channels mostly within a week = a story; who led it, our rank, share and videos; click for all its videos); lift by story timing per type with small samples marked; the measure to manage per type; a data-capture check in Method. SWOT also on the Dashboard. Identical analysis requests share one computation (lock), and the month the page opens on is worked out at start-up.
- **Drill pop-up** shows only the number that was clicked (views, likes, comments, likes + comments or posts), with "Show all numbers" to see the rest; breakdown by part of category.
- **Overall trend** (top of the dashboard): every channel, all formats or one, day or week, any number; Top 5/10/15/All and most or least first (by the whole-period number, Aaj Tak always shown); click channels to hide or show; under the chart the same data as a plain table (channels × days or weeks, whole period at the end): click a column title to sort by it, most or least first, highest in each column in green, CSV.
- **Shorts · Long form · Live table** (dashboard): one table, channels on the left and the three formats side by side; one number at a time (with bars) or all numbers; sort by any column, Top N, CSV; live is never part of Long form.
- **Live, not saved:** a live stream that was broadcast but whose recording is not on the channel any more (deleted, trimmed, recording turned off or still processing): YouTube still reports the broadcast, but the video is under a minute.
- **Every list and chart:** show Top 5, Top 10, Top 15 or All; order most first or least first (lengths also in length order); Aaj Tak always stays visible. **⤓ PNG** on every panel and every list saves it as a picture (buttons are left out).
- **How a number is calculated:** clicking a number (big tiles, dashboard cards, table cells, list rows) opens the videos behind it with a *How these numbers are calculated* box: posts = count of the listed videos, views/likes/comments = their sums, per post = sum ÷ posts, per day = views ÷ days, each with the real figures; the number clicked is highlighted. *Download all … videos with totals* exports every one of those videos with a TOTAL and PER POST row (`/api/yt/videos.csv`), to check it in Excel.
- **View videos (drill-down):** click a channel in any sorted list, a day in the Daily table, a number in the day/week/month table, a category or length, an item in the deep analysis, or "View videos" under the big numbers: a side panel lists the videos behind that number (title with YouTube link, channel, IST date and time, format, category, length, views, likes, comments), with their totals, sorting and pages.
- **Daily tab:** for Shorts, Long videos or Live and any channel (Aaj Tak by default): each day's posts, views, likes, comments, views per post, likes per post and comments per post, with a whole-period row and CSV download; below it every channel day by day (or week / month) for any of these seven numbers.
- **Video length tab** (and inside each format tab, and on the dashboard): 0 s (no length), 0–5, 5–10, 10–15, 15–30, 30–45, 45–60 seconds, then 1–2, 2–3, 3–5, 5–10, 10–20, 20–30, 30–60 minutes and 1 hour+; our numbers per length, and one click shows every channel for that length.
- **Each format tab:** Numbers (our posts, likes, comments; every channel sorted); Categories (ours sorted by posts, likes or comments; click one to see every channel in it); Day · Week · Month (posts, likes, comments for every channel per day, week or month); Deep analysis; Top videos.
- **Upload data → Data in use:** every stored video the analysis counts, with filters (file, channel, category, format, dates, title search) and sorting.
- Tabs: where we stand (13 measures, our rank, gap to #1; click a box to open it day/week/month wise); **Day · Week · Month** (videos posted, views, top video views, likes, comments, actions, views and actions per video, for every channel, with our rank in each period and a calendar of our daily rank); **Categories**; Shorts · Videos · Live; video length (0 = no length/live, 0–5, 5–10, 10–20, 20–60, 60+ min); best time to post (IST); top videos.
- **Categories** come from words in each video title (Hindi and English, rules in `backend/app/topics.py`, about 94% of titles match one): politics, live bulletins, religion, crime, world, sports, viral, entertainment, accidents, defence, weather, business, health, tech, other. Each category card shows our total views, videos, likes, comments and actions with our rank; one click opens the category: where we stand, totals for every channel, day/week/month and top videos. Topics are worked out once per video when it is stored.
- Shorts: up to 60 s, or up to 3 min tagged #shorts. Live: no length, or 20 min+ with LIVE in the title.

## Scoreboard (Shareablee, hidden for now)

INDIA TODAY · English, Aaj Tak · Hindi and Business Today · Business each open a **Scoreboard**. It is the easy view for leadership: league tables, not complex charts.

- **Where we stand:** four counts (measures where we are #1, in the top 3, improved, lost rank), plain-language takeaways (strongest, weakest, moved up, slipped), and a grid of platform × measure (followers, engagement, video views, posts). Each cell gives our rank, value, the gap to #1 (or our lead over #2) in words, and the move since last month. Cells are shaded: leading, top 3, middle, bottom third.
- Pick a platform, then a tab:
  - **League tables:** every channel ranked, with its position, its move since last month, a bar, the value and the % change. Our row is red. It shows the top 10, or all, and our row always appears.
  - **Growth speed:** who is catching us and whom we are catching. It shows the follower gap and the months to close it at this month's speed, plus leagues for followers gained, follower growth %, engagement change % and video views change %.
  - **Content efficiency:** a verdict box (we post more or less than the typical rival, and does each post earn more or less), plus leagues for engagement per post, views per post, engagement per 1,000 followers and posts per day.
  - **Video & reels:** videos or reels posted, video or reel views, views per video or reel, and videos as a % of posts (YouTube: likes per video).
  - **Best & worst months:** our best and worst month per measure, months at #1, #1 streak, and a win–loss record against each rival.
- Every table has **⤓ PNG** and the page has **Download data**. **Detailed analysis →** opens the full analysis page.

Day-wise and week-wise views are not included. Shareablee files have no dates, so they would need one export per day or week.

## Social Media Analysis (approved months only)

There is one page per comparison: **INDIA TODAY** (English), **Aaj Tak** (Hindi) and **Business Today** (Business).
Our channel is always compared with each competitor. **Nothing is added up across channels or platforms.**

- **Compare with:** choose which competitors are included. Ranks and gaps update straight away.
- **Headline tiles:** number of #1 and top-3 positions, our strongest and weakest platform, and our main rival.
- **Platform cards:** for Facebook, Instagram, X and YouTube, our followers, engagement and video views, our rank, and the gap to the leader (or our lead).
- **Where we win / Watch / Act now:** short plain-language findings.
- **Scorecard:** 7 measures × 4 platforms. Each shows our value, our rank, the gap to the leader, and how we compare with the typical (median) rival.
- **Platform deep dive:** ranked bars for each measure, a content strategy map (posts vs engagement per post), and trends once there are two or more months.
- **Head-to-head:** us vs any one competitor on every measure.
- **Momentum:** month-on-month change vs the market. It appears once two months are approved.
- **Competitive matrix:** every channel's rank on every measure.

**By platform** (left menu: Facebook | Instagram | X (Twitter) | YouTube): each platform has its own page, with a switch at the top for INDIA TODAY · English, Aaj Tak · Hindi and Business Today · Business. Each page shows only that platform's data:
- the measure tiles, each with a rank strip
- a "where we stand" dot chart
- findings for that platform
- a sortable table of every channel
- ranked charts and the content map
- head-to-head
- every Shareablee metric for that platform

Competitors are drawn in the platform's colour, and our channel always in red. Numbers use K / M / B (thousand / million / billion).

**Trends** (left menu, "Over time") covers every approved month, so 6, 12 or more months can be compared.
- **Choose:** the comparison, the platform, the period (last 3, 6 or 12 months, all months, or any from–to range) and the competitors.
- **Tiles:** our latest value, change over the period vs the typical competitor, rank at the start → rank at the end, and a small trend line.
- **Findings:** gaining / rivals to watch / losing ground.
- **Value lines:** us, the 4 biggest competitors and the typical competitor.
- **Growth index:** the first month = 100, so channels of any size compare fairly.
- **Rank over time** on followers, engagement, video views and posts.
- **Who grew fastest:** every channel's change over the period.
- **Distance to #1:** our value as a % of the leader each month.
- **Month-by-month table:** our value, change, rank, the #1 channel and its lead.

At least two approved months are needed to show growth.

**Categories & keywords** (left menu):
- **By category:** pick one or more Competitor Sets (ITGD, Punjab Focussed, Sports …) and compare their channels on every platform. With nothing picked, it shows who leads each category, as a chart and a table.
- **By keyword:** compare every channel whose name contains a word, for example "Tak", "NDTV" or "News18". Common words are suggested. Shareablee files have numbers per channel, not post text, so keywords search channel names.
- **Highlight channel:** chooses which channel is "ours".
- **Sharing:** the page address keeps the choice, so a view can be bookmarked or shared.

**Download charts:** every chart has a **⤓ PNG** button. It saves the chart with its title and legend as a picture, entirely in the browser (html-to-image, MIT licence).

**Mobile:** on a phone the left menu opens from the ☰ button. Cards stack, tabs scroll sideways and charts fit the screen. It was checked at 390 px wide.

**Any channel** opens the same view for another channel. **Comparison settings** sets which groups each comparison covers and which channel is ours.

## Tests

```
pip install -r backend/requirements.txt pytest httpx
python -m pytest tests -v
```

The tests use a temporary SQLite database seeded from `data/competitor_sets.xlsx`.

- `Book4.xlsx` → Sheet1 must be identical to the raw file. Sheet3 must have the layout above. Name, Data, Metrics and Platform must match `Book4_1.xlsx` cell for cell. The test also reports the Competitor Set cells that differ from `Book4_1.xlsx` (see the note below).
- With the Competitor Set list saved inside `Book4_1.xlsx`, Sheet3 must match `Book4_1.xlsx` exactly, including every `#N/A`.

Note: `Book4_1.xlsx` was made from an older Competitor Set list. Compared with `data/competitor_sets.xlsx`, 52 brands that it shows as #N/A now have a group. 3 brands whose names contain a non-breaking space are #N/A here.

## Project layout

```
docker-compose.yml          db (PostgreSQL 16) + api (FastAPI) + web (React, served by nginx)
backend/app/main.py         API
backend/app/transform.py    raw -> Sheet1 + Sheet3 rules
backend/app/analysis.py     per-platform comparison data from approved months
backend/app/models.py       database tables
frontend/src/               React pages, India Today Group design, English / Hindi text
data/competitor_sets.xlsx   starting Competitor Set list (loaded on first start)
tests/                      tests and their sample files
```

API docs: http://localhost:8080/docs
