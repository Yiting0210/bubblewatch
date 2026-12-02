"""The Python port must reproduce the TypeScript engine exactly.

Golden values come from the SPEC fixture and from the live app's API (2026-12-02):
POST /api/analyze {"seriesId":"NASDAQCOM","targetEpisodeId":"NASDAQCOM:2000-03-10","postSessions":250}.
"""

import pytest

from bubblewatch_research.data import DATA_DIR, load_series, snapshot_matches
from bubblewatch_research.episodes import detect_episodes
from bubblewatch_research.similarity import price_similarity

needs_data = pytest.mark.skipif(not (DATA_DIR / "NASDAQCOM.csv").exists(), reason="run `npm run fetch-data` in app/")


def test_spec_fixture():
    closes = [100, 90, 80, 60, 72, 64, 50, 100]
    dates = [f"2000-01-0{i + 1}" for i in range(8)]
    [e] = detect_episodes("T", dates, closes)
    assert (e.peak_i, e.confirm_i, e.low_i, e.recovery_i) == (0, 2, 6, 7)
    assert e.peak_to_low_loss == pytest.approx(0.5)


def test_exact_boundary_and_open_episode():
    assert len(detect_episodes("T", ["a", "b", "c"], [100, 90, 80])) == 1  # exactly -20% confirms
    assert detect_episodes("T", ["a", "b", "c"], [100, 90, 80.01]) == []
    [e] = detect_episodes("T", list("abcd"), [100, 70, 75, 85])
    assert e.recovery_i is None and e.end_i == 3


@needs_data
@pytest.mark.parametrize("series_id", ["NASDAQCOM", "SP500", "NIKKEI225"])
def test_snapshot_is_the_committed_one(series_id):
    assert snapshot_matches(series_id), "data/ differs from src/data/snapshot.json"


@needs_data
@pytest.mark.parametrize(("series_id", "count"), [("NASDAQCOM", 13), ("SP500", 2), ("NIKKEI225", 12)])
def test_episode_counts_match_app(series_id, count):
    df = load_series(series_id)
    assert len(detect_episodes(series_id, df.date.tolist(), df.close.tolist())) == count


@needs_data
def test_nasdaq_2000_episode_and_similarity_match_app():
    df = load_series("NASDAQCOM")
    dates, closes = df.date.tolist(), df.close.tolist()
    eps = {e.peak_date: e for e in detect_episodes("NASDAQCOM", dates, closes)}
    t = eps["2000-03-10"]
    assert dates[t.low_i] == "2002-10-09" and dates[t.recovery_i] == "2015-04-23"
    expected = {"1973-01-11": 81.89098018922036, "1983-06-24": 77.92773070942394, "1998-07-20": 51.76892481327619}
    for peak, score in expected.items():
        assert price_similarity(closes, t, eps[peak], 250) == pytest.approx(score, abs=1e-9)
    assert price_similarity(closes, t, eps["2020-02-19"], 250) is None  # later peak: ineligible
