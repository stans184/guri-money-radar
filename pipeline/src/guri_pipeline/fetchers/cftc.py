"""CFTC 투자자별 포지션 보고서(Commitments of Traders) 수집기.

- 공개 Socrata API(publicreporting.cftc.gov). 미 연방정부 저작물로 출처 표기 후 공개한다.
- TFF(Traders in Financial Futures) 선물+옵션 결합 보고서 `yw9f-hn96` 사용.
- 매주 화요일 기준 포지션이 보통 금요일 15:30(미 동부)에 발표된다. 공휴일·정부 셧다운 시 지연.
- 한 번의 요청으로 같은 계약의 여러 측정값(순포지션·미결제약정)을 함께 받는다.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import httpx

from ..versions import IncomingObservation
from .fred import FetchError, _get

SOCRATA = "https://publicreporting.cftc.gov/resource/{dataset}.json"
FIELDS = (
    "report_date_as_yyyy_mm_dd",
    "open_interest_all",
    "asset_mgr_positions_long",
    "asset_mgr_positions_short",
    "lev_money_positions_long",
    "lev_money_positions_short",
    "dealer_positions_long_all",
    "dealer_positions_short_all",
)
MEASURES = {
    "open_interest": lambda r: r["open_interest_all"],
    "asset_mgr_net": lambda r: r["asset_mgr_positions_long"] - r["asset_mgr_positions_short"],
    "lev_money_net": lambda r: r["lev_money_positions_long"] - r["lev_money_positions_short"],
    "dealer_net": lambda r: r["dealer_positions_long_all"] - r["dealer_positions_short_all"],
}


@dataclass(frozen=True)
class CotRow:
    report_date: str
    values: dict[str, float]


def parse_rows(rows: list[dict]) -> list[CotRow]:
    out: dict[str, CotRow] = {}
    for r in rows:
        d = str(r.get("report_date_as_yyyy_mm_dd", ""))[:10]
        if len(d) != 10:
            continue
        vals: dict[str, float] = {}
        for f in FIELDS[1:]:
            raw = r.get(f)
            if raw in (None, ""):
                break
            v = float(raw)
            if not math.isfinite(v) or v < 0:
                raise FetchError(f"CFTC {d}: invalid {f}={raw}")
            vals[f] = v
        else:
            out[d] = CotRow(d, vals)
    rows_sorted = [out[k] for k in sorted(out)]
    if not rows_sorted:
        raise FetchError("CFTC: no rows")
    return rows_sorted


def measure_series(rows: list[CotRow], measure: str) -> list[IncomingObservation]:
    if measure not in MEASURES:
        raise FetchError(f"unknown CFTC measure {measure}")
    fn = MEASURES[measure]
    return [IncomingObservation(observation_date=r.report_date, value=float(fn(r.values))) for r in rows]


def fetch_contract(client: httpx.Client, dataset: str, contract_code: str, start: str) -> list[CotRow]:
    params = {
        "cftc_contract_market_code": contract_code,
        "$select": ",".join(FIELDS),
        "$where": f"report_date_as_yyyy_mm_dd >= '{start}T00:00:00.000'",
        "$order": "report_date_as_yyyy_mm_dd",
        "$limit": 5000,
    }
    if not contract_code.isalnum() or not dataset.replace("-", "").isalnum():
        raise FetchError("invalid CFTC dataset or contract code")
    data = _get(client, SOCRATA.format(dataset=dataset), params).json()
    if not isinstance(data, list):
        raise FetchError(f"CFTC unexpected response: {str(data)[:200]}")
    if len(data) >= 5000:
        raise FetchError("CFTC response reached $limit (possible truncation)")
    return parse_rows(data)
