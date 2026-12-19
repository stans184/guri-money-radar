# 인수 기준(AC-01 ~ AC-20) 구현·검증 매핑

자동 테스트는 CI(`collect_and_validate`: pytest, `build_public_pwa`: vitest)에서 매 실행마다 돈다.
실기기 항목은 [DEVICE_TEST_LOG.md](DEVICE_TEST_LOG.md)에 모델·OS·브라우저·실행 모드와 함께 기록한다.

| ID | 구현 위치 | 자동 검증 | 비고 |
| :---: | :--- | :--- | :--- |
| AC-01 | `pipeline/.../allowlist.py`(허용 키로 신규 생성·전체 트리 검사), `verify_public.py`, 빌드 내 `assert_public_tree`, 워크플로 2회 검사 | `test_ac01_*`, `test_public_tree_has_no_restricted_values` | 공개 state 에도 제한 시리즈 저장 거부 (`build.py`) |
| AC-02 | `compute.percentiles` (`history_window_years`) | `test_ac02_*` | `pct_5y = null` + 사유, `pct_3y` + `n` |
| AC-03 | `versions.select_as_of`, append-only 시계열 파일, 웹 `selectAsOf` | `test_ac03_*`, `compute.test.ts` | 오전 스냅샷 재생성 시 값 불변 |
| AC-04 | `compute.delta_bp` / 웹 `delta` | `test_ac04_*`, `compute.test.ts` | |
| AC-05 | `compute.zscore` (현재 제외, σ=0·표본 부족 시 null) | `test_ac05_*`, `test_velocity_*` | |
| AC-06 | `compute.breadth_from_counts`, 로컬 `fetchers/local.py` | `test_ac06_*`, `test_breadth_on_counts_only_eligible_symbols` | 상회 비율과 관측 가능 비율 병기 |
| AC-07 | `status.apply_alert_safety`, 오늘 탭 동반 악화 점검 | `test_ac07_*` | 판단 보류 + 이전 유효 판정 |
| AC-08 | `compute.compare_partial_exports`, 지표 상세 `PartialView` | `test_ac08_*` | 1~10일·1~20일 비합산 |
| AC-09 | `compute.capex_achievement`, `filings/sec.py` | `test_ac09_*`, `test_sec_*` | 기준 불일치 시 null + 사유 |
| AC-10 | `research/split.py` | `test_ac10_purging_*` | 결과 구간이 평가 구간에 걸친 표본 제외 |
| AC-11 | 일지 `FactBlock`(🔒 자동 첨부) / `ThoughtBlock`(✎ 내 추론), 지표 상세 ‘계산 확인’ | 브라우저 점검 | 단위·비교일·출처 열람 |
| AC-12 | `HypothesesEditor` 판단 상태 ‘판단 보류’ + 부족한 자료 | `journal.test.ts` | 상승·하락 선택 칸 없음 |
| AC-13 | `detectChanges`(정정 vs 신규 발표), 복기 화면 당시 값/정정치 표 | `journal.test.ts` | 당시 값·최초 해석 보존 |
| AC-14 | 키보드 inset(`--kb`), 안전 영역, 초안 IndexedDB 즉시 저장 | 실기기 | |
| AC-15 | 콘텐츠 폭 720px 2열 전환(container query), ResizeObserver 차트, UI 상태 영속 | 실기기 | |
| AC-16 | 320px 레이아웃, 차트 ‘표 보기’ | 브라우저 점검(320px 가로 스크롤 없음) + 실기기 | |
| AC-17 | `lib/share.ts`, `SharedQuestion` (보관 만료 시 사유 + 최신 자료 버튼) | `share.test.ts` | 개인 메모 미포함 |
| AC-18 | 데이터 캐시 원자적 전환·마지막 정상 포인터, 사용자 확인형 SW 업데이트, 작성 중 자료 전환 보류 | 실기기 | |
| AC-19 | `lib/backup.ts` (체크섬·단일 트랜잭션·멱등 병합) | `backup.test.ts` | 손상 파일은 기존 기록 불변 |
| AC-20 | Vite base·manifest id/scope·SW scope `/guri-money-radar/`, `gmr-app-*` 캐시만 정리 | 워크플로 배포 트리 검사 + 실기기 | |
