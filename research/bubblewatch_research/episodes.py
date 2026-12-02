"""Port of src/analytics/episodes.ts detectEpisodes (confirmed episodes only).

Peak-to-recovery rule: running peak of closes (latest of equal highs); an episode is
confirmed at the first close <= 80% of the peak; the peak is frozen until the first
close >= peak (recovery); scanning restarts at the recovery session.
"""

from __future__ import annotations

from dataclasses import dataclass

CONFIRM_LOSS = 0.2


@dataclass(frozen=True)
class Episode:
    series_id: str
    peak_i: int
    confirm_i: int
    low_i: int
    recovery_i: int | None  # None = still open at the data end (right-censored)
    end_i: int  # recovery or last observation
    peak_date: str
    peak_close: float
    low_close: float

    @property
    def id(self) -> str:
        return f"{self.series_id}:{self.peak_date}"

    @property
    def recovered(self) -> bool:
        return self.recovery_i is not None

    @property
    def peak_to_low_loss(self) -> float:
        return 1 - self.low_close / self.peak_close


def detect_episodes(series_id: str, dates: list[str], closes: list[float]) -> list[Episode]:
    episodes: list[Episode] = []
    if not closes:
        return episodes
    peak = 0
    in_episode = False
    confirm = low = 0

    def make(recovery: int | None) -> Episode:
        end = recovery if recovery is not None else len(closes) - 1
        return Episode(series_id, peak, confirm, low, recovery, end, dates[peak], closes[peak], closes[low])

    for i in range(1, len(closes)):
        c = closes[i]
        p = closes[peak]
        if not in_episode:
            if c >= p:
                peak = i
            elif c <= (1 - CONFIRM_LOSS) * p:
                in_episode, confirm, low = True, i, i
        else:
            if c >= p:
                episodes.append(make(i))
                in_episode = False
                peak = i
            elif c < closes[low]:
                low = i
    if in_episode:
        episodes.append(make(None))
    return episodes
