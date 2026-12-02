"""Time-to-recovery as a survival problem (Kaplan-Meier, log-rank).

Time origin = the CONFIRMATION session (first close <= 80% of the peak): the moment an
observer first knows "this is a bear market". Duration = sessions from confirmation to
recovery (first close >= peak). Open episodes are right-censored at the data end.

The comparison covariate must be known at the time origin, otherwise the groups use
future information (a classic survival-analysis bias). So episodes are split by
DECLINE SPEED = sessions from peak to confirmation (known at confirmation), not by the
final depth (known only at the end).
"""

from __future__ import annotations

import pandas as pd
from lifelines import KaplanMeierFitter
from lifelines.statistics import logrank_test
from lifelines.utils import median_survival_times

from .data import load_series
from .episodes import detect_episodes


def episode_table(series_ids: list[str]) -> pd.DataFrame:
    """One row per confirmed episode: duration from confirmation, event flag, speed."""
    rows = []
    for sid in series_ids:
        df = load_series(sid)
        dates = df.date.tolist()
        for e in detect_episodes(sid, dates, df.close.tolist()):
            rows.append(
                {
                    "series": sid,
                    "peak_date": e.peak_date,
                    "confirm_date": dates[e.confirm_i],
                    "recovery_date": dates[e.recovery_i] if e.recovered else None,
                    "duration": e.end_i - e.confirm_i,
                    "recovered": e.recovered,
                    "sessions_peak_to_confirm": e.confirm_i - e.peak_i,
                    "max_loss": e.peak_to_low_loss,
                }
            )
    return pd.DataFrame(rows)


def kaplan_meier(table: pd.DataFrame, label: str = "all") -> KaplanMeierFitter:
    kmf = KaplanMeierFitter(label=label)
    kmf.fit(table["duration"], event_observed=table["recovered"])
    return kmf


def summary(table: pd.DataFrame, horizons=(250, 500, 1250)) -> dict:
    """Median time to recovery with 95% CI, and P(recovered within h sessions)."""
    kmf = kaplan_meier(table)
    ci = median_survival_times(kmf.confidence_interval_)
    return {
        "n": len(table),
        "recovered": int(table["recovered"].sum()),
        "censored": int((~table["recovered"]).sum()),
        "median_sessions": float(kmf.median_survival_time_),
        "median_ci_95": (float(ci.iloc[0, 0]), float(ci.iloc[0, 1])),
        "p_recovered_within": {h: float(1 - kmf.predict(h)) for h in horizons},
    }


def speed_comparison(table: pd.DataFrame) -> dict:
    """Fast vs slow declines (split at the median sessions from peak to -20%), log-rank test."""
    cut = table["sessions_peak_to_confirm"].median()
    fast = table[table["sessions_peak_to_confirm"] <= cut]
    slow = table[table["sessions_peak_to_confirm"] > cut]
    test = logrank_test(fast["duration"], slow["duration"], fast["recovered"], slow["recovered"])
    return {
        "split_sessions": float(cut),
        "fast": {"n": len(fast), "median_sessions": float(kaplan_meier(fast).median_survival_time_)},
        "slow": {"n": len(slow), "median_sessions": float(kaplan_meier(slow).median_survival_time_)},
        "logrank_p": float(test.p_value),
        "logrank_stat": float(test.test_statistic),
    }
