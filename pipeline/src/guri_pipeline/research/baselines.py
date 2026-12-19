"""비교 대상(Baseline) 신호 (SPECSHEET §8.3): 무조건, 200일선 단독, 신용 지표 단독, 복합 규칙.

같은 기간·같은 지수·같은 정보 시점에서 비교하고 공통 기간과 독립 사건 수를 함께 보고한다.
"""

from __future__ import annotations

from typing import Sequence


def unconditional(n: int) -> list[bool]:
    return [True] * n


def below_sma(closes: Sequence[float], window: int = 200) -> list[bool | None]:
    """당일 포함 SMA 아래면 True. 이력이 부족하면 None (판정 불가, 공통 기간에서 제외)."""
    out: list[bool | None] = []
    s = 0.0
    for i, c in enumerate(closes):
        s += c
        if i >= window:
            s -= closes[i - window]
        out.append(None if i + 1 < window else c < s / window)
    return out


def credit_widening(spreads: Sequence[float | None], lookback: int = 63, threshold_bp: float = 100.0) -> list[bool | None]:
    """신용 스프레드(%)가 lookback 거래일 전 대비 threshold_bp 이상 확대."""
    out: list[bool | None] = []
    for i, v in enumerate(spreads):
        if i < lookback or v is None or spreads[i - lookback] is None:
            out.append(None)
        else:
            out.append((v - spreads[i - lookback]) * 100 >= threshold_bp)
    return out


def composite(*signals: Sequence[bool | None]) -> list[bool | None]:
    """모든 구성 신호가 판정 가능할 때만 AND."""
    out: list[bool | None] = []
    for vals in zip(*signals):
        out.append(None if any(v is None for v in vals) else all(vals))
    return out


def common_period(*signals: Sequence[bool | None]) -> tuple[int, int] | None:
    """모든 신호가 판정 가능한 첫 인덱스~끝."""
    n = min(len(s) for s in signals)
    start = next((i for i in range(n) if all(s[i] is not None for s in signals)), None)
    return (start, n - 1) if start is not None else None
