"""공개 빌드 Allowlist (SPECSHEET §4.3, §5.2, AC-01).

원칙: 원본을 복사한 뒤 숨기지 않는다. 공개 JSON은 허용된 키만 골라 '신규 생성'한다.
link_only 지표는 허용 메타데이터·출처 링크만 남기며, 공개 JSON·차트·공개 테스트 파일
어디에도 원값·파생값을 남기지 않는다.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterable

# 공개 카탈로그·카드에 들어갈 수 있는 메타데이터 키 (값 필드 없음)
PUBLIC_META_KEYS = (
    "id",
    "name",
    "short_name",
    "topic",
    "phase",
    "frequency",
    "publication_policy",
    "publication_scope",
    "checked_at",
    "history_start",
    "history_end",
    "history_note",
    "history_window_years",
    "vintage_support",
    "measurement_type",
    "measures_what",
    "plain_summary",
    "unit_example",
    "interpretation_limits",
    "common_misreadings",
    "background",
    "pair_with_indicators",
    "unit",
    "diff_unit",
    "value_decimals",
    "formula_spec",
    "risk_direction",
    "reference_bands",
    "reference_gauge",
    "derived_from",
    "release_example",
    "required_for_alerts",
    "alert_role",
    "volatility_condition",
    "headline_eligible",
)

SOURCE_KEYS = ("provider", "series_id", "url", "rights_url", "rights_label", "citation")
RELEASE_KEYS = ("kind", "local_time", "tz", "pending_window_hours", "grace_hours", "offset_days")

# 공개본에서 link_only 지표에 절대 존재하면 안 되는 값 필드
VALUE_KEYS = frozenset(
    {
        "value",
        "values",
        "current_value",
        "prev_value",
        "from_value",
        "to_value",
        "old_value",
        "new_value",
        "revisions",
        "revisions_recent",
        "recent",
        "rows",
        "windows",
        "delta",
        "delta_bp",
        "comparisons",
        "observations",
        "versions",
        "percentiles",
        "velocity",
        "series",
        "series_file",
        "points",
        "evidence",
        "latest",
    }
)


class AllowlistViolation(Exception):
    pass


def _pick(src: dict, keys: Iterable[str]) -> dict:
    return {k: src[k] for k in keys if k in src}


def public_catalog_entry(ind: dict) -> dict:
    entry = _pick(ind, PUBLIC_META_KEYS)
    if not is_publishable(ind):
        entry["publication_policy"] = "link_only"
    entry["source"] = _pick(ind.get("source", {}), SOURCE_KEYS)
    entry["release"] = _pick(ind.get("release", {}), RELEASE_KEYS)
    return entry


def public_catalog(catalog: dict) -> dict:
    return {
        "schema_version": catalog.get("schema_version"),
        "rule_version": catalog.get("rule_version"),
        "checked_at": catalog.get("checked_at"),
        "topics": catalog.get("topics", []),
        "indicators": [public_catalog_entry(i) for i in catalog["indicators"]],
    }


def link_only_card(ind: dict, schedule_state: str = "on_schedule", extra: dict | None = None) -> dict:
    """§6.4 ② 출력 형식: 허용 메타데이터와 출처 링크만."""
    card = {
        "id": ind["id"],
        "name": ind["name"],
        "short_name": ind.get("short_name"),
        "topic": ind.get("topic"),
        "frequency": ind.get("frequency"),
        "publication_policy": "link_only",
        "state": {"data_validity": "restricted_link_only", "schedule_state": schedule_state},
        "source": _pick(ind.get("source", {}), SOURCE_KEYS),
        "checked_at": ind.get("checked_at"),
        "card_kind": "source_link",
    }
    if extra:
        for k in ("last_checked_at", "next_expected_at", "note", "cadence"):
            if k in extra:
                card[k] = extra[k]
    return card


def is_publishable(ind: dict) -> bool:
    fetch = ind.get("fetch", {})
    scope = ind.get("publication_scope", {})
    # 공개 카드에는 변화량과 차트가 함께 실린다. 직접 계산한 지표만 원값 공개가 필요 없다.
    return (
        ind.get("publication_policy") == "public_series"
        and not fetch.get("local_only")
        and scope.get("derived") is True
        and scope.get("chart") is True
        and (fetch.get("kind") == "derived" or scope.get("raw") is True)
    )


def public_ids(catalog: dict) -> set[str]:
    return {ind["id"] for ind in catalog["indicators"] if is_publishable(ind)}


def restricted_ids(catalog: dict) -> set[str]:
    out = set()
    for ind in catalog["indicators"]:
        if not is_publishable(ind):
            out.add(ind["id"])
            sid = ind.get("source", {}).get("series_id")
            if sid:
                out.add(sid)
    return out


def _walk(obj: Any, path: str, restricted: set[str], violations: list[str]) -> None:
    if isinstance(obj, dict):
        ident = obj.get("id") or obj.get("indicator_id")
        if isinstance(ident, str) and ident in restricted:
            bad = sorted(k for k in obj if k in VALUE_KEYS and obj[k] not in (None, [], {}))
            if bad:
                violations.append(f"{path}: restricted indicator '{ident}' has value fields {bad}")
        for k, v in obj.items():
            if isinstance(k, str) and k in restricted and isinstance(v, (int, float, list, dict)) and v not in (None, [], {}):
                # 예: {"hy_oas": 4.15} 형태로 숨겨 넣는 경우
                if not isinstance(v, dict) or any(kk in VALUE_KEYS for kk in v):
                    violations.append(f"{path}.{k}: restricted indicator keyed value")
            _walk(v, f"{path}.{k}", restricted, violations)
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            _walk(v, f"{path}[{i}]", restricted, violations)


def verify_public_tree(root: Path, catalog: dict) -> list[str]:
    """공개 산출물 전체를 검사한다. 위반이 있으면 목록을 반환한다 (빌드 실패 처리)."""
    restricted = restricted_ids(catalog)
    allowed = public_ids(catalog)
    violations: list[str] = []
    root = Path(root)
    for p in sorted(root.rglob("*.json")):
        rel = str(p.relative_to(root))
        if p.parent.name == "series" and p.stem not in allowed:
            violations.append(f"{rel}: series file not on public allowlist")
            continue
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:  # pragma: no cover
            violations.append(f"{rel}: invalid json ({e})")
            continue
        if isinstance(data, dict):
            if data.get("build_mode") == "local":
                violations.append(f"{rel}: local snapshot")
            if p.parent.name == "series" and data.get("indicator_id") != p.stem:
                violations.append(f"{rel}: series id mismatch")
            if any(iid not in allowed for iid in data.get("series_ids", [])):
                violations.append(f"{rel}: unapproved series id")
        _walk(data, rel, restricted, violations)
    return violations


def assert_public_tree(root: Path, catalog: dict) -> None:
    v = verify_public_tree(root, catalog)
    if v:
        raise AllowlistViolation("\n".join(v))
