"""Walk-forward check of the price-similarity metric: does a higher score pick
historical analogues whose NEXT path really is closer to what happened?

For every target episode T and decision horizon h (sessions after T's peak):
  1. Rank earlier candidates C with the app's score on offsets 0..h only.
     A candidate is used only if its whole window (peak..peak+h+k) ends before T's
     peak, so nothing about the candidate comes from T's own period.
  2. Outcome: after the decision point, rebase both paths to 100 at offset h and
     measure the mean absolute gap over the next k sessions (percentage points).
  3. Spearman rho between score and -gap: rho > 0 means the metric is useful.
Targets are episodes that were later confirmed as bear markets: the evaluation is
conditional on that (a known selection effect, stated in the findings).
"""

from __future__ import annotations

import numpy as np
import pandas as pd
from scipy import stats

from .data import load_series
from .episodes import detect_episodes
from .similarity import price_similarity


def outcome_gap(closes: list[float], target_peak: int, cand_peak: int, h: int, k: int) -> float:
    t0, c0 = closes[target_peak + h], closes[cand_peak + h]
    gaps = [abs(100 * closes[target_peak + h + j] / t0 - 100 * closes[cand_peak + h + j] / c0) for j in range(1, k + 1)]
    return float(np.mean(gaps))


def walk_forward(series_ids: list[str], h: int, k: int = 60, min_candidates: int = 3) -> pd.DataFrame:
    """One row per target: n candidates, Spearman rho, top-1 gap, median gap."""
    rows = []
    for sid in series_ids:
        df = load_series(sid)
        closes = df.close.tolist()
        eps = detect_episodes(sid, df.date.tolist(), closes)
        for t in eps:
            if t.peak_i + h + k >= len(closes):
                continue
            scored = []
            for c in eps:
                if c.peak_i + h + k >= t.peak_i:  # candidate window must end before the target's peak
                    continue
                s = price_similarity(closes, t, c, h)
                if s is not None:
                    scored.append((s, outcome_gap(closes, t.peak_i, c.peak_i, h, k)))
            if len(scored) < min_candidates:
                continue
            scores, gaps = map(np.array, zip(*scored))
            rho = stats.spearmanr(scores, -gaps).statistic
            rows.append(
                {
                    "series": sid,
                    "target": t.peak_date,
                    "n_candidates": len(scored),
                    "spearman_rho": float(rho),
                    "top1_gap": float(gaps[np.argmax(scores)]),
                    "median_gap": float(np.median(gaps)),
                }
            )
    return pd.DataFrame(rows)


def bootstrap_mean_ci(values: np.ndarray, n_boot: int = 10_000, seed: int = 7, level: float = 0.95) -> tuple[float, float]:
    rng = np.random.default_rng(seed)
    means = rng.choice(values, size=(n_boot, len(values)), replace=True).mean(axis=1)
    lo, hi = np.quantile(means, [(1 - level) / 2, 1 - (1 - level) / 2])
    return float(lo), float(hi)


def summarize(results: pd.DataFrame) -> dict:
    """Mean rho with bootstrap CI over targets; sign test: does the top-1 analogue beat the median candidate?

    Ties (top-1 IS the median candidate, common with 3 candidates) are dropped from the
    sign test, as is standard; counting them as wins would inflate the hit rate.
    """
    rho = results["spearman_rho"].dropna().to_numpy()
    wins = int((results["top1_gap"] < results["median_gap"]).sum())
    losses = int((results["top1_gap"] > results["median_gap"]).sum())
    return {
        "targets": len(results),
        "mean_rho": float(rho.mean()),
        "mean_rho_ci_95": bootstrap_mean_ci(rho),
        "top1_wins": wins,
        "top1_losses": losses,
        "ties": len(results) - wins - losses,
        "sign_test_p": float(stats.binomtest(wins, wins + losses, 0.5, alternative="greater").pvalue),
    }
