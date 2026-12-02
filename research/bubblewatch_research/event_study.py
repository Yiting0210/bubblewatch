"""Event study of the 12 curated Fed/BOJ announcements (constant-mean model).

Event session t0 = first trading session on/after the announcement date (date-only;
whether an announcement came after the close is unknown - a stated approximation).
Estimation window [t0-260, t0-21]: mean mu and std sigma of daily simple returns.
CAR over [a, b] = sum of (r_t - mu), r_t = close_t / close_{t-1} - 1.
Per-event t = CAR / (sigma * sqrt(L)). Cross-section: mean CAR, one-sample t-test and a
bootstrap CI, reported only when n >= 3.

These are associations around announcements, not causal effects: most easing
decisions came during crises (2001, 2008, 2020), so the windows also contain the crisis.
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

from .data import load_events, load_series
from .validation import bootstrap_mean_ci

WINDOWS = {"[-1,+1]": (-1, 1), "[0,+5]": (0, 5), "[0,+20]": (0, 20)}
ESTIMATION = (-260, -21)

# Policy direction, read from each event's own title/description (research-only label).
DIRECTION = {
    "fed-2001-01-03": "easing",
    "fed-2008-09-14": "easing",
    "fed-2008-12-16": "easing",
    "boj-2013-04-04": "easing",
    "boj-2016-01-29": "easing",
    "fed-2020-03-03": "easing",
    "fed-2020-03-15": "easing",
    "fed-2022-03-16": "tightening",
    "boj-2024-03-19": "tightening",
    "boj-2024-07-31": "tightening",
    "fed-2024-09-18": "easing",
    "boj-2025-01-24": "tightening",
}


def car(dates: list[str], closes: np.ndarray, event_date: str, window: tuple[int, int]) -> dict | None:
    """CAR and t-stat for one event and window; None if data does not cover it."""
    t0 = int(np.searchsorted(np.array(dates), event_date, side="left"))
    a, b = window
    e0, e1 = t0 + ESTIMATION[0], t0 + ESTIMATION[1]
    if e0 < 1 or t0 + b >= len(closes) or t0 >= len(closes):
        return None
    returns = closes[1:] / closes[:-1] - 1  # returns[i-1] is the return of session i
    est = returns[e0 - 1 : e1]  # sessions e0..e1
    mu, sigma = est.mean(), est.std(ddof=1)
    win = returns[t0 + a - 1 : t0 + b]  # sessions t0+a .. t0+b
    value = float((win - mu).sum())
    return {"event_session": dates[t0], "car": value, "t": value / (sigma * np.sqrt(len(win)))}


def per_event_table() -> pd.DataFrame:
    rows = []
    for ev in load_events():
        for sid in ev["relatedMarkets"]:
            df = load_series(sid)
            dates, closes = df.date.tolist(), df.close.to_numpy()
            for name, w in WINDOWS.items():
                r = car(dates, closes, ev["eventDate"], w)
                if r is None:
                    continue
                rows.append({"event": ev["id"], "direction": DIRECTION[ev["id"]], "region": ev["region"], "market": sid, "window": name, **r})
    return pd.DataFrame(rows)


def cross_section(table: pd.DataFrame, min_n: int = 3, min_n_bootstrap: int = 10) -> pd.DataFrame:
    """Mean CAR by market x direction x window: t-test p and t-based 95% CI (n >= min_n).

    A percentile bootstrap CI is added only for n >= min_n_bootstrap: with a handful of
    events it is too narrow (seen here: n=6 gave a bootstrap CI excluding 0 while t p=0.055).
    """
    rows = []
    for (market, direction, window), g in table.groupby(["market", "direction", "window"]):
        v = g["car"].to_numpy()
        row = {"market": market, "direction": direction, "window": window, "n": len(v), "mean_car": float(v.mean())}
        if len(v) >= min_n:
            row["t_test_p"] = float(stats.ttest_1samp(v, 0.0).pvalue)
            half = stats.t.ppf(0.975, len(v) - 1) * v.std(ddof=1) / np.sqrt(len(v))
            row["ci_95_low"], row["ci_95_high"] = float(v.mean() - half), float(v.mean() + half)
        if len(v) >= min_n_bootstrap:
            row["boot_ci_95_low"], row["boot_ci_95_high"] = bootstrap_mean_ci(v)
        rows.append(row)
    return pd.DataFrame(rows)
