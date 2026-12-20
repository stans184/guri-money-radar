"""개인 PC 선택형 심화 분석 전용 수집기 (공개 CI에서는 실행하지 않는다).

- breadth_ivv: iShares IVV 보유 종목(현금·선물 제외) + Yahoo Finance 종가로 200일선 위 비율 근사
- yahoo_ratio: 두 종목 종가 비율 (예: SOXX/SPY 반도체 상대 강도)

pandas·yfinance 는 `uv sync --extra local` 로만 설치되며, 이 모듈은 필요할 때만 import 한다.
산출 수치는 local_state/ 에만 저장되고 공개 JSON·공개 저장소로 나가지 않는다.
"""

from __future__ import annotations

import csv
import io
import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta

import httpx

from .. import compute
from ..versions import IncomingObservation
from .fred import USER_AGENT

IVV_HOLDINGS_CSV = (
    "https://www.ishares.com/us/products/239726/ishares-core-sp-500-etf/1467271812596.ajax"
    "?fileType=csv&fileName=IVV_holdings&dataType=fund"
)
# 보유 내역 표기 → Yahoo 티커
TICKER_FIX = {"BRKB": "BRK-B", "BFB": "BF-B", "BF.B": "BF-B", "BRK.B": "BRK-B"}


@dataclass
class Holding:
    ticker: str
    name: str
    asset_class: str
    weight: float | None


def parse_ivv_holdings(text: str) -> list[Holding]:
    """iShares 보유 내역 CSV 파싱. 머리말 행을 건너뛰고 'Ticker' 헤더부터 읽는다. 주식(Equity)만 남긴다."""
    lines = text.splitlines()
    start = next((i for i, l in enumerate(lines) if l.startswith("Ticker,") or l.startswith('"Ticker"')), None)
    if start is None:
        raise ValueError("IVV holdings header not found")
    reader = csv.DictReader(io.StringIO("\n".join(lines[start:])))
    out: list[Holding] = []
    for row in reader:
        ticker = (row.get("Ticker") or "").strip().strip('"')
        asset = (row.get("Asset Class") or "").strip()
        if not ticker or ticker == "-" or asset != "Equity":
            continue  # 현금·선물·통화 제외
        try:
            w = float((row.get("Weight (%)") or "").replace(",", ""))
        except ValueError:
            w = None
        out.append(Holding(TICKER_FIX.get(ticker, ticker.replace(".", "-")), (row.get("Name") or "").strip(), asset, w))
    if len(out) < 400:
        raise ValueError(f"too few equity holdings parsed ({len(out)}) — file format may have changed")
    return out


def fetch_ivv_holdings(client: httpx.Client) -> list[Holding]:
    r = client.get(IVV_HOLDINGS_CSV, timeout=60.0)
    r.raise_for_status()
    return parse_ivv_holdings(r.text)


def _closes(tickers: list[str], start: date) -> "dict[str, list[tuple[str, float]]]":
    import yfinance as yf  # local extra

    data = yf.download(tickers, start=start.isoformat(), auto_adjust=False, progress=False, group_by="ticker", threads=True)
    out: dict[str, list[tuple[str, float]]] = {}
    for t in tickers:
        try:
            s = data[t]["Close"] if len(tickers) > 1 else data["Close"]
        except KeyError:
            out[t] = []
            continue
        out[t] = [(idx.date().isoformat(), float(v)) for idx, v in s.items() if v is not None and math.isfinite(float(v))]
    return out


def breadth_on(closes: dict[str, list[tuple[str, float]]], day: str, window: int) -> compute.BreadthResult:
    """day 이하 종가만 사용 (당일 포함 SMA).

    당일(day) 종가가 없거나 유효 window 일이 부족한 종목은 관측 불가로 집계해 coverage_ratio 에 반영한다.
    """
    series: dict[str, list[float]] = {}
    for t, rows in closes.items():
        upto = [(d, v) for d, v in rows if d <= day]
        series[t] = [v for _, v in upto] if (upto and upto[-1][0] == day) else []
    return compute.breadth(series, window)


def fetch_breadth_ivv(now: datetime, window: int = 200) -> tuple[list[IncomingObservation], list[IncomingObservation]]:
    """오늘 보유 종목 기준 최근 거래일의 (상회 비율, 관측 가능 비율). 과거 구성은 재현하지 않는다."""
    with httpx.Client(headers={"User-Agent": USER_AGENT}, follow_redirects=True) as client:
        holdings = fetch_ivv_holdings(client)
    tickers = [h.ticker for h in holdings]
    closes = _closes(tickers, (now - timedelta(days=int(window * 1.6) + 30)).date())
    last_days = sorted({rows[-1][0] for rows in closes.values() if rows})
    if not last_days:
        raise ValueError("no prices downloaded")
    day = last_days[-1]
    b = breadth_on(closes, day, window)
    if b.above_ratio is None or b.coverage_ratio is None:
        raise ValueError("breadth not computable")
    return (
        [IncomingObservation(observation_date=day, value=b.above_ratio)],
        [IncomingObservation(observation_date=day, value=b.coverage_ratio)],
    )


def ratio_series(a: list[tuple[str, float]], b: list[tuple[str, float]]) -> list[tuple[str, float]]:
    """같은 날짜 종가끼리만 나눈다 (대체값·보간 없음)."""
    bm = dict(b)
    return [(d, round(v / bm[d], 6)) for d, v in a if d in bm and bm[d] != 0]


def fetch_yahoo_ratio(tickers: list[str], start: date) -> list[IncomingObservation]:
    closes = _closes(tickers, start)
    pts = ratio_series(closes[tickers[0]], closes[tickers[1]])
    if not pts:
        raise ValueError("no overlapping closes")
    return [IncomingObservation(observation_date=d, value=v) for d, v in pts]
