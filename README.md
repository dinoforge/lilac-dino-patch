# LilacAnime DinoPatch

DinoPatch는 LilacAnime Desktop과 별도로 동작하는 비공식 Windows x64 패치 관리자입니다. 이 저장소에는 upstream 앱 소스도 있으므로 DinoPatch 버전과 LilacAnime 버전을 구분하세요.

## 현재 상태

- 최신 공개 prerelease: [`0.2.0-rc.1`](https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-rc.1)
- 검증 기준: LilacAnime Desktop v0.5.65의 공식 `app.asar`
- RC1 신규 설치 지원: 01 r5, 02 r7, 01+02 r11
- 패치 03 신규 설치: 보류. 기존 등록 설치는 검증된 상태 확인·안전 전환·해제·복원 용도로만 인식합니다.

RC1은 Beta 17 이후 기능을 동결한 정식 출시 전 최종 실사용 검증 후보입니다. 실제 LilacAnime GUI, 공급원 검색·재생, 작품 자동 분류, Beta 17→RC1 온라인 바이너리 교체 및 실패 복구는 아직 검증되지 않았습니다. 정식 v0.2.0 출시는 이 검증이 끝날 때까지 보류합니다. 관리자 검사나 지원 제한을 우회하지 마세요.

## 설치 및 사용

1. 공개된 Windows x64 패키지를 풉니다.
2. `dino-native-manager.exe`와 `dino-native-updater.exe`를 같은 폴더에 둡니다.
3. LilacAnime를 종료한 뒤 관리자를 실행하고 `LilacAnime.exe`와 `resources/app.asar`가 있는 설치 폴더를 선택합니다.
4. 검사 결과와 경로를 확인한 뒤 지원 조합만 적용합니다. 자동 상태 검사는 읽기 전용이며, 자동 적용은 확정된 지원 구성과 안전 검사에 한정됩니다.
5. 해제·복원이 필요하면 관리자에 표시되는 기록과 백업을 사용합니다. 파일이나 백업을 직접 바꾸거나 삭제하지 마세요.

자세한 내용은 [사용자 설명서](docs/USER_GUIDE.md), RC1 범위와 검증 상태는 [릴리스 기록](docs/releases/dino-v0.2.0-rc.1.md)을 확인하세요.

## 프로젝트 및 권리

- [LilacAnime Desktop](https://github.com/whispelyn-byte/LilacAnime-desktop)
- [LilacAnime DinoPatch](https://github.com/dinoforge/lilac-dino-patch)
- [권리 검토 상태](docs/RIGHTS_REVIEW.md)

DinoPatch는 LilacAnime의 공식 배포물이 아닙니다. 프로젝트 전체 재배포 권한은 확인되지 않았습니다.
