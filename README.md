# LilacAnime DinoPatch

DinoPatch는 LilacAnime Desktop과 별도로 동작하는 비공식 Windows x64 패치 관리자입니다. 공식 LilacAnime 설치 파일이나 전체 소스를 대체하지 않습니다.

## 현재 공개 정식 버전

- 최신 공개 정식 버전: **v0.2.3** — [Windows x64 다운로드](https://github.com/dinoforge/lilac-dino-patch/releases/latest/download/DinoPatch-v0.2.3-Windows-x64.zip), [전체 릴리스 자산 및 체크섬](https://github.com/dinoforge/lilac-dino-patch/releases/latest). AniList HTTP 429 재시도 중단 및 부분 결과 보존 내용은 [v0.2.3 릴리스 기록](docs/releases/dino-v0.2.3.md)을 확인하세요.

DinoPatch는 앱 버전 번호와 사전 등록된 전체 ASAR 지문을 새 설치 허용 목록으로 사용하지 않습니다. 실제 ASAR 구조, 앱 식별, 선택한 패치의 고유 연결점, 조합 충돌 및 생성 결과 검증으로 적용 가능 여부를 판단합니다. 01, 02, 01+02는 각각 구조 검사를 통과할 때 적용할 수 있습니다. Patch 03은 운영 registry에 등록된 개별 모듈과 구조 검사를 통과한 조합만 적용할 수 있으며, 등록되지 않은 후보는 적용되지 않습니다.

## 구조 기반 호환성

ASAR SHA-256은 원본 세대 식별, 백업·결과 무결성, 설치 기록 및 복구 검증에 계속 사용합니다. 구조가 다르거나 패치 연결점이 없거나 모호하면 해당 조합을 차단합니다. 기존 버전·지문 기록은 이전 설치본 인식과 회귀 자료로 유지됩니다. 이 방식은 임의의 모든 미래 구조에 적용을 보장하지 않으며, 확인되지 않은 연결 구조는 안전하게 거부합니다.

## 확인된 동작과 제한

v0.2.0 테스트 복사본에서는 검색 결과, 작품 상세, 회차 목록 및 한 회차의 재생 시간 진행을 확인했습니다. v0.2.1의 구조 기반 트랜잭션 회귀 검사는 공식 v0.5.65·v0.5.67 ASAR 각각에서 격리 적용·복원까지 통과했습니다. 이는 관리자 트랜잭션 결과이며 실제 GUI 동작이나 임의의 미래 ASAR 호환성을 의미하지 않습니다.

수동 제외 결정은 테스트 저장소에 기록됐고 앱 코드와 회귀 검사에서 저장된 결정을 다시 읽어 적용하는 동작을 확인했습니다. 다만 변경 후 재실행한 앱 화면에서의 표시까지는 확인하지 않았습니다. AniList 오류 진단은 개선됐지만 실제 자동 분류 성공을 확인한 것은 아닙니다.

미검증 항목은 v0.5.67의 실제 GUI 검색·공급원 전환·재생, AniList 자동 분류 성공, 패치 적용 상태의 온라인 업데이트와 설치 기록 보존, 배포용 updater의 실패 롤백, v0.2.0에서 v0.2.1로의 실제 바이너리 교체입니다. 모든 기능의 실사용 검증이 끝난 것으로 보지 마세요.

자세한 내용은 [사용자 안내서](docs/USER_GUIDE.md)와 [GitHub 릴리스 기록](https://github.com/dinoforge/lilac-dino-patch/releases)을 확인하세요.

## 설치 및 복원

1. Windows x64 ZIP을 별도 폴더에 풉니다.
2. `dino-native-manager.exe`와 `dino-native-updater.exe`를 같은 폴더에 둡니다.
3. LilacAnime를 종료한 뒤 관리자를 실행하고 `LilacAnime.exe`와 `resources/app.asar`가 있는 설치 폴더를 선택합니다.
4. 검사 결과를 확인한 뒤 지원되는 조합만 적용합니다. 자동 상태 검사는 읽기 전용이며 자동 적용은 확정된 조합과 안전 검사에 한정됩니다.
5. 해제와 복원은 관리자에 표시되는 설치 기록 및 백업을 사용합니다. ASAR나 백업을 직접 수정하거나 삭제하지 마세요.

## 프로젝트 및 권리

- [LilacAnime Desktop](https://github.com/whispelyn-byte/LilacAnime-desktop)
- [DinoPatch 저장소](https://github.com/dinoforge/lilac-dino-patch)
- [권리 검토 상태](docs/RIGHTS_REVIEW.md)

DinoPatch는 LilacAnime의 공식 배포물이 아닙니다. 프로젝트 전체 재배포 권한은 확인되지 않았습니다.
