"""순차 시간 분할과 누수 방지 Purging (SPECSHEET §8.5, AC-10).

검증 시작 시점에 결과(label)가 아직 확정되지 않은 학습 표본(결과 구간이 검증 구간에 걸침)은
학습·임계값 조정 표본에서 제외한다. 마지막 평가 구간은 임계값 조정에 쓰지 않는다.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..timeutil import parse_dt


@dataclass(frozen=True)
class Fold:
    train: list[int]
    test: list[int]
    purged: list[int]


def purge(train_idx: list[int], test_start: int, horizon: int) -> tuple[list[int], list[int]]:
    """t + horizon >= test_start 인 학습 표본 제외 (결과가 평가 구간에 걸침)."""
    keep = [i for i in train_idx if i + horizon < test_start]
    dropped = [i for i in train_idx if i + horizon >= test_start]
    return keep, dropped


def sequential_folds(n: int, n_folds: int, horizon: int, min_train: int) -> list[Fold]:
    """과거→미래 확장 창 분할. 각 fold 의 학습 표본은 test 시작 전 결과가 확정된 것만."""
    if n_folds < 1 or n <= min_train:
        return []
    test_len = (n - min_train) // n_folds
    folds = []
    for k in range(n_folds):
        ts = min_train + k * test_len
        te = n if k == n_folds - 1 else ts + test_len
        train, dropped = purge(list(range(ts)), ts, horizon)
        folds.append(Fold(train=train, test=list(range(ts, te)), purged=dropped))
    return folds


@dataclass
class ConditionRecord:
    """분석 전 고른 조건과 결과를 본 뒤 바꾼 조건을 구분해 남긴다."""

    name: str
    spec: dict
    registered_at: str
    pre_registered: bool
    note: str = ""


def tag_conditions(records: list[ConditionRecord], first_result_seen_at: str | None) -> list[dict]:
    out = []
    for r in records:
        post_hoc = first_result_seen_at is not None and parse_dt(r.registered_at) > parse_dt(first_result_seen_at)
        out.append({**r.__dict__, "tag": "post_hoc" if (post_hoc or not r.pre_registered) else "pre_registered"})
    return out
