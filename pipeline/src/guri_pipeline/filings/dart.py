"""OpenDART 단일회사 전체 재무제표 (키 필요: OPENDART_API_KEY).

삼성전자 00126380, SK하이닉스 00164779. 연결(CFS)/별도(OFS)와 사업부 구분을 명시하고,
분기 보고서의 손익 항목은 '당기'(3개월)와 '누적' 열을 구분해 당분기 단독 값을 사용한다.
"""

from __future__ import annotations

import os

import httpx

ENDPOINT = "https://opendart.fss.or.kr/api/fnlttSinglAcntAll.json"
CORPS = {"SAMSUNG": "00126380", "SKHYNIX": "00164779"}
REPORT = {"Q1": "11013", "H1": "11012", "Q3": "11014", "FY": "11011"}
ACCOUNTS = {"inventory": ("재고자산",), "cogs": ("매출원가",), "capex_ppe": ("유형자산의 취득", "유형자산의취득")}


def _num(s: str | None) -> float | None:
    if not s or not s.strip() or s.strip() == "-":
        return None
    return float(s.replace(",", ""))


def fetch_statements(corp_code: str, year: int, report: str, fs_div: str = "CFS") -> list[dict]:
    key = os.environ.get("OPENDART_API_KEY")
    if not key:
        raise RuntimeError("OPENDART_API_KEY not set (local .env)")
    with httpx.Client(timeout=60.0) as c:
        r = c.get(ENDPOINT, params={"crtfc_key": key, "corp_code": corp_code, "bsns_year": str(year), "reprt_code": REPORT[report], "fs_div": fs_div})
        r.raise_for_status()
        data = r.json()
    if data.get("status") != "000":
        raise RuntimeError(f"OpenDART {data.get('status')}: {data.get('message')}")
    return data.get("list", [])


def extract(rows: list[dict], fs_div: str = "CFS", report: str | None = None) -> dict:
    """계정명으로 재고(시점 잔액)·매출원가(당분기 단독 vs 누적)·유형자산 취득(현금흐름, 누적) 추출."""
    out: dict = {"fs_div": fs_div}
    for key, names in ACCOUNTS.items():
        row = next((r for r in rows if (r.get("account_nm") or "").replace(" ", "") in {n.replace(" ", "") for n in names}), None)
        if row is None:
            out[key] = None
            continue
        if key == "inventory":
            out[key] = {"end": _num(row.get("thstrm_amount")), "begin_prev_period_end": _num(row.get("frmtrm_amount"))}
        elif key == "cogs":
            if report == "FY":
                # 사업보고서(11011)의 thstrm_amount 는 연간 누적이며 Q4 단독이 아니다
                out[key] = {
                    "quarter": None,
                    "cumulative": _num(row.get("thstrm_amount")),
                    "note": "사업보고서(FY) 매출원가는 연간 누적입니다. Q4 단독 원가는 Q3 누적을 차감해 산출하세요.",
                }
            elif report == "Q1":
                q1 = _num(row.get("thstrm_amount"))
                out[key] = {"quarter": q1, "cumulative": _num(row.get("thstrm_add_amount")) or q1}
            else:
                # 분기·반기 보고서: thstrm_amount = 당분기(3개월), thstrm_add_amount = 누적
                out[key] = {"quarter": _num(row.get("thstrm_amount")), "cumulative": _num(row.get("thstrm_add_amount"))}
        else:
            out[key] = {"cumulative": _num(row.get("thstrm_amount")), "basis": "cash_ppe"}
    return out
