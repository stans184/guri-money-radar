# data/curated_public

공개 허용 메타데이터·질문·링크·공공기관 보도자료 수치 전용 폴더입니다.

- **재배포 제한 지표(ISM · FactSet · TrendForce · ICE · S&P 등)의 수치는 절대 넣지 않습니다.** 그런 자료는 개인 PC의 `local_state/curated_private/`(.gitignore)에서만 관리합니다.
- 모든 수동 항목에는 `last_checked_at`, `next_expected_at`, 공식 원문 URL(`source_url`)이 필요합니다. 파이프라인 검증이 누락을 차단합니다.
- 값 정정은 기존 항목을 덮어쓰지 말고 같은 `period` 로 새 항목을 추가하고 `revision_of` 에 이전 항목 `entry_id` 를 적습니다 (Append-only).
