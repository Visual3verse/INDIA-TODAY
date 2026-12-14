from datetime import date, datetime

from sqlalchemy import Date, DateTime, Float, ForeignKey, Integer, LargeBinary, String, Text, func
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
