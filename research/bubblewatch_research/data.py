"""Load the app's data snapshot and curated events (no download, no filling)."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pandas as pd

APP_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = APP_DIR / "data"


def load_series(series_id: str) -> pd.DataFrame:
    """Daily closes as DataFrame[date (str YYYY-MM-DD), close (float)], sorted, blanks dropped.

    Same rules as src/analytics/series.ts parseFredCsv: explicitly missing values
    ("" or ".") are dropped, never filled; non-positive or duplicate dates are errors.
    """
    path = DATA_DIR / f"{series_id}.csv"
    if not path.exists():
        raise FileNotFoundError(f"{path} missing - run `npm run fetch-data` in app/")
    df = pd.read_csv(path, dtype=str)
    df.columns = ["date", "close"]
    df = df[df["close"] != "."].dropna()  # FRED marks missing as blank (read as NaN) or "."
    df["close"] = df["close"].astype(float)
    if (df["close"] <= 0).any():
        raise ValueError(f"{series_id}: non-positive close")
    if df["date"].duplicated().any():
        raise ValueError(f"{series_id}: duplicate dates")
    return df.sort_values("date").reset_index(drop=True)


def snapshot_matches(series_id: str) -> bool:
    """True if data/<id>.csv has the SHA-256 recorded in src/data/snapshot.json."""
    manifest = json.loads((APP_DIR / "src" / "data" / "snapshot.json").read_text(encoding="utf-8"))
    text = (DATA_DIR / f"{series_id}.csv").read_text(encoding="utf-8")
    return hashlib.sha256(text.encode("utf-8")).hexdigest() == manifest["series"][series_id]["sha256"]


def load_events() -> list[dict]:
    """The 12 curated, source-verified events shared with the app."""
    return json.loads((APP_DIR / "src" / "data" / "events.json").read_text(encoding="utf-8"))
