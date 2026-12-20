# 인수 기준(AC-01 ~ AC-20) 구현·검증 매핑

자동 테스트는 CI(`collect_and_validate`: pytest, `build_public_pwa`: vitest)에서 매 실행마다 돈다.
실기기 항목은 [DEVICE_TEST_LOG.md](DEVICE_TEST_LOG.md)에 모델·OS·브라우저·실행 모드와 함께 기록한다.

> **방향 변경 반영 (2026-12):** 앱 내 일지·가설·복기·백업 저장을 종료하고 **‘AI로 더 알아보기’**(화면 문맥을 각자 쓰는 AI 앱으로 복사)로 전환했다. 이에 따라 기록·백업 전용 기준(AC-12/13/19)은 새 구조에 맞게 대체·이관되었다.

| ID | 구현 위치 | 자동 검증 | 비고 |
| :---: | :--- | :--- | :--- |
| AC-01 | `pipeline/.../allowlist.py`(허용 키로 신규 생성·전체 트리 검사), `verify_public.py`, 빌드 내 `assert_public_tree`, 워크플로 2회 검사 | `test_ac01_*`, `test_public_tree_has_no_restricted_values`, `aiBrief.test.ts` | 공개 state 및 AI 복사 글에도 제한 수치 미포함 |
| AC-02 | `compute.percentiles` (`history_window_years`) | `test_ac02_*`, `aiBrief.test.ts` | `pct_5y = null` + 사유, `pct_3y` + `n` |
| AC-03 | `versions.select_as_of`, append-only 시계열 파일, 웹 `selectAsOf` | `test_ac03_*`, `compute.test.ts` | 오전 스냅샷 재생성 시 값 불변 |
| AC-04 | `compute.delta_bp` / 웹 `delta` | `test_ac04_*`, `compute.test.ts` | |
| AC-05 | `compute.zscore` (현재 제외, σ=0·표본 부족 시 null) | `test_ac05_*`, `test_velocity_*` | |
| AC-06 | `compute.breadth_from_counts`, 로컬 `fetchers/local.py` | `test_ac06_*`, `test_breadth_on_*` | 상회 비율과 관측 가능 비율 병기 |
| AC-07 | `status.apply_alert_safety`, 웹 `checksAt`, 오늘 탭 동반 악화 점검 | `test_ac07_*`, `status.test.tsx` | 필수 통계 누락이나 기기에서 유예 시간 초과 시 판단 보류 + 이전 유효 판정 |
| AC-08 | `compute.compare_partial_exports`, 지표 상세 `PartialView`, 탐색 탭 | `test_ac08_*` | 1~10일·1~20일 비합산 |
| AC-09 | `compute.capex_achievement`, `filings/sec.py`, `filings/dart.py` | `test_ac09_*`, `test_sec_*`, `test_dart_*` | 기준 불일치 시 null + 사유 |
| AC-10 | `research/split.py` | `test_ac10_purging_*` | 결과 구간이 평가 구간에 걸친 표본 제외 |
| AC-11 | 지표 상세 ‘쉽게 보기 / 계산 확인’ · ‘왜 봐야 하나’ · 도움말, `aiBrief.ts` | `aiBrief.test.ts` + 브라우저 점검 | 단위·비교일·출처·한계 열람 및 AI 복사 |
| AC-12 | *(대체)* 사례 A/B ‘먼저 생각해 보기’ + ‘수량 없이 말할 수 있는 결론’ + AI 요청 조건(원인 단정·매매 추천 금지) | `aiBrief.test.ts` | 강제 상승·하락 선택 없음 |
| AC-13 | *(대체)* 지표 도움말 `RevisionHistory` 및 오늘 탭 신규 발표·정정 구분, 실험실 `BlindReplay` 정정 목록 | `test_weekly_release_and_revision_detected`, `compute.test.ts` | 정정 전·후 값 보존 |
| AC-14 | iPhone Safari 탭·홈 화면 웹앱, 안전 영역·시트·AI 복사 | 실기기 | |
| AC-15 | 콘텐츠 폭 720px 2열 전환(container query), `ResizeObserver` 차트, `localStorage` 화면 설정 영속 | 실기기 | |
| AC-16 | 320px 레이아웃, 차트 ‘표 보기’, 큰 글자 단위·부호 보존 | 브라우저 점검 + 실기기 | |
| AC-17 | `lib/share.ts`, `SharedQuestion`, `CaseA`/`IndicatorPage` 링크 시점과 기간 적용 | `share.test.ts`, `sharedQuestion.test.tsx` | 과거 지표 카드·차트·AI 복사문 기준 일치, 개인 메모 미포함 |
| AC-18 | 데이터 캐시 전환·마지막 정상 포인터, 앱 셸 SW(`sw-template.js`), 사용자 확인형 업데이트 | `data.test.ts`, `serviceWorker.test.ts` + 실기기 | 캐시 오류와 업데이트 이벤트는 모의 검증, 실기기 검증은 별도 |
| AC-19 | *(대체)* `lib/legacy.ts` + 설정 ‘이전 버전 기록’ 1회 내보내기·삭제 (부재 시 DB 미생성) | `legacy.test.ts` | 신규 백업 기능 종료 |
| AC-20 | Vite base·manifest id/scope·SW scope `/guri-money-radar/`, `gmr-app-*` 캐시만 정리 | 워크플로 배포 트리 검사 + 실기기 | |
