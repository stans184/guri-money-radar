"""관세청 품목별 수출입실적(GW) OpenAPI — data.go.kr (키 필요: DATA_GO_KR_KEY).

보도자료(산업통상부 ICT 동향)의 '반도체' 품목 정의와 HS 8542 / 854232 통관 자료는 범위가 달라
서로 다른 지표 ID로 저장하며 섞거나 합산하지 않는다 (SPECSHEET §5.3 ⑦).
월중 구간(1~10일, 1~20일) 잠정치는 이 API가 아니라 curated 파일로 별도 보존한다.
"""

from __future__ import annotations

import xml.etree.ElementTree as ET
from dataclasses import dataclass

import httpx

from ..versions import IncomingObservation
from .fred import USER_AGENT

ENDPOINT = "https://apis.data.go.kr/1220000/Itemtrade/getItemtradeList"


@dataclass
class TradeRow:
    period: str  # YYYY-MM
    hs_code: str
    export_usd: float
    import_usd: float | None


def _num(text: str | None) -> float | None:
    if text is None or not text.strip():
        return None
    try:
        return float(text.replace(",", ""))
    except ValueError:
        return None


def parse_itemtrade_xml(xml_text: str, hs_prefix: str) -> list[TradeRow]:
    """응답 XML 의 item 목록을 파싱. 'year' 는 'YYYY.MM' 형식이며 '총계' 행은 제외한다."""
    root = ET.fromstring(xml_text)
    code = root.findtext(".//resultCode")
    if code not in (None, "00"):
        raise ValueError(f"data.go.kr error {code}: {root.findtext('.//resultMsg')}")
    rows: list[TradeRow] = []
    for item in root.iter("item"):
        year = (item.findtext("year") or "").strip()
        hs = (item.findtext("hsCd") or "").strip()
        if not year or "." not in year or not hs.startswith(hs_prefix):
            continue
        y, m = year.split(".")[:2]
        exp = _num(item.findtext("expDlr"))
        if exp is None:
            continue
        rows.append(TradeRow(f"{y}-{int(m):02d}", hs, exp, _num(item.findtext("impDlr"))))
    return rows


def monthly_export_totals(rows: list[TradeRow], hs_exact: str) -> list[tuple[str, float]]:
    """정확히 hs_exact 코드 행만 월별 합계 (하위 코드 중복 합산 방지). 단위: 억 달러."""
    by: dict[str, float] = {}
    for r in rows:
        if r.hs_code == hs_exact:
            by[r.period] = by.get(r.period, 0.0) + r.export_usd
    return [(p, round(v / 1e8, 2)) for p, v in sorted(by.items())]


def year_windows(start_ym: str, end_ym: str) -> list[tuple[str, str]]:
    """조회 기간을 1년 이하 구간으로 나눈다 (API 조회 범위 제한)."""
    sy, sm = map(int, start_ym.split("-"))
    ey, em = map(int, end_ym.split("-"))
    out = []
    y, m = sy, sm
    while (y, m) <= (ey, em):
        ny, nm = (y + 1, m - 1) if m > 1 else (y, 12)
        if (ny, nm) > (ey, em):
            ny, nm = ey, em
        out.append((f"{y}{m:02d}", f"{ny}{nm:02d}"))
        y, m = (ny, nm + 1) if nm < 12 else (ny + 1, 1)
    return out


def fetch_hs_exports(api_key: str, hs: str, start_ym: str, end_ym: str) -> list[IncomingObservation]:
    rows: list[TradeRow] = []
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=60.0) as client:
        for a, b in year_windows(start_ym, end_ym):
            r = client.get(ENDPOINT, params={"serviceKey": api_key, "strtYymm": a, "endYymm": b, "hsSgn": hs})
            r.raise_for_status()
            rows.extend(parse_itemtrade_xml(r.text, hs))
    out = []
    for period, value in monthly_export_totals(rows, hs):
        out.append(IncomingObservation(observation_date=f"{period}-01", period_start=f"{period}-01", value=value))
    return out
