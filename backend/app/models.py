from datetime import date, datetime

from sqlalchemy import BigInteger, Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class CompetitorSet(Base):
    """Master list: which group each channel belongs to."""
    __tablename__ = "competitor_sets"

    name: Mapped[str] = mapped_column(String(255), primary_key=True)
    competitor_set: Mapped[str] = mapped_column(String(255))
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), onupdate=func.now())


class Run(Base):
    """One upload. Each upload is its own run; only approved runs feed the analysis
    (at most one approved run per month)."""
    __tablename__ = "runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    filename: Mapped[str] = mapped_column(String(255))
    month: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(12), default="draft", index=True)   # draft | approved
    approved_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    channel_count: Mapped[int] = mapped_column(Integer)
    metric_count: Mapped[int] = mapped_column(Integer)
    row_count: Mapped[int] = mapped_column(Integer)
    raw_file: Mapped[bytes] = mapped_column(LargeBinary)          # original upload, reused as Sheet1
    source: Mapped[str] = mapped_column(String(10), default="raw", server_default="raw")   # raw | output
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    rows: Mapped[list["MetricRow"]] = relationship(back_populates="run", cascade="all, delete-orphan")


class MetricRow(Base):
    """One Sheet2 row: a channel's value for one metric in one month."""
    __tablename__ = "metric_rows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("runs.id", ondelete="CASCADE"), index=True)
    position: Mapped[int] = mapped_column(Integer)                 # keeps Sheet2 order
    name: Mapped[str] = mapped_column(String(255), index=True)
    data_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    data_text: Mapped[str | None] = mapped_column(String(50), nullable=True)   # e.g. "n/a", "Private"
    metric: Mapped[str] = mapped_column(String(255), index=True)
    competitor_set: Mapped[str | None] = mapped_column(String(255), nullable=True, index=True)
    platform: Mapped[str] = mapped_column(String(50), index=True)
    date: Mapped[date] = mapped_column(Date, index=True)
    note: Mapped[str | None] = mapped_column(String(20), nullable=True)        # "Private": shown as 0, skipped in analysis

    run: Mapped[Run] = relationship(back_populates="rows")


class Segment(Base):
    """A main comparison (English / Hindi / Business): which groups it covers and our channel in it."""
    __tablename__ = "segments"

    key: Mapped[str] = mapped_column(String(40), primary_key=True)
    name_en: Mapped[str] = mapped_column(String(100))
    name_hi: Mapped[str] = mapped_column(String(100))
    sets: Mapped[str] = mapped_column(Text)                          # group names joined with "|"
    primary_channel: Mapped[str] = mapped_column(String(255))
    position: Mapped[int] = mapped_column(Integer, default=0)


class GroupPrimary(Base):
    """Our channel inside any other Competitor Set (shown in red on the All groups page)."""
    __tablename__ = "group_primaries"

    competitor_set: Mapped[str] = mapped_column(String(255), primary_key=True)
    channel: Mapped[str] = mapped_column(String(255))


class YtUpload(Base):
    """One YouTube content file (one sheet per channel, one row per video)."""
    __tablename__ = "yt_uploads"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    filename: Mapped[str] = mapped_column(String(255))
    video_count: Mapped[int] = mapped_column(Integer)
    channel_count: Mapped[int] = mapped_column(Integer)
    replaced: Mapped[int] = mapped_column(Integer, default=0)        # videos already stored, now updated
    day_from: Mapped[date | None] = mapped_column(Date, nullable=True)
    day_to: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())


class YtDeck(Base):
    """A generated presentation, kept so it opens and downloads again without being worked out again."""
    __tablename__ = "yt_decks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())
    start: Mapped[str] = mapped_column(String(10))
    end: Mapped[str] = mapped_column(String(10))
    keywords: Mapped[str] = mapped_column(String(500), default="")
    ai: Mapped[int] = mapped_column(Integer, default=0)
    data_key: Mapped[str] = mapped_column(String(40))           # which data it was built from (latest upload, video count)
    slides: Mapped[int] = mapped_column(Integer, default=0)
    spec: Mapped[str] = mapped_column(Text)                     # the slides as JSON (for the preview)
    pptx: Mapped[bytes] = mapped_column(LargeBinary)
    pdf: Mapped[bytes | None] = mapped_column(LargeBinary, nullable=True)


class YtVideo(Base):
    """One YouTube video. Day, hour and weekday are in India time (IST) so day-wise views match the newsroom's day."""
    __tablename__ = "yt_videos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    upload_id: Mapped[int] = mapped_column(ForeignKey("yt_uploads.id", ondelete="CASCADE"), index=True)
    channel: Mapped[str] = mapped_column(String(120), index=True)
    url: Mapped[str] = mapped_column(String(255), index=True)
    title: Mapped[str] = mapped_column(String(400))
    published: Mapped[datetime] = mapped_column(DateTime)           # UTC, as in the file
    day: Mapped[date] = mapped_column(Date, index=True)              # IST
    hour: Mapped[int] = mapped_column(Integer)                       # IST, 0–23
    weekday: Mapped[int] = mapped_column(Integer)                    # 0 = Monday
    fmt: Mapped[str] = mapped_column(String(6))                      # short | video | live
    topic: Mapped[str | None] = mapped_column(String(16), nullable=True, index=True)   # from the title, see topics.py
    shape: Mapped[str | None] = mapped_column(String(1), nullable=True, index=True)    # YouTube player: v vertical, h horizontal, x unavailable
    geo: Mapped[str | None] = mapped_column(String(10), nullable=True, index=True)     # local | national | world (topics.py)
    place: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)   # state for local news
    sub: Mapped[str | None] = mapped_column(String(20), nullable=True)                  # part of the category (topics.SUBS)
    topic_v: Mapped[int | None] = mapped_column(Integer, nullable=True)                 # topics.VERSION used
    kind: Mapped[str | None] = mapped_column(String(12), nullable=True, index=True)    # upload | premiere | stream | nosave | live_now | upcoming | gone
    fmt_guess: Mapped[str | None] = mapped_column(String(6), nullable=True)            # format from length/title, before the shape check
    length_s: Mapped[int] = mapped_column(Integer)
    views: Mapped[int] = mapped_column(BigInteger)
    likes: Mapped[int] = mapped_column(BigInteger)
    comments: Mapped[int] = mapped_column(BigInteger)
    subscribers: Mapped[int | None] = mapped_column(BigInteger, nullable=True)
