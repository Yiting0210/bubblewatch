"""Port of src/analytics/compare.ts priceSimilarity, for an explicit horizon H.

D = 0.5*d1 + 0.3*d2 + 0.2*d3 on offsets 0..H; score = 100*max(0, 1-D).
Eligibility as in the app: candidate peak before the target peak, and the candidate's
compared window (peak..peak+H) ends before the target peak (review fix P1 #9).
"""

from __future__ import annotations

from .episodes import Episode

WEIGHTS = (0.5, 0.3, 0.2)


def price_similarity(closes: list[float], target: Episode, cand: Episode, horizon: int) -> float | None:
    """Score in [0, 100], or None when the candidate is not eligible."""
    if cand.peak_i >= target.peak_i or cand.peak_i + horizon >= target.peak_i:
        return None
    if target.peak_i + horizon >= len(closes):
        return None
    tp, cp = closes[target.peak_i], closes[cand.peak_i]
    sum_abs, t_min, c_min = 0.0, float("inf"), float("inf")
    for k in range(horizon + 1):
        t = closes[target.peak_i + k] / tp
        c = closes[cand.peak_i + k] / cp
        sum_abs += abs(100 * t - 100 * c)
        t_min, c_min = min(t_min, t), min(c_min, c)
    d1 = sum_abs / (horizon + 1) / 100
    d2 = abs((1 - t_min) - (1 - c_min))
    d3 = abs(closes[target.peak_i + horizon] / tp - closes[cand.peak_i + horizon] / cp)
    distance = WEIGHTS[0] * d1 + WEIGHTS[1] * d2 + WEIGHTS[2] * d3
    return 100 * max(0.0, 1 - distance)
