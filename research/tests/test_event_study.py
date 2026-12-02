import numpy as np
import pandas as pd
import pytest

from bubblewatch_research.data import load_events
from bubblewatch_research.event_study import DIRECTION, car


def synthetic(n=400, drift=0.001, jump_at=300, jump=0.05):
    closes = [100.0]
    for i in range(1, n):
        r = drift + (jump if i == jump_at else 0.0) + (0.002 if i % 2 else -0.002)  # tiny noise
        closes.append(closes[-1] * (1 + r))
    dates = [d.strftime("%Y-%m-%d") for d in pd.bdate_range("2000-01-03", periods=n)]  # Mon-Fri only
    return dates, np.array(closes)


def test_car_recovers_a_known_jump_and_removes_the_drift():
    dates, closes = synthetic()
    r = car(dates, closes, dates[300], (0, 0))
    assert r["event_session"] == dates[300]
    assert r["car"] == pytest.approx(0.05, abs=0.003)  # jump; the constant drift is subtracted


def test_event_on_a_weekend_maps_to_the_next_session():
    dates, closes = synthetic()
    monday = next(i for i in range(290, 310) if pd.Timestamp(dates[i]).weekday() == 0)
    saturday = (pd.Timestamp(dates[monday]) - pd.Timedelta(days=2)).strftime("%Y-%m-%d")
    assert car(dates, closes, saturday, (0, 0))["event_session"] == dates[monday]


def test_window_beyond_the_data_is_none_not_zero():
    dates, closes = synthetic()
    assert car(dates, closes, dates[-2], (0, 20)) is None


def test_every_curated_event_has_a_direction_label():
    assert {e["id"] for e in load_events()} == set(DIRECTION)
