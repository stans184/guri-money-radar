# data/fixtures — 가상 테스트 픽스처

공개 저장소의 테스트 데이터는 **가상 날짜(2098~2099년)와 가상 수치**만 사용합니다.
실제 재배포 제한 지표(HY/BBB OAS, S&P 500, ISM, FactSet 등)의 수치는 테스트 파일에도 넣지 않습니다 (AC-01).

- `synthetic_spread_summary.json` — SPECSHEET §6.4 ① 예시 (AC-04: 4.20 → 4.15 = −5bp)
- 그 밖의 시계열 픽스처는 `pipeline/src/guri_pipeline/fixtures.py` 가 고정 시드로 결정적으로 생성합니다
  (`python -m guri_pipeline.build --fixture` 로 웹 로컬 개발용 공개 스냅샷 생성).
