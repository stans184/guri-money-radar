"""스냅샷 요약·상세 시계열 생성 (decision_at 기준 Point-in-Time).

요약(summary)은 첫 화면에 필요한 최소 JSON, 상세 시계열(series)은 탐색 화면에서 지연 로드한다.
같은 decision_at 으로 다시 생성하면 같은 결과가 나와야 한다 (AC-03).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any

from . import RULE_VERSION, SCHEMA_VERSION, compute, status
from .allowlist import is_publishable, link_only_card
from .fetchers.curated import KrSemisExports, Watchlist, partial_as_of
from .timeutil import iso, iso_kst, iso_utc, parse_dt, snapshot_id_for
from .versions import Observation, VersionStore

SERIES_WINDOW_YEARS = {"daily": 6, "weekly": 15, "monthly": 50, "quarterly": 50}
DETERIORATION_Z = 2.0


@dataclass
class BuildContext:
    catalog: dict
    learning_cases: dict
    store: VersionStore
    mode: str  # public | fixture | local
    kr_semis: KrSemisExports | None = None
    watchlist: Watchlist | None = None
    fetch_results: dict[str, dict] = field(default_factory=dict)
    validation_warnings: list[str] = field(default_factory=list)
    run_id: str | None = None
    scheduled_at: datetime | None = None

    def indicator(self, iid: str) -> dict:
        return next(i for i in self.catalog["indicators"] if i["id"] == iid)

    def visible(self, ind: dict) -> bool:
        """이 빌드에서 수치를 다룰 수 있는 지표인가."""
        if self.mode == "local":
            return True
        return is_publishable(ind)


def _risk_adjusted(z: float | None, risk_direction: str) -> float | None:
    if z is None:
        return None
    if risk_direction == "higher_is_riskier":
        return z
    if risk_direction == "lower_is_riskier":
        return -z
    return None


def _points(obs: list[Observation]) -> list[tuple[date, float]]:
    return [(o.observation_date, o.value) for o in obs]


def _window_start(decision_at: datetime, frequency: str) -> date:
    years = SERIES_WINDOW_YEARS.get(frequency, 50)
    return (decision_at - timedelta(days=round(365.25 * years))).date()


def _next_expected(ctx: BuildContext, ind: dict, last_obs: date | None) -> datetime | None:
    release = ind.get("release", {})
    if release.get("kind") == "manual":
        if ctx.kr_semis and ind["id"] == ctx.kr_semis.monthly.indicator_id:
            return parse_dt(ctx.kr_semis.monthly.next_expected_at)
        if ctx.kr_semis and ind["id"] == ctx.kr_semis.partial.indicator_id:
            return parse_dt(ctx.kr_semis.partial.next_expected_at)
        if ctx.watchlist:
            for it in ctx.watchlist.items:
                if it.indicator_id == ind["id"]:
                    return parse_dt(it.next_expected_at)
        return None
    return status.next_expected_release(release, last_obs)


def _fetch_failed(ctx: BuildContext, iid: str) -> str | None:
    r = ctx.fetch_results.get(iid)
    if r is not None and not r.get("ok", False):
        return r.get("error_kind", "fetch_failed")
    ind = ctx.indicator(iid)
    for dep in ind.get("derived_from", []) if ind.get("fetch", {}).get("kind") == "derived" else []:
        rr = ctx.fetch_results.get(dep)
        if rr is not None and not rr.get("ok", False):
            return f"input_fetch_failed:{dep}"
    return None


def data_card(ctx: BuildContext, ind: dict, decision_at: datetime) -> dict:
    iid = ind["id"]
    freq = ind["frequency"]
    unit, diff_unit = ind["unit"], ind["diff_unit"]
    obs = ctx.store.as_of(iid, decision_at)
    start = _window_start(decision_at, freq)
    obs = [o for o in obs if o.observation_date >= start]
    release = ind.get("release", {})
    card: dict[str, Any] = {
        "id": iid,
        "name": ind["name"],
        "short_name": ind.get("short_name"),
        "topic": ind.get("topic"),
        "phase": ind.get("phase"),
        "frequency": freq,
        "unit": unit,
        "diff_unit": diff_unit,
        "value_decimals": ind.get("value_decimals", 2),
        "risk_direction": ind.get("risk_direction"),
        "measurement_type": ind.get("measurement_type"),
        "publication_policy": ind.get("publication_policy"),
        "card_kind": "data",
    }
    failed = _fetch_failed(ctx, iid)
    if not obs:
        nxt = _next_expected(ctx, ind, None)
        card["state"] = {
            "data_validity": "fetch_failed",
            "schedule_state": status.schedule_state(decision_at, nxt, pending_window_hours=release.get("pending_window_hours", 24), grace_hours=release.get("grace_hours", 36)),
            "reason": failed or ("manual_entry_missing" if release.get("kind") == "manual" else "no_data"),
        }
        card["next_expected_at"] = iso_kst(nxt) if nxt else None
        return card

    last = obs[-1]
    v = last.version
    pts = _points(obs)
    nxt = _next_expected(ctx, ind, last.observation_date)
    sched = status.schedule_state(
        decision_at, nxt, pending_window_hours=release.get("pending_window_hours", 24), grace_hours=release.get("grace_hours", 36)
    )
    validity = "valid"
    reason = None
    if failed:
        validity, reason = "fetch_failed", failed
    elif len(pts) < 2:
        validity, reason = "insufficient_history", "fewer_than_two_observations"

    cmp = compute.comparisons(pts, freq, unit, diff_unit)
    vel = None
    if freq in ("daily", "weekly"):
        vel = compute.velocity(pts, horizon_days=28, window_years=3, unit=unit, diff_unit=diff_unit, horizon_label="28d").to_json()
    pct = compute.percentiles(pts, years=(5, 3), history_window_years=ind.get("history_window_years"))

    history = ctx.store.history_as_of(iid, decision_at)
    recent_cut = last.observation_date - timedelta(days=120)
    revisions = []
    for d in sorted(history, reverse=True):
        if date.fromisoformat(d) < recent_cut:
            break
        vs = history[d]
        if len(vs) > 1:
            revisions.append({"observation_date": d, "versions": [{"value": x.value, "available_at": iso_kst(x.available_dt)} for x in vs]})
        if len(revisions) >= 6:
            break

    card.update(
        {
            "state": {"data_validity": validity, "schedule_state": sched, **({"reason": reason} if reason else {})},
            "period_start": v.period_start,
            "observation_date": v.observation_date,
            "current_value": v.value,
            "released_at": v.released_at,
            "released_at_precision": v.released_at_precision,
            "first_seen_at": v.first_seen_at,
            "scheduled_at": v.scheduled_at,
            "available_at": iso_kst(v.available_dt),
            "next_expected_at": iso_kst(nxt) if nxt else None,
            "vintage_id": v.vintage_id,
            "backfill": v.backfill,
            "comparisons": {k: c.to_json(diff_unit) for k, c in cmp.items()},
            "percentiles": pct,
            "velocity": vel,
            "recent": [[o.date_str, o.value] for o in obs[-30:]],
            "revisions_recent": revisions,
        }
    )
    if ind.get("fetch", {}).get("kind") == "derived":
        card["derived"] = {
            "formula_spec": ind.get("formula_spec"),
            "inputs": ind.get("derived_from", []),
            "inputs_available_at": v.inputs_available_at,
            "derived_published_at": v.derived_published_at,
            "available_at_rule": "max(max(inputs.available_at), derived_published_at)",
        }
    return card


def partial_card(ctx: BuildContext, ind: dict, decision_at: datetime) -> dict:
    assert ctx.kr_semis is not None
    rows = partial_as_of(ctx.kr_semis.partial, decision_at)
    nxt = parse_dt(ctx.kr_semis.partial.next_expected_at)
    release = ind.get("release", {})
    sched = status.schedule_state(decision_at, nxt, pending_window_hours=release.get("pending_window_hours", 48), grace_hours=release.get("grace_hours", 96))
    card = {
        "id": ind["id"],
        "name": ind["name"],
        "short_name": ind.get("short_name"),
        "topic": ind.get("topic"),
        "phase": ind.get("phase"),
        "frequency": ind["frequency"],
        "unit": ind["unit"],
        "diff_unit": ind["diff_unit"],
        "value_decimals": ind.get("value_decimals", 1),
        "measurement_type": ind.get("measurement_type"),
        "publication_policy": ind.get("publication_policy"),
        "card_kind": "partial_windows",
        "next_expected_at": iso_kst(nxt),
        "last_checked_at": ctx.kr_semis.last_checked_at,
    }
    if not rows:
        card["state"] = {"data_validity": "fetch_failed", "schedule_state": sched, "reason": "manual_entry_missing"}
        card["windows"] = []
        return card
    card["state"] = {"data_validity": "valid", "schedule_state": sched}
    card["windows"] = compute.compare_partial_exports(rows)
    card["rule"] = "1~10일·1~20일·월간 값은 포함 관계이므로 합산하지 않고 각각 전년 동일 구간과 비교한다."
    return card


LOCAL_KINDS = ("manual", "breadth_ivv", "breadth_ivv_coverage", "yahoo_ratio", "data_go_kr_itemtrade")


def build_cards(ctx: BuildContext, decision_at: datetime) -> list[dict]:
    cards = []
    watch = {it.indicator_id: it for it in (ctx.watchlist.items if ctx.watchlist else [])}
    for ind in ctx.catalog["indicators"]:
        if not ctx.visible(ind):
            extra = None
            nxt = None
            if ind["id"] in watch:
                it = watch[ind["id"]]
                extra = {"last_checked_at": it.last_checked_at, "next_expected_at": it.next_expected_at, "note": it.note, "cadence": it.cadence}
                nxt = parse_dt(it.next_expected_at)
            rel = ind.get("release", {})
            sched = status.schedule_state(decision_at, nxt, pending_window_hours=rel.get("pending_window_hours", 24), grace_hours=rel.get("grace_hours", 36)) if nxt else "on_schedule"
            cards.append(link_only_card(ind, sched, extra))
            continue
        if ind["id"] == "kr_semis_exports_partial":
            cards.append(partial_card(ctx, ind, decision_at))
        elif ind.get("fetch", {}).get("kind") in LOCAL_KINDS and ctx.store.is_empty(ind["id"]):
            # 로컬 모드에서 아직 수집·입력되지 않은 심화 지표
            cards.append({**link_only_card(ind), "publication_policy": ind.get("publication_policy"),
                          "state": {"data_validity": "fetch_failed", "schedule_state": "on_schedule", "reason": "local_source_not_configured"},
                          "card_kind": "data"})
        else:
            cards.append(data_card(ctx, ind, decision_at))
    return cards


# ---------------------------------------------------------------------------
# 지난 정상 스냅샷 이후 변화 (오늘 탭 첫 줄 Diff)
# ---------------------------------------------------------------------------

def diff_since_previous(ctx: BuildContext, cards: list[dict], prev_summary: dict | None, decision_at: datetime) -> dict:
    data_cards = [c for c in cards if c.get("card_kind") == "data" and c.get("current_value") is not None]
    order = {i["id"]: n for n, i in enumerate(ctx.catalog["indicators"])}
    questions = {q["indicator_id"]: q["id"] for q in ctx.learning_cases.get("indicator_questions", [])}
    changes = []
    prev_cards = {c["id"]: c for c in (prev_summary or {}).get("indicators", [])}
    prev_decision = parse_dt(prev_summary["decision_at"]) if prev_summary else None

    for c in data_cards:
        iid = c["id"]
        p = prev_cards.get(iid)
        entry: dict[str, Any] = {"indicator_id": iid, "change_type": None}
        new_release = p is not None and p.get("observation_date") and c["observation_date"] > p["observation_date"]
        revised = []
        if prev_decision is not None:
            hist = ctx.store.load(iid)
            known_before = {v.observation_date for v in hist if v.available_dt <= prev_decision}
            for v in hist:
                if prev_decision < v.available_dt <= decision_at and v.observation_date in known_before:
                    old = [x for x in hist if x.observation_date == v.observation_date and x.available_dt <= prev_decision]
                    old_v = max(old, key=lambda x: x.available_dt).value if old else None
                    revised.append({"observation_date": v.observation_date, "old_value": old_v, "new_value": v.value})
        if new_release and revised:
            entry["change_type"] = "both"
        elif new_release:
            entry["change_type"] = "new_release"
        elif revised:
            entry["change_type"] = "revision"
        else:
            continue
        if new_release:
            d = compute.delta(c["current_value"], p["current_value"], c["unit"], c["diff_unit"])
            entry.update({"from_date": p["observation_date"], "from_value": p["current_value"], "to_date": c["observation_date"], "to_value": c["current_value"], "delta": d, "diff_unit": c["diff_unit"]})
        if revised:
            entry["revisions"] = revised[-5:]
        z = (c.get("velocity") or {}).get("zscore")
        entry["score"] = abs(z) if z is not None else 0.0
        entry["question_id"] = questions.get(iid)
        changes.append(entry)

    headline = None
    eligible = [e for e in changes if ctx.indicator(e["indicator_id"]).get("headline_eligible", True)]
    # 학습 질문이 연결된 지표 → Phase 1 → 급변 크기 순으로 '변화 한 가지'를 고른다
    focus = [e for e in eligible if e.get("question_id") or ctx.indicator(e["indicator_id"]).get("phase") == 1] or eligible
    if focus:
        best = sorted(focus, key=lambda e: (-(e["score"] or 0), e["change_type"] == "revision", order.get(e["indicator_id"], 999)))[0]
        headline = {**best, "basis": "previous_snapshot"}
    elif prev_summary is None and data_cards:
        # 지난 정상 스냅샷이 없으면 최근 28일(4주) 변화 중 가장 큰 급변을 보여준다
        def score(c: dict) -> float:
            z = (c.get("velocity") or {}).get("zscore")
            return abs(z) if z is not None else -1

        phase1 = [c for c in data_cards if c.get("phase") == 1 and ctx.indicator(c["id"]).get("headline_eligible", True)] or data_cards
        best = max(phase1, key=lambda c: (score(c), -order.get(c["id"], 999)))
        key = "28d" if best["frequency"] == "daily" else "4w"
        cmpv = best.get("comparisons", {}).get(key) or {}
        headline = {
            "indicator_id": best["id"],
            "change_type": "initial",
            "basis": f"no_previous_snapshot_{key}",
            "from_date": cmpv.get("compare_date"),
            "from_value": cmpv.get("prev_value"),
            "to_date": best["observation_date"],
            "to_value": best["current_value"],
            "delta": cmpv.get("delta"),
            "diff_unit": best["diff_unit"],
            "question_id": questions.get(best["id"]),
        }
    return {
        "previous_snapshot_id": (prev_summary or {}).get("snapshot_id"),
        "previous_decision_at": (prev_summary or {}).get("decision_at"),
        "headline": headline,
        "changes": sorted(changes, key=lambda e: order.get(e["indicator_id"], 999)),
    }


# ---------------------------------------------------------------------------
# 변동성·심리 급변 시 동반 악화 점검 + 경보 안전 규칙
# ---------------------------------------------------------------------------

def checks(ctx: BuildContext, cards: list[dict], prev_summary: dict | None, decision_at: datetime) -> dict:
    by_id = {c["id"]: c for c in cards}

    def vol_input(iid: str) -> dict | None:
        c = by_id.get(iid)
        if not c or c.get("card_kind") != "data" or c.get("current_value") is None:
            return None
        if iid == "vix":
            return {"level": c["current_value"], "change_z": (c.get("velocity") or {}).get("zscore")}
        cmp5 = c.get("comparisons", {}).get("7d") or {}
        return {"level": c["current_value"], "change_5d": cmp5.get("delta")}

    vol = status.volatility_conditions(vol_input("vix"), vol_input("fear_greed"))

    roles: dict[str, list[str]] = {"credit": [], "employment": [], "earnings": []}
    for ind in ctx.catalog["indicators"]:
        r = ind.get("alert_role")
        if r in roles:
            roles[r].append(ind["id"])

    def domain(role: str) -> dict | None:
        candidates = [by_id[i] for i in roles[role] if i in by_id]
        if not candidates:
            return None
        # 공개본은 restricted_link_only 가 제외되고, 로컬 심화 분석에서는 실제 수집된 link_only 원천(HY OAS 등)도 포함된다
        data = [
            c
            for c in candidates
            if c.get("card_kind") == "data" and c.get("state", {}).get("data_validity") != "restricted_link_only"
        ]
        if data:
            scored = []
            for c in data:
                ind = ctx.indicator(c["id"])
                z = (c.get("velocity") or {}).get("zscore")
                adj = _risk_adjusted(z, ind.get("risk_direction", ""))
                scored.append((c, adj))
            # 같은 영역에 여러 유효 지표가 있으면(예: 로컬 모드의 NFCI + HY OAS) 위험 방향 악화가 더 큰 지표를 우선 표시
            c, adj = max(scored, key=lambda x: (x[1] is not None and x[1] >= DETERIORATION_Z, x[1] if x[1] is not None else float("-inf")))
        else:
            c = candidates[0]
            adj = None
        return {
            "indicator_id": c["id"],
            "deteriorating": None if adj is None else adj >= DETERIORATION_Z,
            "data_validity": c.get("state", {}).get("data_validity"),
            "schedule_state": c.get("state", {}).get("schedule_state"),
            "publication_policy": c.get("publication_policy"),
            "rule": f"위험 방향 조정 28일 변화 z-score ≥ {DETERIORATION_Z}",
        }

    domains = {k: domain(k) for k in roles}
    co = status.co_deterioration(domains)
    for k, d in domains.items():
        if d:
            co["domains"][k]["rule"] = d["rule"]

    proposed = "active" if any(v.get("state") == "deteriorating" for v in co["domains"].values()) else "cleared"
    inputs = []
    for ind in ctx.catalog["indicators"]:
        if ind.get("required_for_alerts") and ctx.visible(ind) and ind["id"] in by_id:
            card = by_id[ind["id"]]
            st = card.get("state", {})
            if st.get("data_validity") == "restricted_link_only":
                continue
            validity = st.get("data_validity", "fetch_failed")
            # 원값이 유효해도 필수 비교 통계가 없으면 악화 미관측으로 판정할 수 없다.
            if validity == "valid" and ind.get("alert_role") in roles and (card.get("velocity") or {}).get("zscore") is None:
                validity = "insufficient_history"
            inputs.append(status.InputState(ind["id"], validity, st.get("schedule_state", "on_schedule")))

    prev_valid = None
    if prev_summary:
        pa = (prev_summary.get("checks") or {}).get("alert") or {}
        if pa.get("status") in ("active", "cleared"):
            prev_valid = {"status": pa["status"], "snapshot_id": prev_summary.get("snapshot_id"), "decision_at": prev_summary.get("decision_at")}
        else:
            prev_valid = pa.get("previous_valid")
    alert = status.apply_alert_safety(proposed, inputs, prev_valid).to_json()
    alert["name"] = "신용·고용·실적 동반 악화 점검"
    alert["inputs"] = [i.indicator_id for i in inputs]
    return {"volatility": vol, "co_deterioration": co, "alert": alert}


# ---------------------------------------------------------------------------
# 요약 / 상세 시계열
# ---------------------------------------------------------------------------

def build_summary(ctx: BuildContext, decision_at: datetime, prev_summary: dict | None, generated_at: datetime) -> dict:
    cards = build_cards(ctx, decision_at)
    sid = snapshot_id_for(decision_at)
    series_ids = [c["id"] for c in cards if c.get("card_kind") == "data" and c.get("current_value") is not None]
    return {
        "schema_version": SCHEMA_VERSION,
        "snapshot_id": sid,
        "decision_at": iso_kst(decision_at),
        "rule_version": RULE_VERSION,
        "generated_at": iso_kst(generated_at),
        "build_mode": ctx.mode,
        "indicators": cards,
        "series_ids": series_ids,
        "diff_since_previous": diff_since_previous(ctx, cards, prev_summary, decision_at),
        "checks": checks(ctx, cards, prev_summary, decision_at),
        "pipeline": {
            "run_id": ctx.run_id,
            "scheduled_at": iso_kst(ctx.scheduled_at) if ctx.scheduled_at else None,
            "fetch_results": ctx.fetch_results,
            "validation_warnings": ctx.validation_warnings,
        },
    }


def build_series_file(ctx: BuildContext, ind: dict, decision_at: datetime, snapshot_id: str) -> dict:
    """decision_at 시점까지 알려진 모든 버전 (클라이언트가 같은 규칙으로 과거 스냅샷을 재현할 수 있도록).

    rows: [observation_date, value, available_at(UTC), flags]  flags: 1 = backfill(연구용 복원)
    """
    start = _window_start(decision_at, ind["frequency"])
    rows = []
    for v in ctx.store.load(ind["id"]):
        if v.available_dt > decision_at or date.fromisoformat(v.observation_date) < start:
            continue
        rows.append([v.observation_date, v.value, iso_utc(v.available_dt), 1 if v.backfill else 0])
    rows.sort(key=lambda r: (r[0], r[2]))
    return {
        "schema_version": SCHEMA_VERSION,
        "indicator_id": ind["id"],
        "snapshot_id": snapshot_id,
        "decision_at": iso_kst(decision_at),
        "unit": ind["unit"],
        "diff_unit": ind["diff_unit"],
        "frequency": ind["frequency"],
        "window_start": start.isoformat(),
        "row_format": ["observation_date", "value", "available_at_utc", "flags"],
        "rows": rows,
    }
