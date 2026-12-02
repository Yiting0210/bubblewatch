import pandas as pd
import pytest

from bubblewatch_research.survival import kaplan_meier, speed_comparison


def table(durations, recovered, speed=None):
    return pd.DataFrame(
        {
            "duration": durations,
            "recovered": recovered,
            "sessions_peak_to_confirm": speed if speed is not None else [1] * len(durations),
        }
    )


def test_kaplan_meier_hand_computed_with_censoring():
    # times 2 (event), 3 (censored), 5 (event), 8 (event):
    # S(2) = 3/4; at 3 one leaves censored; S(5) = 3/4 * (1 - 1/2) = 3/8; S(8) = 0
    kmf = kaplan_meier(table([2, 3, 5, 8], [True, False, True, True]))
    assert kmf.predict(2) == pytest.approx(0.75)
    assert kmf.predict(4) == pytest.approx(0.75)
    assert kmf.predict(5) == pytest.approx(0.375)
    assert kmf.predict(8) == pytest.approx(0.0)


def test_censored_episode_is_not_counted_as_recovered():
    kmf = kaplan_meier(table([10, 1000], [True, False]))
    assert kmf.predict(999) == pytest.approx(0.5)  # the open episode keeps S at 0.5


def test_speed_split_uses_information_known_at_confirmation():
    t = table([10, 12, 300, 400], [True, True, True, True], speed=[5, 6, 50, 60])
    r = speed_comparison(t)
    assert r["fast"]["n"] == 2 and r["slow"]["n"] == 2
    assert r["fast"]["median_sessions"] < r["slow"]["median_sessions"]
