# DinoPatch v0.2.0-rc.2 — 공개 prerelease

RC2는 공개 RC1에서 확인된 업데이트 버전 파서 결함을 수정한 공개 prerelease입니다. 정식 v0.2.0 stable 버전은 아닙니다.

## 변경 사항

- Beta, RC, 정식 및 이후 SemVer 버전을 공통으로 파싱하고 숫자 기반 우선순위로 비교합니다.
- Beta → RC → 정식 전환과 다음 정식 버전 업데이트를 동일 비교 규칙으로 선택합니다.
- 정식 채널은 prerelease를 기본적으로 제외하고, prerelease 채널은 더 높은 prerelease와 정식 버전을 허용합니다.
- GitHub `draft` 및 `prerelease` 필드가 태그의 SemVer 채널과 일치해야 합니다.
- 같은 우선순위의 중복 릴리스, 잘못된 태그, 동일 버전 및 다운그레이드는 차단합니다.
- 관리자와 updater의 승인, 설치 표식, updater 이전 기록, 복구 저널 및 표시 형식이 같은 SemVer 규칙을 사용합니다.
- 공개 Beta 17 및 RC1은 RC2 태그를 자동 탐지하지 못합니다. 안전한 수동 전환은 전체 RC2 ZIP을 새 빈 폴더에 풀어 두 실행 파일을 함께 사용하고 이전 설치 폴더 및 기록은 그대로 보존하는 방식입니다.
- 관리자 폴더의 `.dino-update\backups`는 DinoPatch 실행 파일 롤백용이며, `%APPDATA%\DinoPatchManager\installed-asar\<설치 대상 키>\original-0.5.65.asar`는 LilacAnime 공식 ASAR 복원용입니다. 두 백업은 서로 대체할 수 없으며 기존 위치에 보존해야 합니다.

## 지원 패치 동결

- 신규 적용: 01 r5, 02 r7, 01+02 r11
- 03 신규 적용 차단 유지
- 기존 등록 개정판 인식 및 원본 복원 호환성 유지

## 검증 범위

- 버전 전이, 채널 필터링, prerelease 표식 일치, 잘못된 버전과 중복 우선순위 검사
- 승인 요청, 설치 표식, updater migration record 및 recovery journal의 RC 버전 왕복 검사
- 기존 설치 폴더에서 EXE를 교체하고 이전 표식을 재사용하려는 시도는 실패하며 표식과 저널을 보존하는 격리 검사
- GUI 설정의 저장 경로가 실행 파일 폴더가 아니라 사용자 APPDATA에 고정되어 있음을 기존 단위 검사로 확인
- 실제 공개 바이너리 업데이트, GUI 승인, 실행 파일 교체 및 Known Folder를 포함한 사용자 환경 동작은 미검증

RC2 Release 테스트 빌드에서 관리자 단위 테스트 136개 통과·4개 무시, updater 단위 테스트 32개 통과. 기존 고정 fixture를 사용해 `beta17_patch_revisions_install_transition_and_restore` 단일 E2E도 통과했습니다. 공식 원본, Beta 15 01 r4, Beta 16 01+02 r10 지문을 확인한 뒤 01 r4→r5 및 01+02 r10→r11, 동일 구성 재적용, 조합 전환과 공식 원본 복원을 검사했습니다. 복원된 ASAR와 보존된 원본 백업은 공식 SHA-256과 일치했고 격리 APPDATA sentinel도 유지됐습니다. LilacAnime 실행 파일은 시작하지 않았으며 전체 Cargo/Node 회귀는 완료하지 않았습니다. 공개 Beta 17과 RC1 관리자는 합성 RC2 메타데이터를 읽기 전용으로 검사했고, 두 바이너리 모두 RC2 후보를 인식하지 못했습니다. 새 RC2 관리자는 읽기 전용 `info`와 합성 RC3 후보 조회를 통과했습니다. 합성 조회는 다운로드나 설치를 수행하지 않습니다.

베타 17/RC1 → RC2는 기존 바이너리의 parser 한계 때문에 수동 전환이 필요합니다. RC2 → 정식 v0.2.0 및 정식 0.2.0 → 0.2.1은 RC2 공통 버전 비교 규칙의 회귀 시나리오로 검사합니다. 실제 온라인 교체가 검증된 것은 아닙니다.

기존 라이선스 및 출처 고지는 유지합니다. stable v0.2.0 출시는 별도 승인과 필수 실사용 검증 완료 전까지 보류합니다.
