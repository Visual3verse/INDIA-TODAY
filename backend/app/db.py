"""Database setup. SQLite by default; set DATABASE_URL for PostgreSQL/MySQL, e.g.
   DATABASE_URL=postgresql+psycopg://user:pass@localhost/shareablee
"""
import os
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

ROOT = Path(os.getenv("APP_ROOT", Path(__file__).resolve().parents[2]))
DEFAULT_URL = f"sqlite:///{ROOT / 'data' / 'shareablee.db'}"
DATABASE_URL = os.getenv("DATABASE_URL", DEFAULT_URL)
# Render (and Heroku-style hosts) give "postgres://" or "postgresql://"; use the psycopg 3 driver.
for _old in ("postgres://", "postgresql://"):
    if DATABASE_URL.startswith(_old):
        DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL[len(_old):]

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {},
    pool_pre_ping=True,                    # hosted databases drop idle connections
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
