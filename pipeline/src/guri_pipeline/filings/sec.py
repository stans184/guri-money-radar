"""SEC EDGAR Company Facts (XBRL) 추출.

- 현금 PP&E 지출(PaymentsToAcquirePropertyPlantAndEquipment)과 회사 정의 CAPEX(리스 포함 등)를 분리한다.
- 현금흐름표 10-Q 값은 회계연도 누적(YTD)이므로 직전 누적을 차감해 분기 단독 값으로 만든다.
- 재고(InventoryNet)는 시점 잔액, 매출원가는 기간 흐름 — DIO 는 compute.dio 규칙을 따른다.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import date, timedelta

import httpx

from .. import compute

COMPANY_FACTS = "https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:0>10}.json"
CIKS = {"MSFT": "0000789019", "GOOGL": "0001652044", "AMZN": "0001018724", "META": "0001326801", "NVDA": "0001045810", "MU": "0000723125"}
CAPEX_CASH = "PaymentsToAcquirePropertyPlantAndEquipment"
INVENTORY = "InventoryNet"
COGS_TAGS = ("CostOfGoodsAndServicesSold", "CostOfRevenue")


def user_agent() -> str:
    ua = os.environ.get("SEC_USER_AGENT", "").strip()
    if not ua or "@" not in ua:
        raise RuntimeError("SEC_USER_AGENT must be set in local .env as 'Name contact@example.com' (SEC fair access policy)")
    return ua


def fetch_company_facts(cik: str) -> dict:
    with httpx.Client(headers={"User-Agent": user_agent(), "Accept-Encoding": "gzip, deflate"}, timeout=60.0) as c:
        r = c.get(COMPANY_FACTS.format(cik=cik.lstrip("0") or "0"))
        r.raise_for_status()
        return r.json()


@dataclass(frozen=True)
class Fact:
    tag: str
    start: date | None
    end: date
    value: float
    fy: int | None
    fp: str | None
    form: str
    filed: date

    @property
    def days(self) -> int | None:
        return (self.end - self.start).days + 1 if self.start else None


def facts(doc: dict, tag: str, unit: str = "USD") -> list[Fact]:
    node = doc.get("facts", {}).get("us-gaap", {}).get(tag, {}).get("units", {}).get(unit, [])
    out = []
    for f in node:
        if f.get("form") not in ("10-Q", "10-K"):
            continue
        out.append(
            Fact(
                tag,
                date.fromisoformat(f["start"]) if f.get("start") else None,
                date.fromisoformat(f["end"]),
                float(f["val"]),
                f.get("fy"),
                f.get("fp"),
                f["form"],
                date.fromisoformat(f["filed"]),
            )
        )
    # 같은 기간이 여러 번 보고되면 최초 보고(당시 알 수 있던 값)를 우선
    first: dict[tuple, Fact] = {}
    for f in sorted(out, key=lambda x: x.filed):
        first.setdefault((f.start, f.end), f)
    return sorted(first.values(), key=lambda x: (x.end, x.days or 0))


def quarterly_flows(flow: list[Fact]) -> list[dict]:
    """YTD 누적 흐름 → 분기 단독. 같은 회계연도 시작일을 공유하는 누적값끼리 차감한다."""
    by_start: dict[date, list[Fact]] = {}
    for f in flow:
        if f.start is None:
            continue
        by_start.setdefault(f.start, []).append(f)
    out = []
    for start, items in by_start.items():
        items.sort(key=lambda x: x.end)
        prev = None
        for q, f in enumerate(items, start=1):
            if f.days is None or f.days > 380:
                continue
            q_start = (prev.end + timedelta(days=1)) if prev else start
            days = (f.end - q_start).days + 1
            if not 70 <= days <= 115:
                # 누적값 사이에 한 분기 이상 빠졌으면 차액을 분기 값으로 쓰지 않는다.
                if days > 115:
                    prev = f
                continue
            single = compute.quarter_cogs_from_cumulative(f.value, prev.value if prev else None, 1 if prev is None else q)
            out.append({"start": q_start.isoformat(), "end": f.end.isoformat(), "value": single, "cumulative": f.value, "basis_note": "YTD-differenced" if prev else "as reported"})
            prev = f
    # 같은 분기 말에 직접 보고된 3개월 값과 차감 값이 모두 있으면 직접 보고값을 우선
    best: dict[str, dict] = {}
    for row in out:
        cur = best.get(row["end"])
        if cur is None or (cur["basis_note"] != "as reported" and row["basis_note"] == "as reported"):
            best[row["end"]] = row
    return sorted(best.values(), key=lambda x: x["end"])


def dio_series(inventory: list[Fact], cogs_quarters: list[dict]) -> list[dict]:
    inv = {f.end.isoformat(): f.value for f in inventory if f.start is None}
    ends = sorted(inv)
    out = []
    for q in cogs_quarters:
        end = q["end"]
        if end not in inv:
            continue
        i = ends.index(end)
        if i == 0:
            continue
        begin = ends[i - 1]
        if q.get("start") and date.fromisoformat(q["start"]) != date.fromisoformat(begin) + timedelta(days=1):
            continue
        days = (date.fromisoformat(end) - date.fromisoformat(begin)).days
        if not (70 <= days <= 115):
            continue  # 직전 분기 재고가 누락된 경우 반기·연간 일수를 분기 원가에 곱하지 않는다
        val = compute.dio(inv[begin], inv[end], q["value"], days)
        out.append({"end": end, "dio": val, "inventory_begin": inv[begin], "inventory_end": inv[end], "quarter_cogs": q["value"], "days": days, "scope": "consolidated"})
    return out


def capex_view(doc: dict) -> dict:
    cash = quarterly_flows(facts(doc, CAPEX_CASH))
    return {
        "cash_ppe_quarterly": cash,
        "basis": "cash_ppe",
        "notice": "현금 PP&E 지출이며 회사가 발표하는 리스 포함 CAPEX·가이던스와 기준이 다르다. 기준이 같을 때만 달성률을 계산한다.",
    }
