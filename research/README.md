# BubbleWatch statistical research (Python)

A Python companion to the TypeScript app. It answers three questions the app's deterministic engine raises, with standard statistics on the **same** data snapshot and the **same** curated events. Full analysis with code, outputs and figures: [`research.ipynb`](research.ipynb).

Everything here describes **history**. Nothing is a forecast or investment advice.

## Findings (data through 2026-11-27)

| Question | Method | Result | Confidence |
|---|---|---|---|
| How long does recovery take once a −20% decline is confirmed? | Kaplan–Meier, right-censored open episodes (NASDAQ + Nikkei, n = 25, 1 censored) | Median **269 sessions** (95% CI 89–498); 46% recovered within 250 sessions, 71% within 500, 83% within 1,250 | moderate |
| Do fast declines recover faster? | Log-rank test; split by sessions from peak to −20% (known at confirmation) | Median 185 vs 484 sessions | **not significant** (p = 0.15) |
| Does the app's similarity score pick better analogues? | Walk-forward: score on sessions 0..h, outcome = gap over the next 60 sessions; Spearman ρ, bootstrap CI, sign test | Mean ρ = 0.23 (h = 20, CI −0.00 to 0.45) and 0.19 (h = 60, CI −0.04 to 0.42); top-1 beats the median 12/18 and 10/15 | **weak, not reliable** |
| Do Fed/BOJ announcements move markets consistently? | Event study, constant-mean model, CAR [−1,+1], [0,+5], [0,+20], by easing/tightening | No group mean significant at 5%; largest moves are crisis days (2020-03 cuts: −7% to −18% over [0,+5]) | small n, crisis confounding |

![Survival](figures/survival.png)
![Similarity validation](figures/similarity_validation.png)
![Event study](figures/event_study.png)

## Method choices that matter

- **Time origin = confirmation, covariate known at the origin.** Survival time starts when the −20% is confirmed; episodes are split by decline speed (known then), not by final depth (known only at the end, which would bias the comparison).
- **No look-ahead in the walk-forward test.** Candidates are used only if their whole window (peak + h + 60 sessions) ends before the target's peak; scores use sessions 0..h only.
- **Ties are not wins.** An earlier version counted ties (top-1 analogue = median candidate) as wins in the sign test and reported p = 0.048; dropping ties, as the test requires, gives p = 0.15. The finding was corrected, not tuned.
- **Small-sample intervals.** Event-study CIs are t-based; a percentile bootstrap with n = 6 was too narrow (it excluded 0 while the t-test gave p = 0.055) and is reported only for n ≥ 10.
- **Association, not causation.** Easing announcements cluster inside crises (2001, 2008, 2020), so event windows measure the crisis as much as the decision.

## Consistency with the app

`bubblewatch_research/episodes.py` and `similarity.py` are ports of `src/analytics/episodes.ts` and `compare.ts`. `tests/test_parity.py` checks them against the app's golden values (episode counts for all three indices, NASDAQ 2000 low 2002-10-09 and recovery 2015-04-23, similarity scores to 1e-9) and checks that `../data` matches `src/data/snapshot.json`.

## Run it

From `app/` (data must be present: `npm run fetch-data`):

```bash
python -m venv research/.venv
research/.venv/Scripts/python -m pip install -r research/requirements.txt   # Windows; use bin/ on macOS/Linux
cd research
.venv/Scripts/python -m pytest -q                                               # 20 tests
.venv/Scripts/python -m ipykernel install --sys-prefix --name bubblewatch-research
JUPYTER_PATH=.venv/share/jupyter .venv/Scripts/python -m jupyter nbconvert --to notebook --execute --inplace \
  --ExecutePreprocessor.kernel_name=bubblewatch-research research.ipynb
```

## Layout

```
research/
├── bubblewatch_research/
│   ├── data.py          load the snapshot (no download, no filling) and events.json
│   ├── episodes.py      port of the app's peak-to-recovery detection
│   ├── similarity.py    port of the app's price-similarity score
│   ├── survival.py      Kaplan–Meier, log-rank
│   ├── validation.py    walk-forward test of the similarity score
│   └── event_study.py   CARs around Fed/BOJ announcements
├── tests/               pytest: parity with the app, hand-computed KM, look-ahead and tie rules
├── research.ipynb       the analysis (executed)
└── figures/             charts written by the notebook
```

## Limits

Few episodes (25) and events (12); nested bear markets are merged by the peak-to-recovery rule; daily price index, not total return; event dates are date-only; FRED data can be revised; S&P 500 history on FRED is ~10 years, so it is excluded from the survival and validation samples.
