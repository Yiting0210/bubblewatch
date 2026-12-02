import numpy as np
import pytest

from bubblewatch_research.validation import bootstrap_mean_ci, outcome_gap


def test_outcome_gap_rebases_at_the_decision_point():
    # Both paths double after the decision point -> identical rebased paths -> gap 0,
    # even though their levels before the decision point differ.
    closes = [100, 50, 100] + [100, 80, 160]  # target peak 0 (h=1), candidate peak 3 (h=1)
    assert outcome_gap(closes, target_peak=0, cand_peak=3, h=1, k=1) == pytest.approx(0.0)


def test_outcome_gap_uses_only_the_next_k_sessions():
    closes = [100, 100, 110, 999, 100, 100, 120, 1]
    # target 0..: after h=1 next k=1 -> +10%; candidate at 4: after h=1 next k=1 -> +20%
    assert outcome_gap(closes, 0, 4, h=1, k=1) == pytest.approx(10.0)


def test_sign_test_drops_ties():
    import pandas as pd

    from bubblewatch_research.validation import summarize

    r = pd.DataFrame(
        {
            "spearman_rho": [0.5, 0.5, 0.5],
            "top1_gap": [1.0, 2.0, 3.0],
            "median_gap": [2.0, 2.0, 1.0],  # win, tie, loss
        }
    )
    s = summarize(r)
    assert (s["top1_wins"], s["ties"], s["top1_losses"]) == (1, 1, 1)


def test_bootstrap_ci_is_reproducible_and_brackets_the_mean():
    v = np.array([0.1, 0.2, 0.3, 0.4, 0.5])
    lo, hi = bootstrap_mean_ci(v)
    assert (lo, hi) == bootstrap_mean_ci(v)  # fixed seed
    assert lo <= v.mean() <= hi
