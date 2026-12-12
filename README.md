# LilacAnime DinoPatch

DinoPatch는 LilacAnime Desktop과 별도로 동작하는 비공식 Windows x64 패치 관리자입니다. 공식 LilacAnime 설치 파일이나 전체 소스를 대체하지 않습니다.

## 현재 공개 정식 버전

- 최신 공개 정식 버전: [DinoPatch v0.2.1 다운로드](https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.1)
- [Windows x64 ZIP 직접 다운로드](https://github.com/dinoforge/lilac-dino-patch/releases/download/dino-v0.2.1/DinoPatch-v0.2.1-Windows-x64.zip)
- 호환 대상: 공식 LilacAnime Desktop v0.5.65 및 v0.5.67의 등록된 전체 `app.asar` 지문

신규 적용 개정판은 01 r10, 02 r8, 01+02 r17입니다. 각 지원 원본 버전은 별도로 생성한 결과 SHA-256으로 확인합니다. 미등록 원본은 차단하며 패치 03 신규 적용도 차단되어 있습니다. 과거 적용된 개정판은 검증된 설치 기록과 버전별 백업이 일치하는 경우에만 검사·전환·해제·원본 복원에 활용됩니다.

## v0.2.1 호환성

관리자는 공식 LilacAnime v0.5.65 및 v0.5.67을 버전 문자열뿐 아니라 전체 `app.asar` SHA-256으로 구분합니다. 각 원본에서 01 r10, 02 r8, 01+02 r17을 별도 결과 지문으로 관리합니다. 잘못된 해시, 미등록 버전, 패치된 원본은 신규 적용을 차단합니다.

## 확인된 동작과 제한

이전 v0.2.0 검증에서는 테스트 복사본에서 검색 결과, 작품 상세, 회차 목록을 확인했고 한 회차의 재생 시간이 00:00에서 00:48까지 진행했습니다. v0.2.1 Release 관리자에서 두 공식 원본으로 여섯 패치 결과를 생성해 등록 지문과 대조했습니다. 생성 ASAR의 검색 검사는 두 버전 각각 50/50, 분류 메타데이터 검사는 10/10 통과했습니다. 격리 트랜잭션에서는 .65 패치 상태 보존, .67 설치·전환·재적용·복원, 버전별 백업 분리와 미등록 .66 차단을 확인했습니다. 이는 관리자·ASAR 자동 검증이며 .67 앱 GUI 검증은 아닙니다.

수동 제외 결정은 테스트 저장소에 기록됐고 앱 코드와 회귀 검사에서 저장된 결정을 다시 읽어 적용하는 동작을 확인했습니다. 다만 변경 후 재실행한 앱 화면에서의 표시까지는 확인하지 않았습니다. AniList 오류 진단은 개선됐지만 실제 자동 분류 성공을 확인한 것은 아닙니다.

미검증 항목은 v0.5.67의 실제 GUI 검색·공급원 전환·재생, AniList 자동 분류 성공, 패치 적용 상태의 온라인 업데이트와 설치 기록 보존, 배포용 updater의 실패 롤백, v0.2.0에서 v0.2.1로의 실제 바이너리 교체입니다. 모든 기능의 실사용 검증이 끝난 것으로 보지 마세요.

자세한 내용은 [사용자 안내서](docs/USER_GUIDE.md)와 [v0.2.1 릴리스 노트](docs/releases/dino-v0.2.1.md)를 확인하세요.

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
