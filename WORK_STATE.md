# WORK_STATE — DinoPatch v0.2.1 출시 상태 및 유지보수

갱신: 2026-12-12

## LilacAnime v0.5.67 호환성 판정 — 2026-12-12

- 공식 v0.5.65→v0.5.67 비교는 upstream 3개 커밋, 24개 파일 변경이다. `package.json`의 Electron 앱 진입점과 ASAR 패키징 설정은 유지됐다. v0.5.67은 Ohli24 호스트·보드 응답 필드 및 회차/장르 매핑, RE:Anime FlixCloud iframe 처리와 webRequest listener 수명, 응답 본문까지 포함하는 providerFetch timeout을 변경했다. `preload`에는 `update:auto` IPC가 추가됐으며 기존 preload API 제거는 비교 diff에서 확인되지 않았다. AniList/Hentai 식별 처리 변경은 확인되지 않았다.
- 공식 v0.5.65 및 v0.5.67 태그 소스에서 패치 manifest의 기본 삽입 연결점 5/5, 대체 연결 프로필 5/5, 선택 SQLite 연결 2/2가 각각 정확히 한 번 존재했다. 실제 설치된 v0.5.67에 Release 관리자 `inspect`를 실행해 `UNPATCHED`와 구조 호환을 확인했다. 검사 전후 실제 설치 `app.asar` SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`로 같았다. 설치 파일은 수정하지 않았다.
- 구조 검사는 조합 설치 지원을 의미하지 않는다. 현재 Release 관리자의 `info`는 검증 버전을 v0.5.65까지로 보고한다. 01+02의 선택 설치는 등록된 공식 버전과 원본 ASAR SHA를 확인하고 `compose_selection`도 v0.5.65 identity를 고정한다. 따라서 현재 01 r10·02 r8·01+02 r17의 v0.5.67 설치 가능성은 확인되지 않았고, 01 기본 CLI 경로를 r17 성공으로 간주하지 않았다.
- v0.5.67 지원에는 공식 원본 ASAR의 검증된 SHA, 버전별 안전한 compose/transaction 경로, 생성된 각 지원 조합의 신규 결과 지문 및 설치·전환·재적용·해제·복원 검증이 필요하다. 단순 버전 문자열/원본 SHA 등록으로 설치를 허용하지 않는다.
- GUI 화면 불일치가 이미 확인되어 이번 작업에서는 Computer Use를 재시도하지 않았다. 실제 v0.5.67에서 한국어 검색, 해외 공급원 상세/회차, AniList 분류 및 01+02 실동작은 미검증이다. 이를 이유로 v0.2.1을 공개하지 않는다. 03 신규 적용 차단을 유지한다.
- 기존 v0.2.1 Release 산출물은 재사용 상태로 보존했다: 관리자 8,425,984 bytes / `9DBF0D6DD8BAA1FFAD26181B4B082E696789D79DBDBAA5CD10CAF7E906CD1A2B`; updater 610,816 bytes / `A34B7E26709C62A2C1267BF396FC444506F2C4DE64253097AA5676380E89187A`; ZIP 4,559,440 bytes / `E127E6468F98BEA07157593FF88798035EDFE98CF7EE4E908111C860EDD28E07`. 이번 작업에서 제품 코드 변경, 빌드, 개정판 등록, 커밋, 푸시 및 공개 배포는 하지 않았다.

## v0.2.1 출시 차단 환경 확인 — 2026-12-12

- `D:\LilacAnime`가 없는 이유: 현재 Windows 앱 등록은 `LilacAnime 0.5.67`을 `%LOCALAPPDATA%\Programs\LilacAnime`에 가리킨다. 해당 실제 설치본은 읽거나 변경하지 않았다. 기존 `run-test-copy.ps1`은 과거 `D:\LilacAnime` 경로의 존재를 `Resolve-Path`로 요구하며, 동시에 관리자/앱 해시와 r5/r11/r12 조합에 고정돼 있어 r10/r17 테스트에 그대로 사용할 수 없다. 실제 경로의 존재 자체는 격리 보안 조건이 아니지만 테스트/실제 경로 비중복, 해시·프로필·reparse 검사 등 나머지 안전 검사는 계속 필요하다. 스크립트는 수정하지 않았다.
- 기존 `LilacAnime-Test` ASAR, `UNPATCHED` 상태 JSON의 r12 표식, 공식 원본 백업 사이 불일치를 읽기 전용으로 재확인하고 보존했다. 별도 `D:\Codex-Coding-Folder\LilacAnime-R10R17-Test`를 공식 v0.5.65 EXE SHA `DFD58A6B...1236FC53` 및 공식 원본 ASAR SHA `9A5BBCDD...A08DA12`로 만들었다. 분리 데이터 경로는 `D:\Codex-Coding-Folder\LilacAnime-R10R17-Test-Data`이며 앱 트리 84파일, 0 reparse point다.
- Release 관리자 CLI `inspect`는 새 복사본을 `UNPATCHED`로 확인했다. 소스 확인 결과 CLI `apply <root>`는 GUI의 사용자 선택 `apply_selection`이 아니라 기존 구조 기반 기본 01 경로 `transaction::apply`를 호출하며, 조합/개정판을 지정하는 CLI 인자가 없다. 따라서 출력된 01/`revisionId=null` 및 다른 ASAR 지문은 r10/r17 적용 검증이 아니며 코드 결함 증거도 아니다. 요청 조합이 아니므로 앱 실행을 중단하고 정상 `uninstall`로 복원했다. 최종 ASAR와 관리자 백업 모두 공식 원본 SHA `9A5BBCDD...A08DA12`, 최종 상태 `UNPATCHED`, LilacAnime/관리자 프로세스 없음이다. 기존 복사본과 실제 사용자 설치본은 변경하지 않았다.
- 새 격리 프로필로 실행한 Release 관리자 GUI에서 접근성 트리는 관리자 창을 가리켰지만 화면 캡처는 War Thunder였다. GUI 화면 불일치 안전 기준에 따라 더 조작하지 않고 관리자 창을 정상 종료했다. 따라서 01+02 r17 GUI 적용 및 한국어 검색·공급원 연결·AniList 자동 분류 실동작은 여전히 미검증이며 v0.2.1 공개를 보류한다. 앱 화면도 실행하지 않았다.
- 프로젝트 검색 MCP: CodeGraph는 인덱스 없음, Semble은 20,000 청크 안전 한도로 실패했다. 알려진 스크립트와 코드 경로를 직접 읽어 확인했다.
- 기존 로컬 v0.2.1 Release/ZIP 및 세 자산 SHA-256은 일치한다. 새 빌드·버전 개정·태그·공개 릴리스는 하지 않았다. 문서 수정 커밋 `0e68f57779d30a871db5fcb74c638000cbd201b1`은 기존 `origin/main`과 일치한다. 관련 없는 미추적 자료는 보존한다.

## 최신 판정 — v0.2.1 정식 공개 보류

- 상태: `ENVIRONMENT_BLOCKED`. 공개 v0.2.0은 유지한다. v0.2.1은 공개하지 않았고 태그도 만들지 않았다. 새 r10/r17 GUI 검색·해외 공급원 연결과 AniList 자동 분류 성공은 핵심 동작 검증이 없어 정식 공개를 보류했다.
- 제품 소스 커밋: `c22f3bd315509391c80307f1d8829c6fae4c6a00`; 문서의 최신 공개 버전 링크 정정 커밋: `0e68f57779d30a871db5fcb74c638000cbd201b1`. 둘 다 `main`에 있으며 마지막 원격 확인 시 `origin/main`과 일치했다. 정정 변경은 README, 사용자 안내서, v0.2.1 릴리스 노트, native Rust README 네 문서뿐이다.
- 현행 공개판: `dino-v0.2.0`, draft=false, prerelease=false, Latest. v0.2.1 태그/릴리스 조회는 404였다.
- 로컬 Release EXE는 Rust/Cargo 1.100.1 MSVC x64, `-C target-feature=+crt-static`으로 빌드했다. 관리자 8,425,984 bytes / `9DBF0D6DD8BAA1FFAD26181B4B082E696789D79DBDBAA5CD10CAF7E906CD1A2B`; updater 610,816 bytes / `A34B7E26709C62A2C1267BF396FC444506F2C4DE64253097AA5676380E89187A`. PE x64와 manager GUI/updater CUI subsystem, MSVC CRT DLL 의존성 없음 확인.
- 실제 Release 관리자 `info`는 0.2.1을 반환했다. 공식 v0.5.65 원본에서 01 r10 및 01+02 r17을 생성했고 등록 지문 각각 `E27814D4C9AA5FD807DD36DCE408EFC8F08D95C7B4DA5A908FFC34CD2D94F383`, `5C8FC35A749FABC6C955689674BE134CE0ED9891E53D4A71D849F399CF660DCF`와 일치했다. 프리뷰는 모두 `installable=false`; 02 r8 유지.
- 최신 로컬 ZIP: `tools\dino-patch-manager\native-rust\release\current\DinoPatch-v0.2.1-Windows-x64.zip`, 4,559,440 bytes, SHA-256 `E127E6468F98BEA07157593FF88798035EDFE98CF7EE4E908111C860EDD28E07`. 내부 357/357 해시 및 7z 테스트 통과; EXE·전체 ASAR·사용자 프로필은 포함하지 않는다. 외부 SHA 목록과 빌드 입력/출처 기록은 같은 `release\current`에 있다.
- 바이너리는 `c22f3bd3`에서 만들었고, 이후 `0e68f577`에서는 문서만 바뀌었다. 빌드 입력 21/21은 최종 커밋에서도 동일한 Windows 체크아웃 바이트 해시다. 재빌드하지 않았다.
- 실 GUI 테스트는 실행하지 않았다. 기존 실행 사전검사는 실제 설치 경로 `D:\LilacAnime`가 없어 실패했다. 테스트 복사본 `LilacAnime-Test`의 ASAR는 이전 01+02 r15 해시 `7E95729975EAFB640C21860C93E67B4D1C668F77D0F4A193BD7DA3B25F739050`인데 두 테스트 프로필 기록은 `UNPATCHED`/r12로 불일치한다. 공식 원본 백업은 있으나 상태를 안전하게 조정할 근거가 없어 ASAR를 변경하거나 앱을 실행하지 않았다. 실제 AniList 자동 분류 성공은 미검증이며 과거 HTTP 429는 반복하지 않았다.
- v0.2.0→v0.2.1 실제 공개 업데이트 후보 및 바이너리 교체도 미검증이다. 후보 릴리스가 없어 실제 온라인 조회/교체를 할 수 없다. 이전 자동 테스트·격리 E2E 결과는 그대로 유지하며 실제 GUI 성공으로 간주하지 않는다.
- 최초 패키징 명령 경로 실수로 task-created ZIP이 `release\current\package-stage\tools\dino-patch-manager\native-rust\release\current\` 아래 남았다. 자동 검토가 재귀 삭제 명령을 차단했으며 우회하지 않았다. 최종 ZIP 생성과 내부 검증에서 `tools/` 트리를 제외했으므로 배포 ZIP에는 포함되지 않는다.
- 재개 조건: 기존 테스트 복사본 상태가 기록과 안전하게 일치하고, 승인된 테스트 경로에서 r10/r17 실제 GUI 검색·공급원 동작과 AniList 성공 분류를 확인한 뒤 v0.2.1 공개 여부를 다시 판정한다. 이때까지 추가 베타/RC나 공개 태그를 만들지 않는다.

## 현재 기준

- 저장소: `D:\Codex-Coding-Folder\Lilac-Dino-Patch`
- 브랜치/HEAD: `main` / `3a33c1e65132761f2e19908f38c6d7b8811b2eb6` (한국어 검색 수정 커밋·푸시 완료)
- 최신 공개 버전: `0.2.0` (정식, Latest)
- 출시 상태: `STABLE_RELEASED`
- 정식 릴리스: `dino-v0.2.0`; https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0
- v0.2.1 개발은 별도 요청 전까지 시작하지 않는다.
- Beta 15 공개 prerelease: `dino-v0.2.0-beta.15`; [릴리스](https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-beta.15)
- Beta 14 공개 prerelease: `dino-v0.2.0-beta.14`; [릴리스](https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-beta.14)
- 작업 트리에는 과거 사용자 변경과 연구 자료가 남아 있다. 정식 릴리스 확인 중 해당 변경은 게시하거나 삭제하지 않았다.

## 패치 지원

- 공개 v0.2.0 신규 설치: 01 r5, 02 r8, 01+02 r12.
- 현재 로컬 등록부: 01 r9, 02 r8, 01+02 r16. r9/r16은 격리 전환·복원 검증을 통과했지만 공개 v0.2.0 바이너리에는 반영되지 않았다.
- 패치 03: 신규 적용 차단 유지. 과거 등록본은 검증된 상태 확인, 전환, 해제 및 원본 복원 용도로만 인식한다.
- 기존 개정판 및 복원 기록은 유지한다. `transaction.rs`와 기존 안전 검사를 우회하지 않는다.

## Beta 15 게시 전 로컬 변경 및 검증 기록

- Adult Catalog 메타데이터 API 실패 후 결과에서 작품이 사라져 재시도할 수 없던 결함을 수정했다. 실패 작품을 메모리에 남기고 명시적 재시도 버튼으로 메타데이터만 다시 조회한다. 공급원 페이지는 재조회하지 않고, 수동 제외를 보존하며, 한 번에 최대 36개를 처리한다.
- Flix 세션의 선행 요청 순서 기록이 회차별 정리 후에도 세션 수명 동안 무한 누적될 수 있어 최근 3개 회차로 제한했다. Patch 03 신규 설치는 계속 차단한다.
- 신규 결과: 02 r6 `4FC941BBA2B7CDAB0A0AACE5CD2B5B3D23E12BF1E7DD3C6DC11D0CA378FB3D30`; 01+02 r9 `8E90AA3BB022664D1F2D278A28B2FF64300508E9E5C92204E999152ACE8EC575`. 기존 revision 기록을 보존했다.
- Node 회귀 검사: source feature 15/15, 02 실제 생성 ASAR 계약 14 pass/0 fail/1 ignored, 01+02 실제 생성 ASAR와 통합 검색 54 pass/0 fail/1 ignored. Patch 03 세션 순서 회귀 테스트 4개는 사전 실행에서 통과했다.
- 격리 transaction E2E 보고서 `validation-evidence\beta15-metadata-retry-e2e-20261203\beta15-metadata-retry-revision-results.json`: 02 r5→r6 및 01+02 r8→r9 전환, 신규 설치, 동일 선택 재적용, 공식 원본 복원 통과. 설치 후 `APPLIED`, 동일 구성 재요청 `ALREADY_APPLIED`, 복원 `UNPATCHED`; 공식 원본 및 백업 SHA `9A5BBCDD...A08DA12`. 선택 기능 분리와 테스트 APPDATA sentinel 보존도 확인했다. 앱 실행 파일은 실행하지 않았다.
- 새 Windows x64 MSVC 1.100.1 static CRT Release 결과와 SHA-256은 `validation-evidence\beta15-metadata-retry-20261203\local-build\` 아래 `build\`, `SHA256SUMS.txt`, `BUILD_PROVENANCE.txt`에 있다. Manager info는 `0.2.0-beta.15`; PE는 x64 PE32+, manager GUI subsystem, updater CUI subsystem이며 동적 MSVC CRT DLL imports가 없음을 확인했다. Manager의 읽기 전용 inspect는 복원된 격리 `fresh-02`를 `UNPATCHED`로 판정했다.
- 빌드 전 `rustc +1.100.1... -V` 확인 중 해당 toolchain이 없어서 rustup이 구성 요소 6개를 자동으로 설치했다. 의도된 재설치 작업은 아니었으며 다른 toolchain은 변경하지 않았다.
- 선택 미리보기 영수증은 보안 계약상 `installable=false`를 유지한다. 영수증의 등록·revision 표시는 검증 결과만 식별하며 직접 설치 권한이 아니다. 신규 설치 및 개정판 전환은 별도 격리 transaction E2E에서 통과했다.
- 실제 LilacAnime GUI, 공급원 검색/재생, Adult Catalog 실제 작품 자동 분류, Flix 재생 및 Patch 03 성능은 미검증이다. 03은 신규 적용 차단 상태다.
- 이 빌드는 미커밋 작업 트리에서 생성한 로컬 검증본이며 공개 소스 커밋과 동일하다고 주장하지 않는다. 커밋·푸시·릴리스는 하지 않았다.

## Beta 14 제품 변경

- 관리자와 updater의 준비 파일을 현재 공개 후보의 SHA-256으로 검증한다. 해시가 정확히 같은 파일만 재사용하고, 일반적인 오래된 파일은 바이트를 보존하는 고유 격리 이름으로 이동한다.
- 경로 유형, 해시, 승인 요청, 완료 기록 또는 복구 journal에 충돌이 있으면 변경을 중단한다. 미완료 승인·복구 상태를 먼저 차단한다.
- CLI는 읽기 전용 검사와 진단만 제공하며 GUI 승인 절차를 우회하는 설치 명령은 추가하지 않았다.

## Beta 14 공개 산출물

폴더: `validation-evidence\beta14-final-20261203\`

- 공개 다운로드 및 검증 폴더: `validation-evidence\beta14-final-20261203\publication\`
- 관리자: `dino-native-manager.exe`, 8,345,600 bytes, SHA-256 `D8BC861CAAE8C0AE8A0331BDF62973AA32936D6F0329907A7AD0CEB54BBEE0B5`
- Updater: `dino-native-updater.exe`, 605,696 bytes, SHA-256 `89F2D90014B9E0DDFCB58E1845A6C357344329D74D79BA592534C1180AA7D87E`
- 공개 ZIP: `DinoPatch-v0.2.0-beta.14-Windows-x64.zip`, 4,714,375 bytes, SHA-256 `E3978DDCB728DA5688F49C7098C1FE05C2ED7AB476A51E0708D6F913B0A895C4`
- `SHA256SUMS.txt` SHA-256: `6626C787D9F73C5733BC0A6EBFCB9642F34328E88960280A3B76D65988A18725`
- 최초 `package\` 최종본은 보존했다. 공개 ZIP 복사본만 기존 Beta 14 미공개 문구와 210개 테스트 수치를 최신 안내로 고친 뒤 다시 압축했으며 관리자와 updater 바이너리는 바꾸지 않았다. 새 ZIP의 내부 352개 체크섬 및 공개 파일 해시가 통과했다.
- Rust 1.100.1 MSVC x64 static CRT. PE 형식, 아키텍처, subsystem, 버전 및 동적 MSVC CRT 의존성은 기존 최종 빌드 검사에서 확인됐다.

## 검증 상태

- `cargo test --offline --locked --all-targets --features "gui updater-test-harness"`: 216 passed, 0 failed, 13 ignored. ignored 테스트는 PASS로 계산하지 않았다.
- `git diff --check`: 통과.
- 최종 manager의 읽기 전용 `info`/`inspect`: 테스트 복사본에서 Beta 14 및 기존 `01+02+03 r1` 적용 기록을 확인했다. ASAR SHA-256은 검사 전후 `A253DA2F71EBE4AB46F487B115706FA5919BEB063490D9C80E27671DA8C95647`로 유지됐고 테스트 APPDATA/LOCALAPPDATA 해시도 변하지 않았다. 이는 Patch 03 신규 설치 허가가 아니다.
- 공개 Beta 12·13의 ZIP, 관리자, updater, 체크섬 파일 8개는 API digest, 크기 및 다운로드 SHA-256이 일치했다.
- 빌드 입력 24개는 `BUILD_INPUT_HASHES.txt`와 현재 Windows 작업 파일에서 모두 일치했다. 커밋 인덱스에서는 22개가 원시 바이트까지 일치하고, `src/app.js`·`src/index.html`은 `core.autocrlf=true` 체크아웃 변환 후 기록된 빌드 해시와 일치한다.
- 공개 Beta 14 자산 4개를 다시 다운로드해 API digest·크기·공개 `SHA256SUMS.txt`와 대조했고 모두 일치했다.
- 공개 Beta 13 관리자 EXE(8,315,904 bytes, SHA-256 `FBDF87A23E927A3C8A7FBD67AD8FEA910E4DE23568BBC081FB16D05D52564848`)에 기존 읽기 전용 `inspect-update-metadata`를 적용했다. 결과는 `METADATA_ONLY`, 설치 버전 `0.2.0-beta.13`, 후보 `dino-v0.2.0-beta.14`, 관리자 자산 SHA-256 일치였다. 자동 설치는 false이며 승인·복구 준비 차단이 표시됐다.
- Beta 13→14 실제 온라인 바이너리 교체와 승인 UI 흐름은 미검증이다. GUI 제어 런타임 오류 267로 중단했으며 우회하지 않았다.
- 실제 LilacAnime GUI, 공급원 검색·재생, 작품 자동 분류는 미검증이다. 패치 03 신규 적용 및 고배속 개선도 미검증/차단 상태다.
- 최초 준비 파일 테스트의 일시적 실패 원인은 상세 로그가 없어 특정하지 못했다. 현재 회귀 검사는 통과했으나 과거 실패 원인을 확인했다고 간주하지 않는다.
- 프로젝트 전체 재배포 권한은 확인되지 않았다.

## 다음 작업 시 유의

- 기존 미커밋 변경·검증 자료를 먼저 확인하고 보존한다. `validation-evidence\`를 정리 대상으로 삼지 않는다.
- 제품 코드가 바뀐 경우 영향받는 검사만 실행한다. 기존 Beta 13 공개 릴리스는 변경하지 않는다.
- 이번 승인 범위의 10개 제품·릴리스 파일만 커밋했다. 기존 문서 정리 변경, subtitle 관련 작업, HLS 캐시 연구 자료, 검증 폴더 등은 공개 커밋에 포함하지 않고 작업 트리에 보존했다.
- Beta 13→14 실제 온라인 다운로드·교체·재실행은 미검증이다.

위 네 항목은 Beta 14 작업의 역사적 기록이다. 최신 Beta 15 배포 상태는 이 파일 끝의 배포 기록을 기준으로 한다.

## Beta 14 이후 자막 호환성 개선 — 2026-12-03

- `electron/main.cjs`의 SRT/ASS 변환을 재현 점검했다. CR 단독 줄바꿈 SRT는 타임코드가 큐 본문에 섞였고 CR 단독 ASS는 큐가 사라졌다. UTF-8로 읽히지 않는 Shift-JIS 일본어는 기존 CP949 고정 fallback에서 손상됐다.
- 변환 입력의 CRLF/LF/CR을 LF로 정규화하고, UTF-8 실패 시 CP949와 Shift-JIS를 엄격 디코딩해 한글/가나 근거로 선택한다. 두 인코딩이 모두 실패하는 서유럽 텍스트는 Windows-1252로 읽는다. CP949, UTF-16, UTF-8 BOM 동작은 유지했다.
- 회귀 검사: `subtitle-convert`, `subtitle-formats`, `subtitle-source`, `user-subtitle-flow`, `player-interactions` 71/71 통과. 기존 subtitle 수동 ChatGPT 흐름 및 번역 프롬프트 검사 14/14 통과. `node --check electron/main.cjs`와 변경 파일 `git diff --check` 통과.
- 이 수정은 로컬 LilacAnime 소스와 테스트에만 반영했다. 공식 원본 ASAR에서 파생되는 DinoPatch 등록 결과는 변경·재생성하지 않았으며, 자막 수정은 현재 DinoPatch 기능 범위 밖으로 보존만 한다. 별도 자막 패치나 기존 패치 편입을 임의로 추진하지 않는다.
- 패치 상태는 그대로 유지: 신규 01 r3, 02 r5, 01+02 r7; 03 신규 설치 차단 및 과거 적용본 복원 호환.

## DinoPatch 개발 범위 재정립 — 2026-12-03

- 개발 대상은 패치 01 통합 검색·공급원 전환, 패치 02 작품 자동 분류, 패치 03 스트리밍 요청 최적화, 패치 관리자 및 updater로 제한한다.
- 공식 LilacAnime는 분석 및 패치 생성의 기준이다. 원본 애플리케이션을 별도로 개발·배포하거나 패치 기능과 무관한 원본 기능 개선만으로 완료를 선언하지 않는다.
- 신규 제품 변경은 DinoPatch의 실제 ASAR 생성·적용 경로에 연결되어야 한다. 영향받는 조합만 재생성하고, 새 revision과 지문·적용·해제·공식 원본 복원을 검증한다. 검증되지 않은 개정판은 설치 가능 상태로 표시하지 않는다.
- 최근 CR 줄바꿈 및 레거시 인코딩 자막 수정은 기존 작업으로 보존하되 패치 기능에 포함하지 않고, 별도 자막 패치도 만들지 않는다.
- 패치 03 신규 적용 차단과 기존 03 적용본의 인식·전환·복원 호환을 유지한다. 실제 사용자 설치본은 변경하지 않으며, 커밋·푸시·공개 배포는 별도 승인 전까지 하지 않는다.

## 패치 01·02 집중 수정 — 2026-12-03

- 통합 검색에서 camelCase 외부 ID가 빈 문자열 또는 0이면 유효한 snake_case ID가 무시되고, 서로 다른 AniList ID가 있는 동명 작품이 제목만으로 합쳐질 수 있었다. 양쪽 ID 별칭을 각각 검증하고 서로 충돌하거나 한 레코드 안에서 모호하면 자동 병합·선호 ID 부여를 차단했다.
- 01 r4 결과: `C2E89F84100F082256FF2C61585109E1C5134EC4B79D47ED0410AFBE681E1497`.
- Windows CRLF 체크아웃에서 패치 템플릿 일부가 CRLF로 ASAR에 들어가, 02 r5의 등록 SHA와 새 생성 결과가 달라지던 문제를 수정했다. 템플릿 삽입을 LF로 고정한 뒤 기존 02 r5 산출물 및 지문과 다시 일치함을 확인했다. 02 r5 SHA는 `F4FA48E582EEE7047F73F59BEE9C4F775CCD3995FD9A605A46B32EDC98661816` 그대로다.
- 01+02 신규 r8 결과: `05C35781CC7E422FEA05231E2E4E41DF49A8B482429DA163E166223A689749E4`. 기존 r1–r7 기록을 유지하며 새 r8을 등록했다. 생성 파일은 01·02만 포함하고 03 기능은 포함하지 않는다.
- 01 r4 및 01+02 r8 실제 생성 ASAR 각각에서 통합 검색 계약 테스트 40/40 통과. 02 r5 및 01+02 r8 실제 ASAR에서 작품 메타데이터 테스트 각각 7/7 통과. Rust bundle-preview 12/12, revision registry 단위 테스트 통과.
- 격리 transaction E2E: `validation-evidence\beta14-patch01-alias-fix-e2e-r7-transition-20261203\patch01-alias-fix-revision-results.json`. 이전 01 r3→r4와 01+02 r7→r8 전환, 신규 설치, 동일 구성 재적용, 01+02→01 전환, 공식 원본 해시 복원을 확인했다. 백업과 복원 SHA는 공식 `9A5BBCDD...A08DA12`와 일치했다. 앱 실행 파일은 실행하지 않았고 APPDATA sentinel은 유지했다.
- 패치 03은 실재생 검증을 하지 않았다. 신규 적용은 계속 차단한다. Flix 후보에서 manifest/session 요청 순서 메타데이터가 세션 수명 동안 유지되는 경로를 정적으로 확인했으나, 실제 재생 게이트 없이 후보 코드를 바꾸거나 승격하지 않았다.
- 이번 작업은 버전 변경, 관리자 Release 빌드, 패키징, commit/push/release 없이 끝났다. 실제 LilacAnime GUI와 공급원 검색·재생은 미검증이다.

## Beta 15 공개 전 후보 패키징 기록 — 2026-12-03

- 기존 `validation-evidence\beta15-metadata-retry-20261203\local-build\build\` Release EXE를 재사용했다. 관리자 8,351,744 bytes / SHA-256 `04558A8EA585EA3FA0874F8BCDA2257700514FC02E729E900AE502CF57D65A39`, updater 605,696 bytes / SHA-256 `5C759CA344599FC8B60C434E8ABDEE5BCC424AC07D856D1D96778032DC5DD0AF`. 관리자 읽기 전용 info는 `0.2.0-beta.15`를 보고했다. 이번 패키징에서 Rust toolchain 설치·변경이나 재빌드는 하지 않았다.
- 공식 v0.5.65 원본 SHA-256을 확인하고 Beta 15 Release 관리자로 생성한 01 결과 및 기존 Beta 15 생성 증거의 02/01+02 결과가 등록 지문과 일치했다: 01 r4 `C2E89F84100F082256FF2C61585109E1C5134EC4B79D47ED0410AFBE681E1497`, 02 r6 `4FC941BBA2B7CDAB0A0AACE5CD2B5B3D23E12BF1E7DD3C6DC11D0CA378FB3D30`, 01+02 r9 `8E90AA3BB022664D1F2D278A28B2FF64300508E9E5C92204E999152ACE8EC575`. 프리뷰 영수증은 의도대로 `installable=false`다. 기존 02 r5→r6 및 01+02 r8→r9 전환, 재적용, 공식 원본 복원 E2E 증거를 재사용했다. 03 신규 설치 차단은 유지한다.
- `validation-evidence\beta15-final-20261203\package\DinoPatch-v0.2.0-beta.15-Windows-x64.zip`을 생성했다: 4,810,628 bytes / SHA-256 `BD687007C0C88780723A81AE0CE986C8037A10838C65AEEB2795EA49E6831B16`. ZIP 내 payload 352개 체크섬 352/352, 외부 release-assets 체크섬 3/3 검증. LilacAnime.exe, 전체 app.asar, 테스트 프로필은 포함하지 않았다.
- Beta 14 공개 스테이징은 수정하지 않았다. Beta 15 패키지의 Rust 표준 라이브러리 저작권 자료는 기존 1.97.0 표기 대신 실제 빌드 Rust 1.100.1 도구체인의 저작권 HTML과 12개 라이선스 파일로 갱신했다. 패키지 README·CHANGELOG·사용자 안내는 Beta 15 로컬 후보/미공개, 신규 지원 r4/r6/r9, 03 차단, 실사용 검증 제한 및 재배포 권한 미확인을 명시한다.
- 빌드 입력 SHA-256 및 현재 체크아웃의 clean-filter Git blob 후보는 `validation-evidence\beta15-final-20261203\BUILD_INPUT_HASHES.txt`에 기록했다. 선택된 `patch_set.rs`, Cargo.toml/lock 해시는 기존 빌드 provenance와 일치하고 manager 실행 파일보다 늦게 수정된 제품 입력은 없었다. 향후 Beta 15 커밋은 존재하지 않으므로 소스-커밋 일치를 주장하지 않는다. 비교 절차는 `SOURCE_COMMIT_ALIGNMENT.txt`에 기록했다.
- `git diff --check` 통과(exit 0). Git의 CRLF 변환 경고만 있었고 공백 오류는 없었다. 영향 범위 Rust/Node 테스트와 격리 E2E는 앞선 Beta 15 개발 기록을 재사용했으며 패키징을 위해 전체 회귀를 반복하지 않았다.
- 당시 실제 LilacAnime GUI, 공급원 재생, 실제 작품 자동 분류, Beta 14→15 온라인 교체 및 전체 Rust·Node 회귀는 미검증이었다. 이 후보 기록은 아래의 최종 공개 배포 기록으로 대체된다.

## Beta 15 공개 배포 — 2026-12-04

- 공개 릴리스: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-beta.15
- main 및 태그 대상 커밋: `091d36a9e87c6b8fab2e5d4cbfd29d7a91e93bfb`; 태그 `dino-v0.2.0-beta.15`가 이 커밋을 가리킨다.
- 빌드 입력 26/26개가 커밋 트리 및 검증된 Windows 소스 바이트와 일치했다. 공개용 Release manager는 해당 커밋 스냅샷에서 MSVC 1.100.1, x64 static CRT로 다시 빌드했다. Updater는 제품 소스가 변경되지 않아 검증된 Beta 15 바이너리를 재사용했다.
- 최종 공개 manager: `validation-evidence\beta15-final-20261203\publication-build-exact-forced\dino-native-manager.exe`, 8,350,720 bytes, SHA-256 `87DCBA531F12ABCED12CDF2FF2E8E1CEDA3BEAA12FA20E4DD57C1CB8F9AADC20`. PE x64 GUI subsystem이며 동적 CRT import가 없다.
- 공개 updater SHA-256 `5C759CA344599FC8B60C434E8ABDEE5BCC424AC07D856D1D96778032DC5DD0AF`.
- 최종 ZIP: `validation-evidence\beta15-final-20261203\package\public-release-final-091d36a\DinoPatch-v0.2.0-beta.15-Windows-x64.zip`, 4,810,257 bytes, SHA-256 `A416518652D6F675139A886AD354525432369149AC76526D9EC81A914B1B62F9`. 내부 352/352, 외부 자산 3/3 체크섬 통과.
- 실제 생성 ASAR: 01 r4, 02 r6, 01+02 r9가 등록 지문과 일치했고 모든 preview receipt는 `installable=false`를 유지했다. 03 신규 설치 차단 상태도 유지했다.
- GitHub API digest와 직접 공개 다운로드 SHA-256이 ZIP, manager, updater, SHA256SUMS 4개 모두에서 일치했다. 공개 자산 및 다운로드는 `validation-evidence\beta15-final-20261203\publication\download-verify-091d36a\`에 보존했다.
- 공개 Beta 14 manager의 읽기 전용 `inspect-update-metadata`가 실제 공개 릴리스 목록에서 Beta 15 관리자 자산을 `METADATA_ONLY` 후보로 인식했다. 자산 다운로드·설치·교체는 수행하지 않았다.
- 실제 GUI, 공급원 재생, 실제 작품 자동 분류, Beta 14→15 바이너리 교체 및 전체 Rust/Node 회귀는 미검증이다. 이번 커밋 푸시와 태그가 GitHub Actions 실행을 유발하지 않는 것도 워크플로 상태와 트리거 기준으로 확인했다.

## Beta 16 패치 01 회차 매칭 안전성 — 2026-12-04

- 실제 패치 경로의 공급원 회차 자동 전환이 회차 번호와 더빙 여부만으로 후보를 고르던 결함을 재현했다. 총집편(`isRecap`/`is_recap`)도 일반 회차 집계와 후보에서 빠지지 않았다.
- `src/integrated-search.js`에서 번호만 같은 회차, 일반적인 `Episode 7` 라벨, 오디오 에디션 불명, 다른 공급원, 특집 및 명시적 시즌 충돌 후보를 거부하도록 수정했다. 고유한 후보가 명시적 시즌+회차, 정규화된 설명형 회차명 또는 일치 방영일로 식별될 때만 선택하며, 복수 후보는 거부한다. 총집편 표식을 일반 회차에서 제외한다. 통합 모듈 SHA-256 `6ABFE3C82C7C617AE21E642CEB9014070C45AA39F2526CE4E792AD3E621647C0`을 `patches/patch03/manifest.json`에 반영했다.
- 신규 개정판: 01 r5 `EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76`; 01+02 r10 `5ED8E20E8E3B879C825B0A84B0D38DD8C2924EC58209E90FD1152E1B0A885659`. 01 r1–r4, 01+02 r1–r9 및 02 r1–r6 이력을 유지했다. 03 신규 설치 차단은 변경하지 않았다.
- Node 통합 검색 계약은 실제 생성 01 ASAR 및 01+02 ASAR 각각 40/40 통과했고, Adult Catalog 메타데이터 계약은 새 01+02 ASAR에서 7/7 통과했다. Rust revision 이력과 03 차단 관련 단위 테스트 3개 통과. 기존 Flix 요청 순서 회귀 테스트는 4/4 통과했다.
- 격리 transaction E2E `validation-evidence\beta16-patch01-episode-safety-e2e-20261204\beta16-patch01-episode-safety-e2e-results.json`: 01 r4→r5 및 01+02 r9→r10 인식·전환, 신규 적용, `ALREADY_APPLIED`, 공식 원본 복원, 01+02 r9→01 r5 조합 축소를 통과했다. 원본·백업 복원 SHA `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12` 일치. 기능 내용 검사에서 01 단독은 02/03 기능을 포함하지 않고, 01+02는 02를 포함하며 03은 포함하지 않았다. 테스트 EXE는 실행하지 않았다.
- Beta 16 로컬 Release: `validation-evidence\beta16-patch01-episode-safety-20261204\build-release\`. Rust/Cargo 1.100.1, x86_64-pc-windows-msvc, `-C target-feature=+crt-static`. 관리자 8,354,304 bytes / SHA-256 `DBD06F70617970F433B1C1B2061FFC39086FF8D4C23165C038E0BF9E68F3602B`; updater 605,696 bytes / SHA-256 `11284893A7C4FA4860834FEA323183DD091B12C118BE6FBB651A772C39640DE1`. 관리자 `info`는 0.2.0-beta.16을 보고했고, PE는 x64 GUI/CUI subsystem과 동적 CRT import 없음으로 확인했다. Release 관리자 생성 결과가 새 r5/r10 SHA와 일치했고 영수증 `installable=false`를 유지했다.
- `git diff --check` 통과. 기존 미커밋 변경을 보존했고 커밋·푸시·배포는 하지 않았다. 실제 LilacAnime GUI/공급원 재생 및 02 실제 작품 자동 분류는 미검증이다. 패치 03 신규 적용 차단 유지.

## Beta 16 최종 로컬 패키지 — 2026-12-04

- 공급원 전환 경로를 코드 기준으로 확인했다. 유일한 식별 후보만 자동 선택하며, 후보가 여러 개이거나 근거 부족 시 전환을 거부한다. 공급원 선택기는 작품 상세의 회차 목록으로 연결되고, 다른 영상의 URL이 미리 확인되기 전에는 기존 재생 문맥을 바꾸지 않는다. Re:Anime·Miruro·AniMenosub·OHLI24·LinkAni adapter는 `dub` 값을 Boolean으로 제공한다. 실제 공급원 데이터 및 GUI는 미검증이며 추가 제품 코드 수정은 하지 않았다.
- 패키지 안내서와 릴리스 변경 내역을 Beta 16 로컬 후보 기준으로 갱신했다. 공개 최신본은 여전히 Beta 15로 표시하며 01 r5 / 02 r6 / 01+02 r10, 03 차단, 실사용 미검증을 명시했다.
- 기존 Beta 16 Release EXE를 재사용했다. `BUILD_INPUT_HASHES.txt`의 19개 입력이 현재 체크아웃과 모두 일치했다. 관리자 SHA-256 `DBD06F70617970F433B1C1B2061FFC39086FF8D4C23165C038E0BF9E68F3602B`, updater SHA-256 `11284893A7C4FA4860834FEA323183DD091B12C118BE6FBB651A772C39640DE1`. 다시 빌드하지 않았다.
- 최종 ZIP `validation-evidence\beta16-final-20261204\package\DinoPatch-v0.2.0-beta.16-Windows-x64.zip`: 4,811,377 bytes, SHA-256 `EE35E22F4A0BB1DF85F62D5E6C30976A39C38CCA87DAB7E859D6C0FC9A476FA0`. 내부 SHA-256 352/352, 외부 ZIP·관리자·updater 3/3 검증. ZIP 파일 경로 353개는 기존 Beta 15 패키지와 동일하며 전체 실행 파일, ASAR, 테스트 프로필은 포함하지 않았다. 모든 기존 third-party, Rust standard-library 및 supplement provenance license/attribution 파일을 보존했다.
- 상세 출처 대조: `validation-evidence\beta16-final-20261204\SOURCE_COMMIT_ALIGNMENT.txt`. 기준 HEAD `091d36a9e87c6b8fab2e5d4cbfd29d7a91e93bfb`은 배포 커밋이 아니다. 아직 릴리스 커밋이 없어 미래 커밋과의 동등성은 미확정이며 공개 전에 해당 커밋 입력과 다시 비교해야 한다.
- `docs/releases/dino-v0.2.0-beta.16.md`, `docs/USER_GUIDE.md`, `validation-evidence\beta16-final-20261204\RELEASE_NOTES.md` 갱신. 커밋·푸시·공개 배포는 하지 않았다. 실제 GUI·공급원 전환 및 재생·실작품 자동분류·Beta 15→16 온라인 교체·전체 회귀는 미검증이며 03 신규 적용 차단은 유지한다.

## Beta 16 공개 prerelease — 2026-12-04

- 릴리스: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-beta.16. `dino-v0.2.0-beta.16`은 `2523d82c9e76ea5e1f4860c52f17b218c2eedcf4`를 가리키고 prerelease=true, draft=false.
- `main`에 `1a376239a071049b27157d9fb02ff19b428cdd46` (`Release DinoPatch v0.2.0-beta.16`) 및 `2523d82c9e76ea5e1f4860c52f17b218c2eedcf4` (`Preserve Beta 16 embedded input bytes`)를 정상 푸시했다. 원격 main은 대상 SHA와 일치한다.
- 공개 자산 4개: ZIP 4,811,286 bytes / SHA-256 `1FD6E2AB989FC1284DC27DFA46B7DD3CAC6C9521C83E3B9E28520D81653A3D60`; manager 8,354,304 bytes / `DBD06F70617970F433B1C1B2061FFC39086FF8D4C23165C038E0BF9E68F3602B`; updater 605,696 bytes / `11284893A7C4FA4860834FEA323183DD091B12C118BE6FBB651A772C39640DE1`; SHA256SUMS.txt 287 bytes / `4E1B7B80F821B4904B7247B43AAAEB15603F40E98C41504F323C2E4B9533491F`. GitHub API digest 및 직접 공개 다운로드 SHA-256가 전부 일치.
- Beta 15 공개 관리자 8,350,720 bytes / SHA-256 `87DCBA531F12ABCED12CDF2FF2E8E1CEDA3BEAA12FA20E4DD57C1CB8F9AADC20`의 읽기 전용 `inspect-update-metadata` 프로브가 Beta 16 관리자 자산을 `METADATA_ONLY` 후보로 반환했고 자동 설치=false. 실행 중 프로필 경로는 이 증거 폴더 아래 임시 테스트 경로였으며 파일 생성은 없었다.
- `src/adult-catalog.css`, `electron/adult-catalog-metadata.cjs`의 checkout 개행 불일치를 `.gitattributes`의 `-text`로 고쳤다. 최종 커밋 인덱스에서 Windows checkout 규칙으로 재생성한 19/19 빌드 입력이 빌드 기록 SHA-256과 정확히 일치한다.
- 푸시한 커밋 SHA에 대한 GitHub Actions runs 조회 결과 0건. workflow 파일은 수정하지 않았다. 공개 직접 다운로드 증거는 `validation-evidence\beta16-final-20261204\publication-verify-2523d82\`에 있다.
- 실제 LilacAnime GUI·공급원 재생·실작품 자동 분류·실제 온라인 바이너리 교체는 미검증. 패치 03 신규 적용은 차단 상태 유지. 다른 사전 미커밋 변경 및 검증 자료는 스테이징하지 않고 보존했다.

## Beta 17 최종 로컬 후보 및 정식 출시 게이트 — 2026-12-04

- **Beta 17 진행 사유:** AniList 제목 검색 응답 처리에서 실제 결함을 확인했다. GraphQL root alias인 `data.search0`가 이미 `Page` 객체인데 구현이 존재하지 않는 `data.search0.Page`를 읽어, 외부 ID가 없는 작품의 제목 기반 메타데이터 대조가 실패했다. `electron/adult-catalog-metadata.cjs`를 실제 응답 구조에 맞게 수정하고 합성 fixture도 실제 GraphQL 모양으로 교정했다.
- 실제 공개 AniList 메타데이터의 제목·연도·형식 일치 조회가 성공했고, source ID 연결 및 명시적 Hentai 장르 근거를 확인했다. 성적 영상·이미지는 수집하지 않았다. 이것은 메타데이터 경로 검증이며 실제 GUI 분류 표시 검증은 아니다.
- 신규 지문: 02 r7 `007460A44A647E169E1FC3B6D3F7FBE477FDFC9A08315A8C31526FDD57746688`; 01+02 r11 `57C61703979A30C0CFDD00BCB2C2A68D16EDD5666090229F02197EC222879B51`. 기존 r1–r10 이력을 유지했다. 01 r5 `EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76`은 변경되지 않았다. 신규 Patch 03은 계속 차단한다.
- Release EXE 생성 ASAR 메타데이터 계약: 02 r7 7/7, 01+02 r11 7/7. 각 preview receipt는 정확한 revision을 `registered=true`로 확인했으며 preview 자체는 모두 `installable=false`다.
- 격리 transaction E2E `validation-evidence\beta17-patch02-revision-e2e-20261204\beta17-adult-metadata-alias-e2e-results.json`: 신규 02/01+02 설치, 동일 구성 재적용, r6→r7, r10→r11, 01+02 r10→02 r7 전환, 공식 원본 복원이 통과했다. 복원 ASAR와 기존 백업은 공식 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`와 일치했고 격리 sentinel을 유지했다. 실제 LilacAnime 실행 파일은 실행하지 않았다.
- Node 관련 집중 테스트 20/20, 새 02 및 01+02 ASAR metadata 계약 각각 7/7, revision registry Rust 단위 테스트 2개, 격리 transaction E2E 1개가 통과했다. 전체 Rust/Node 회귀는 수행하지 않았다.
- Beta 17 Release: `validation-evidence\beta17-final-20261204\build\`. Rust/Cargo 1.100.1 MSVC x64, `-C target-feature=+crt-static`. 관리자 8,355,840 bytes / SHA-256 `7F48B7705019D94A534584D3FA85FF4FD54062114D42026DE47DE79A33839131`; updater 605,696 bytes / SHA-256 `39CDE2E902371ABA7AF06126A2505B7997CF1B716BBCCF9304A9B7FC34CCF97F`. 관리자 `info`는 beta.17, updater 바이너리도 beta.17 버전 문자열을 포함한다. PE x64, manager GUI/updater CUI subsystem 및 동적 MSVC CRT import 없음.
- 초기 긴 Cargo 대상 경로 시도에서 생성된 사용하지 않는 캐시 `tools\dino-patch-manager\native-rust\validation-evidence\beta17-rc-readiness-20261204\cargo-target`는 598,527,306 bytes다. 실제 경로·소유·reparse point를 확인했지만 재귀 삭제 명령은 도구 실행 정책에 의해 차단되어 보존 중이다. 최종 빌드는 `validation-evidence\b17t`를 사용한다.
- Release manager의 공식 원본 선택 프리뷰는 01 r5, 02 r7, 01+02 r11 지문과 일치했다. 읽기 전용 Release `inspect`는 E2E 전용 APPDATA 아래 복원된 ASAR(공식 원본 SHA)을 `UNPATCHED`로 확인했다.
- 최종 로컬 패키지: `validation-evidence\beta17-final-20261204\publication-candidate\DinoPatch-v0.2.0-beta.17-Windows-x64.zip`, 4,811,806 bytes, SHA-256 `E4412F72817285BD0599D4A70D4CFFD6040C66CC1BA4D32D4F0F4D15BD7E40CB`. 내부 352/352 및 외부 ZIP/관리자/updater 3/3 체크섬 통과. 기존 라이선스·저작권·출처 자료를 보존했고 LilacAnime 실행 파일과 전체 app.asar는 포함하지 않았다. provenance, 21개 빌드 입력 SHA 및 source/commit alignment 기록은 `validation-evidence\beta17-final-20261204\`에 있다.
- 작업은 기준 HEAD `2523d82c9e76ea5e1f4860c52f17b218c2eedcf4`의 dirty working tree에서 이뤄졌다. 기존 사용자 변경은 보존했고 커밋·푸시·태그·공개 릴리스는 하지 않았다. 따라서 이 로컬 패키지와 향후 릴리스 커밋의 소스 정합성은 아직 성립하지 않는다.

### v0.2.0 RC 진입 판정: BLOCKED

| 출시 게이트 | 현재 상태 | 근거 / 남은 일 |
|---|---|---|
| 패치 지문·등록 및 preview 차단 | PASS | 01 r5, 02 r7, 01+02 r11. preview `installable=false`. |
| 영향 조합 신규 설치·재적용·전환·복원 | PASS | 02/01+02 격리 E2E, 공식 원본 및 백업 SHA 일치. 01 경로는 Beta16 검증 재사용. |
| 실제 LilacAnime GUI 및 지원 패치 기능 | NOT TESTED | 검색·공급원 전환·영상 재생 및 02 분류 UI를 실제 앱에서 확인하지 못함. |
| 실제 작품 자동 분류 | PARTIAL | 공개 AniList 메타데이터 어댑터·정확 식별 계약은 확인; 실제 공급원 작품의 GUI 분류는 미검증. |
| 전체 Rust 및 Node 회귀 | NOT TESTED | RC 필수 전체 회귀를 수행해야 함. ignored/skipped는 통과로 계산하지 않음. |
| 실제 온라인 updater 다운로드·교체·재실행·복구 | NOT TESTED | 공개 Beta17이 없고 바이너리 교체 경로를 실행하지 않음. |
| Patch 03 정식 지원 | EXCLUDED | 실제 재생 검증 전 신규 적용 차단 유지. v0.2.0의 기본 01/02 범위를 무기한 막지 않으며, 실제 검증 전에는 지원 목록에서 제외. |
| 최종 빌드와 향후 릴리스 커밋 정합성 | NOT ESTABLISHED | 현재 빌드는 dirty tree에서 생성됨. 공개 후보 커밋 승인 후 빌드 입력을 byte-for-byte 대조하고 필요하면 재빌드해야 함. |

RC는 실제 GUI/지원 패치 검증, 전체 회귀, 실제 온라인 updater 교체·복구, 최종 소스 정합 확인 전까지 차단한다. 미검증 항목은 통과로 간주하지 않는다. 추가 베타는 출시 차단 중대 결함이 새로 확인될 때만 고려하며, Beta 17은 이번에 재현·수정된 Patch 02 결함을 반영한 마지막 로컬 베타 후보로 취급한다.

## Beta 17 공개 및 RC 최종 검사 — 2026-12-04

- 공개 prerelease: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-beta.17. `main` 및 `dino-v0.2.0-beta.17` 태그는 `d3e16db3cdf8478ce33440087bf55703f23e65dc`를 가리킨다. 공개 자산 크기·API digest·직접 다운로드 SHA-256이 모두 일치했고 ZIP 내부 CRC 및 352개 체크섬도 통과했다. 상세 자산 표와 소스 정합성은 `validation-evidence\beta17-final-20261204\public-release-20261204\PUBLICATION_ALIGNMENT.txt`에 기록했다. 이전 `SOURCE_COMMIT_ALIGNMENT.txt`는 공개 전 로컬 후보 기록으로 보존하고 최신 판정 링크를 추가했다.
- 지원 신규 설치 개정판은 01 r5, 02 r7, 01+02 r11이다. Patch 03 신규 설치 차단 및 기존 개정판 인식·복원 호환성은 유지한다.
- RC 사전 회귀에서 오래된 revision 테스트 기대값, 존재하지 않는 과거 workflow 파일 의존성, 현재 03 명칭 기대값, 회차 계약 fixture의 필수 시즌/더빙 메타데이터 누락을 확인했다. 로컬 테스트·preflight만 현재 Beta 17 계약과 맞췄으며 제품 패치 동작 기준이나 안전 검사를 낮추지 않았다. 해당 변경은 공개 커밋에 포함되지 않았다.
- 전체 Node 검사: 800개 중 787 pass, 0 fail, 13 skipped. skipped는 통과로 세지 않았다. 로그: `validation-evidence\beta17-final-20261204\rc-verification-20261204\node-full-regression-final.log`.
- Rust 전체 대상 회귀는 검증된 장시간 revision E2E를 따로 분리해 실행했다. 나머지 대상은 127 pass/0 fail/4 ignored, 23 pass/0 fail, composition target 45 pass/0 fail/11 ignored/1 filtered. 분리 실행한 `beta17_patch_revisions_install_transition_and_restore`는 1 pass/0 fail이었다. ignored/filtered는 통과로 세지 않았다. 로그: `validation-evidence\beta17-final-20261204\rc-verification-20261204\rust-full-regression-except-verified-e2e.log`; E2E 결과: `validation-evidence\beta17-rc-install-e2e-20261204\beta17-patch-revision-results.json`.
- 격리 E2E는 이전 01 r4 및 01+02 r10에서 r5/r11 전환, 신규 적용, 동일 구성 재적용, 조합 축소, 공식 원본 복원을 확인했다. 복원 원본 SHA-256은 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`와 일치했다. 이전 별도 02 revision E2E 기록도 재사용했다. 실제 LilacAnime 실행 파일은 실행하지 않았다.
- 공개 Beta 16 관리자의 읽기 전용 updater probe는 Beta 17을 `METADATA_ONLY` 업데이트 후보로 인식했다. 관리자 다운로드, updater 교체, 재실행, 중단 복구는 실행하지 않아 온라인 업데이트 완료로 판정하지 않는다.
- **v0.2.0-rc.1 진입: BLOCKED.** 실제 지원 패치 GUI 동작, 공급원 연결 및 영상 재생, 실제 분류 화면, 실제 온라인 다운로드·바이너리 교체·재실행·복구와 설정 보존을 확인하지 못했다. 전체 회귀에도 Node 13 skipped와 Rust ignored/filtered 항목이 남아 있다. 사용자 지침대로 GUI 오류 267 복구를 반복하지 않았으므로 이 항목들을 RC 통과로 대체하지 않았다. 따라서 이번에는 RC 빌드하지 않았다.
- Beta 17 공개 후의 테스트/preflight/E2E fixture 유지보수 변경 및 기존 사용자 미커밋 변경은 작업 트리에 보존되어 있다. 이 변경은 Beta 17 바이너리나 공개 소스에 반영된 것으로 주장하지 않으며, 커밋·푸시·RC/정식 공개 배포도 수행하지 않았다.

## RC 차단 항목 재검사 — 2026-12-04

- **Node 건너뜀 13개 분류 및 보완:** 전부 `tests/patch03-clean-source.contract.test.cjs`에서 패치된 런타임 트리/ASAR 입력 환경변수가 없어서 건너뛴 검색·IPC·상세 공급원 선택 계약이었다. 공개 Beta 17에서 생성된 01+02 preview ASAR를 `PATCH03_SOURCE_ASAR`로 지정해 동일 파일을 실행했고 13/13 통과, skipped 0이었다. 기존 전체 로그는 787 pass/13 skipped이며, 이를 별도 13/13 실행과 합쳐 800개 고유 테스트가 모두 실제 실행된 증거로 본다. 단일 `npm test` 무건너뜀 실행으로 표현하지 않는다. 결과: `validation-evidence\beta17-final-20261204\rc-verification-20261204\node-01-02-asar-contract-20261204.log`.
- **Rust 무시 15개 분류:** ① bounded read-only test-copy inspect 1개는 실제 테스트 복사본의 격리 APPDATA를 지정해 별도 실행하여 통과했다. 검사 당시 ASAR 및 테스트 데이터 파일은 전후 동일했다. ② composition target의 preview/조합 E2E 8개는 과거 r1/r2/bridge/Beta13/Beta15/Beta17 preview fixture를 요구한다. 현재 베타의 r5/r7/r11 설치·재적용·전환·복원은 기존 Beta16/17 E2E 증거를 재사용하고, Beta17의 01+02 ASAR 계약은 Node에서 이번에 실행했다. `seven_compositions_install_independently_and_follow_requested_transitions`는 현재 차단된 03 신규 설치까지 요구하므로 정식 지원 검사에서 제외했다. ③ transaction 격리 E2E 3개는 두 Rust 대상에서 같은 본문이 컴파일되어 ignore 집계에는 6건으로 나타난다. 그중 구형 r3→r4 및 전체 공식 archive 테스트는 현행 개정판 E2E와 과거 증거로 대체했고, 03 구형 기록 전환 테스트의 Beta9 전용 fixture 파일은 현재 증거 폴더에 없어 실행하지 않았다. 03 legacy 기록은 아래 실제 관리자 복원 시험으로 별도 확인했다. ignored 결과를 pass로 세지 않았다.
- 별도 read-only inspect 당시 Beta17 관리자는 테스트 복사본의 기존 `01+02+03` legacy 기록(`revisionId` 없음)을 `APPLIED`로 인식했다. 이후 공개 Beta17 관리자 CLI의 `uninstall <test-copy>`를 테스트 복사본에만 실행했다. 테스트 ASAR는 적용본 SHA `A253DA2F71EBE4AB46F487B115706FA5919BEB063490D9C80E27671DA8C95647`에서 공식 원본 SHA `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`로 복원됐고 백업도 동일 SHA를 유지했다. 뒤이어 같은 Release EXE의 read-only `inspect`가 `UNPATCHED`, `manualUninstall=true`, 기존 composition ID `01+02+03`을 반환했다. 테스트 앱 실행이나 실제 `D:\LilacAnime` 변경은 없었다. 결과 JSON: `validation-evidence\beta17-final-20261204\rc-verification-20261204\beta17-manager-test-copy-inspect-final-20261204.json`.
- 최초 복원 실행 전 PowerShell 사전검사는 state target의 Win32 `\\?\` prefix를 정규화하지 못해 파일을 건드리기 전에 중단했다. prefix를 검증해 정확히 테스트 루트임을 확인한 후 진행했고, 이 차이는 기록 경로 표기였다. 관리자 명령 뒤 ASAR/백업 해시와 Release inspect로 결과를 독립 확인했다.
- **현재 RC 판정은 여전히 BLOCKED:** 실제 지원 01/02/01+02 GUI 흐름 및 검색 결과·상세·회차·재생, 실제 작품 분류 UI와 수동 분류, 실제 온라인 updater의 공개 다운로드·승인·manager/updater 교체·재실행·복구 및 설정 보존은 미검증이다. Beta16→17은 metadata-only 후보 인식까지만 확인했다. GUI 런타임 오류 267을 다시 복구하거나 업데이트 승인 경로를 직접 우회하지 않았다.
- 테스트 복사본은 이제 공식 원본 상태이며 테스트 전용 APPDATA 기록은 `UNPATCHED`다. 사용자가 제공한 일반 프로필과 실제 설치본에는 쓰지 않았다. 실제 앱을 같은 Windows 사용자로 실행하면 Electron Known Folder 쓰기가 일반 프로필에 닿을 수 있으므로, 이를 막을 수 있는 이미 허용된 별도 테스트 계정/격리 프로필 또는 정상 작동하는 승인된 GUI 런타임이 확보되기 전에는 앱 GUI 검증을 시작하지 않는다. updater 실제 교체도 사용자 승인 흐름을 유지하는 해당 테스트 실행 경로가 필요하다.
- 이에 따라 v0.2.0-rc.1 빌드는 진행하지 않았다. 추가 코드 변경, RC 빌드, 커밋·푸시·공개 배포는 수행하지 않았다.

## v0.2.0 정식 출시 최종 판정 — 2026-12-04

### 최종 상태: ENVIRONMENT_BLOCKED

- 정식 신규 설치 지원 범위는 01 r5, 02 r7, 01+02 r11로 동결한다. 기존 revision 인식과 공식 원본 복원은 유지한다. Patch 03 신규 설치는 제외하고 개발 재개나 활성화를 하지 않는다.
- **검증 완료/재사용 가능:** Beta17 공개 자산과 build/source alignment 확인. Node 회귀 787개 pass 후 환경변수 때문에 건너뛴 13개 계약을 생성된 01+02 Beta17 ASAR로 실행해 추가 13/13 pass. 따라서 고유 Node 테스트 800개가 로그 여러 개에 나뉘어 실행됐으며 실패는 없다. Rust 전체 대상 중 비-ignore 테스트는 127+23+45 pass, 실패 0; 별도 Beta17 현재 revision 설치·전환 E2E 1 pass, release read-only test-copy 검사 1 pass. Beta16/17의 별도 02 및 composition E2E 증거를 재사용했다.
- 원래 Rust ignore 15개는 모두 분류했다. test-copy bounded inspector 1개는 별도 실행해 통과했다. 과거 조합 preview 및 r1/r2/bridge/Beta13/Beta15 경로 검사는 fixture 의존이며, 현재 조합에 대한 더 최신 E2E를 재사용했다. 모든 7조합을 요구하는 테스트는 현재 지원하지 않는 03 신규 설치까지 포함해 제외했다. Beta9 03 transition 전용 ASAR fixture는 없어서 구형 전 조합 시나리오는 다시 실행하지 않았다. ignore/skip 상태를 pass로 계산하지 않았다.
- 공개 Beta17 관리자 CLI가 테스트 복사본의 구형 01+02+03 적용 기록을 인식하고 해제했다. 테스트 복사본의 app.asar 및 백업 모두 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`이며 Release `inspect`는 `UNPATCHED`다. 이 과정에서 실제 `D:\LilacAnime` 및 일반 사용자 프로필에는 쓰지 않았다.

### 정식 출시 필수 항목 중 환경으로 미실행

- 실제 LilacAnime GUI의 01 검색 결과·공급원 전환·상세·회차·재생과 02의 실제 자동/수동 분류 화면은 확인하지 못했다.
- 실제 Beta16→Beta17 온라인 updater 자산 다운로드·사용자 승인·관리자 및 updater 교체·재실행·실패 복구·설정 보존은 확인하지 못했다. 공개 업데이트 후보는 `METADATA_ONLY` 조회까지만 확인했다.
- 차단 원인: 기존 Codex Computer Use helper와 대체 helper가 OS 오류 267로 시작하지 못했다는 기존 기록이 있고, 현재 작업 지침은 오류 복구 반복과 실행 정책 우회를 금지한다. 동일 Windows 사용자로 테스트 앱을 직접 실행하면 Known Folder 쓰기가 일반 프로필로 갈 가능성도 남아 있다. 테스트 복사본 분리와 APPDATA/TEMP 변수만으로는 이를 막지 못한다.
- 최소 재개 조건: OS 오류 267 경로를 우회하지 않아도 되는 정상 작동 승인 GUI 제어 런타임, 그리고 Windows Known Folder까지 일반 사용자 프로필과 분리된 기존 승인 테스트 사용자/환경. Online updater 검증에는 이 환경 안의 테스트 전용 Beta16 관리자·updater와 정상적인 사용자 승인 UI 흐름도 필요하다. 승인 토큰이나 안전 검사를 직접 우회하는 실행은 허용하지 않는다.
- 실제 기능 오류는 이번 검증에서 재현되지 않았다. 따라서 판정은 `RELEASE_BLOCKER`가 아니라 `ENVIRONMENT_BLOCKED`다. 필수 실동작 검증이 남았으므로 `RC_READY`도 아니다.
- Beta 18과 `v0.2.0-rc.1` 산출물은 만들지 않았다. 신규 기능, 제품 코드 수정, 커밋, 푸시, 태그 및 공개 배포도 수행하지 않았다.

## 2026-12-04 저무결성 임시 GUI 격리 시도

- Windows Sandbox나 새 계정 없이 Windows Mandatory Integrity Control을 task-temp 안에서 검증했다. 저무결성 `cmd.exe`의 토큰은 `Low Mandatory Level`이었고, Low 라벨 시험 폴더에는 쓰기가 성공했으며 Medium 라벨 시험 폴더에는 `Access is denied`가 확인됐다.
- `LilacAnime-Test` 84개 파일, 541,272,530바이트를 `%USERPROFILE%\.codex\task-temp\01a05087-925b-7830-842a-9f512e50c3cf\lilac-rc-isolated`로 복사했다. 실행 파일과 `resources\app.asar` SHA-256은 원본과 일치했고, 앱 복사본 및 임시 프로필에만 Low 무결성 라벨을 적용했다.
- 공개 Beta17 `dino-native-manager.exe` SHA-256이 릴리스 체크섬과 일치함을 확인하고, APPDATA/LOCALAPPDATA/TEMP/USERPROFILE을 task-temp 프로필로 지정해 Low 무결성으로 실행했다. 생성된 관리자 프로필 경로는 task-temp 아래에서 확인했다.
- Computer Use가 관리자 창 제목을 반환했지만 화면 캡처는 재조회와 창 활성화 후에도 무관한 Chrome 화면을 보여줬다. 잘못된 창 조작을 피하려고 관리자 패치 적용과 LilacAnime 실행은 하지 않았다. 관리자는 정상 종료했다.
- 다른 승인 UI 런타임 `mcp__cua_repl`에서는 창 올리기 후 관리자 화면과 task-temp 설치 경로가 정확히 보였다. 그러나 읽기 전용 `상태 검사` 클릭은 “user input was detected in this window”로 거부됐고, 안내에 따라 상태를 새로 읽은 다음에는 “foreground window did not report a process id”가 반환됐다. 이후 관리자 프로세스가 종료된 것을 확인했다. 다시 실행하거나 UI 입력을 우회하지 않았다.
- 기존 `LilacAnime-Test\resources\app.asar`와 임시 복사본 ASAR 모두 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`를 유지한다. 실제 설치본과 프로젝트 소스는 수정하지 않았고 기존 Git 변경도 보존했다.
- 제한: 저무결성은 Medium 이상 객체 쓰기를 차단하지만 사용자 프로필의 `LocalLow`, `Temp`, `Downloads`는 Low 라벨이다. 앱 환경변수를 task-temp로 돌린 이 시험만으로 임의 Known Folder 쓰기까지 전부 차단된다고 볼 수 없다. 따라서 대안 격리 프로브는 통과했으나 실제 GUI 및 updater 검증은 여전히 `ENVIRONMENT_BLOCKED`다. 후속 작업은 올바른 앱 화면을 캡처하는 승인 GUI 경로를 확보한 뒤 task-temp 테스트 사본만 대상으로 이어간다.

## v0.2.0-rc.1 로컬 출시 후보 — 2026-12-04

- 최신 사용자 지침에 따라 RC를 실제 사용자 환경 최종 검증용 후보로 정의했다. 이전의 정식 출시 수준 RC 게이트는 이 로컬 RC 단계에 적용하지 않는다. Beta 17은 마지막 베타로 유지하며, v0.2.0 정식 출시는 필수 실사용 검증 완료 전까지 보류한다.
- 제품 동작 변경 없이 `Cargo.toml`, `Cargo.lock`, 사용자 안내와 RC 문서의 버전/설명만 `0.2.0-rc.1`로 갱신했다. 01 r5, 02 r7, 01+02 r11을 유지하고 Patch 03 신규 설치를 계속 차단했다.
- Release 빌드: Rust/Cargo 1.100.1 MSVC x64, `-C target-feature=+crt-static`, `--offline --locked`, 전용 target `validation-evidence\rc1t`. 빌드 입력 27개를 다시 해시했고, 실행 바이너리 버전 및 세 등록 패치 지문을 읽기 전용으로 확인했다.
- 로컬 패키지: `validation-evidence\rc1-local-20261204\DinoPatch-v0.2.0-rc.1-Windows-x64.zip` — 4,811,119 bytes, SHA-256 `84B7990741F51DD1DC1A1C137A354A9C7B0C6269AB883DA89BDB234090D62CB3`. Manager 8,355,840 bytes / `F0F062FEB04E53B039E1DDD54399F5CF6B719FFAB3260DAF7990CBDED2D391B4`; updater 605,696 bytes / `B98CFEE31CFDD00EB607C8373BCD9FDC943942D59EF6FD4DB1FA7AC2D50589F9`. 내부 파일 해시 352개, ZIP 항목 353개 및 외부 체크섬 3/3 일치.
- 자동 회귀와 격리 설치·전환·재적용·복원은 Beta 17에서 통과한 동일 조건의 증거를 재사용했다. 버전/문서만 변경되어 전체 회귀를 다시 돌리지 않았다. RC Release 자체 빌드, manager `info`, 패치 프리뷰 지문과 패키지 체크섬은 이번에 확인했다.
- 실제 GUI, 공급원 재생/회차 전환, 실제 분류 화면, 온라인 updater 다운로드·교체·재실행·실패 복구는 미검증이다. 이 미검증 상태를 RC 패키지에서 명시했다. 실제 앱 또는 사용자 프로필은 실행·수정하지 않았다.
- 최종 상태: **RC_READY — 로컬 RC 패키지 완료, 실사용 검증은 RC 사용자 단계에 남음.** 커밋, 푸시, 태그, 공개 배포는 하지 않았다. 자세한 provenance, 입력 해시와 소스 정합성은 `validation-evidence\rc1-local-20261204\`에 있다.

## 2026-12-04 AppContainer 격리 재검사 후속

- 현재 handoff의 최신 상태를 재확인했다. 로컬 `v0.2.0-rc.1` ZIP과 빌드 산출물은 이미 존재하며, 이 후속 작업에서는 재빌드하거나 수정하지 않았다. 로컬 후보 상태 `RC_READY`와 정식 출시의 실동작 검증 보류 상태를 구분한다.
- Semble 검색은 저장소 20,000 청크 제한으로 실패했다. 자동 색인 한도를 넓히지 않고 특정 파일을 읽는 로컬 fallback을 사용했다. `electron/updater.cjs`의 `RELEASES`는 `null`이고 `electron/main.cjs`는 feed URL 없이 updater를 만든다. 따라서 제품 Electron 설치 프로그램 updater는 비활성이다. 이것은 Rust native manager의 Beta16→17 online update 흐름과 별개이며, 그 흐름은 이번에도 실동작 검증하지 않았다.
- Windows AppContainer 프로필을 만들었을 때 `GetAppContainerFolderPath`는 `LOCALAPPDATA` 환경변수 재지정과 무관하게 사용자의 `AppData\Local\Packages\codexlilacpatchtest-01a05087-b\AC`를 반환했다. 이는 OS가 관리하는 해당 AppContainer의 전용 폴더다. 시험 프로필은 공식 `DeleteAppContainerProfile` API로 삭제했고, 경로 부재를 확인했다.
- 자식 PowerShell 토큰에서 `AppContainer=true`는 확인했지만 자식은 종료 코드 1로 끝났고 task-temp 보고서를 만들지 못했다. 따라서 일반 사용자 Known Folder 쓰기가 실제로 차단된다는 검증은 성립하지 않는다. stdout 보고를 추가한 재시도는 실행 전 도구 정책에 차단됐고, 다른 실행기로 바꾸어 우회하지 않았다.
- 마지막 상태 확인: AppContainer 프로필 없음, LilacAnime 및 `dino-native-manager` 프로세스 없음. 원본 `LilacAnime-Test\resources\app.asar`는 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`이고, task-temp의 임시 사본만 01 r5 적용 SHA-256 `EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76`이다. 임시 사본은 세션 task-temp 정리 대상이다.
- 실제 GUI 공급원 전환·회차·재생·분류와 native manager 온라인 업데이트 승인·다운로드·교체·재실행·복구는 여전히 미검증이다. 정식 출시 실사용 게이트는 미완료다. 제품 코드, RC 패키지, 커밋, 푸시 및 공개 배포는 이 후속에서 변경하지 않았다.

## v0.2.0-rc.1 공개 배포 후속 — 2026-12-04

- RC1 공개 배포 완료: `https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-rc.1`. Commit `f0f6a90053918254cc287d4950a77ecb88a52b04`, tag `dino-v0.2.0-rc.1`; 원격 `main`과 태그가 같은 커밋을 가리킨다. Draft=false, prerelease=true. 기존 Beta 릴리스와 stable v0.2.0은 변경하지 않았다.
- 빌드 입력은 빌드 시 27/27 일치했다. 공개 안내 갱신 후 현재 해시는 26/27 일치하며, 유일한 차이는 바이너리에 영향이 없는 `docs/USER_GUIDE.md`의 RC 공개 상태/검증 한계 문구다. 이 문서를 포함해 ZIP을 다시 만들었고 기존 로컬 검증 ZIP은 보존했다. 정합성 근거는 `validation-evidence\rc1-local-20261204\SOURCE_COMMIT_ALIGNMENT.txt`.
- 공개 자산 4개 API digest, 크기, 직접 다운로드 SHA-256 일치. ZIP 내부 `SHA256SUMS.txt`의 352개 파일도 모두 일치(353 ZIP 항목). 공개 ZIP SHA-256 `CDE00C28CB4F9E5A46A7D67E98ED1894F93DA66D7E4B5B69F0A5B68BAF2D7148`; manager `F0F062FEB04E53B039E1DDD54399F5CF6B719FFAB3260DAF7990CBDED2D391B4`; updater `B98CFEE31CFDD00EB607C8373BCD9FDC943942D59EF6FD4DB1FA7AC2D50589F9`; `SHA256SUMS.txt` `FE60476880CB319B278541AA345FBEF094502BB76109A051A6B663540162093F`.
- Beta 17 공개 manager의 읽기 전용 업데이트 후보 probe는 RC1을 `BLOCKED`로 반환했다. Beta 17 버전 파서는 `-beta.N`만 인식하고 `-rc.1` 태그는 거부한다. 실제 승인·다운로드·바이너리 교체는 시도하지 않았고 미검증이다.
- 공개 릴리스 소스 커밋에 대한 Actions 실행은 없었고 workflow는 수정하지 않았다. 기존 미커밋 변경 및 자료는 유지했다. 지원 조합은 01 r5, 02 r7, 01+02 r11이며 03 신규 적용 차단을 유지한다. 실제 GUI, 공급원 재생, 분류 화면 및 온라인 교체는 미검증; stable v0.2.0 출시는 보류한다.

## DinoPatch v0.2.0-rc.2 로컬 후보 — 2026-12-05

- 기준: `main`의 `f0f6a90053918254cc287d4950a77ecb88a52b04`. 기존 미커밋 변경을 보존했다. 커밋·푸시·태그·공개 배포는 수행하지 않았다.
- 관리자와 updater가 공유하는 버전 처리를 SemVer 숫자 비교로 수정했다. Beta·RC·정식 버전 순서, 릴리스 prerelease/draft 일치, 중복 우선순위, 채널 정책을 검사한다. GUI의 업데이트 문구를 일반화하고 Beta 17/RC1에서 RC2로 처음 전환하는 안내를 추가했다. RC2 관리자와 updater는 새 폴더에서 함께 사용하고 기존 표식·저널은 복사하지 않는다. 같은 Windows 계정의 GUI 설정은 APPDATA에 남고, ASAR 기록·백업은 LilacAnime 설치 대상 경로에 연결된다.
- Rust 집중 검사: 관리자 GUI/단위 136 통과·4 무시, updater 32 통과. 전체 검사에서는 `DINO_BETA17_REVISION_E2E_ROOT` 미설정으로 `beta17_patch_revisions_install_transition_and_restore` 설치 조합 테스트가 중단됐다. 테스트 조건을 완화하지 않았다. Node 패치 동작은 바뀌지 않아 Node 검사는 재실행하지 않았다.
- 공개 다운로드 보관본 Beta 17·RC1 관리자 EXE는 저장된 GitHub API digest와 일치했다. 두 바이너리는 읽기 전용 `inspect-update-metadata`에 합성 RC2 메타데이터를 넣었을 때 모두 `BLOCKED`를 반환했다. 신규 RC2 관리자 `info`는 `0.2.0-rc.2`를 보고했고, 합성 RC3 후보를 메타데이터 전용으로 찾았으며 자동 적용은 꺼져 있었다.
- Rust/Cargo 1.100.1 기반 Windows x64 MSVC static CRT 로컬 빌드 성공. 관리자 SHA-256 `2710844F6C91F97AEFCDE80EBB96C5EEF32CC99B38B32F5692A5B929A0A5F7EC`; updater SHA-256 `CCF1677ADA97EA0104F4AE660989BD46F9DD442F866496BB77E1E61BC254D238`. ZIP SHA-256 `67D5D543B3085AEAED85CCCE3510B452EB898437F16A412DD670ED4C1A119ABD`; 내부 354/354, 외부 3/3 체크섬 통과.
- 패치 01 r5, 02 r7, 01+02 r11을 유지하고 03 신규 적용을 계속 차단한다. 패치 생성·등록 관련 입력은 RC1 기록과 일치해 ASAR를 재생성하지 않았다. 실제 GUI·공급원 검색/재생·분류 화면과 공개 RC2 온라인 업데이트 교체/복구는 미검증이다.
- 산출물 및 빌드 입력·소스 정합성·시험·provenance 기록: `validation-evidence/rc2-local-20261205/`. 빌드는 현재 미커밋 작업 트리에서 수행했으며, RC2 커밋과 일치한다고 주장하지 않는다.

## v0.2.0-rc.2 최종 공개 준비 점검 — 2026-12-05

- 기존 `DINO_BETA17_REVISION_E2E_ROOT` 차단은 테스트 fixture 부재가 아니라 실행 출력 경로 변수가 없어서 발생한 것이었다. 테스트 코드가 요구한 기존 공식 원본 ASAR, Beta 15 01 r4, Beta 16 01+02 r10 fixture를 각 고정 SHA-256과 대조해 유효함을 확인하고, 테스트가 요구하는 새 증거 경로와 격리 APPDATA를 지정해 해당 E2E 한 건만 실행했다.
- `beta17_patch_revisions_install_transition_and_restore`: 1 통과, 0 실패, 0 무시, 305.45초. 01 r4→r5, 신규 01+02 r11, 01+02 r10→r11, 동일 구성 재적용, 구성 전환, 공식 원본 복원과 보존된 원본 백업 SHA-256, 격리 APPDATA sentinel을 확인했다. LilacAnime 실행 파일을 시작하지 않았고 실제 사용자 설치본/프로필은 사용하지 않았다.
- RC2 경로 테스트 근거는 관리자 136 통과/4 ignored, updater 32 통과를 기록한 집중 시험 결과에 포함된다: Beta→RC, RC→stable, stable 0.2.0→0.2.1, stable 채널의 prerelease 제외, 동일/낮은 버전 차단, 릴리스 metadata 일치, 승인·표식·migration·복구 저널 왕복. 전체 Cargo 및 Node 회귀는 이번에 통째로 재실행하지 않았다.
- 사용자 전환 안내에서 DinoPatch 자체 실행 파일 롤백용 `<manager-folder>/.dino-update/backups`와 LilacAnime 원본 복원용 `%APPDATA%/DinoPatchManager/installed-asar/<target-key>/original-0.5.65.asar`를 명시적으로 구분했다. 소스 안내/릴리스 노트와 ZIP 내부 문서를 동기화했다. 기존 검증 ZIP은 `DinoPatch-v0.2.0-rc.2-Windows-x64-pre-guide-clarification.zip`으로 보존했다.
- 현재 checkout의 `BUILD_INPUT_HASHES.txt` 21개 입력은 21/21 일치하며 문서 변경은 빌드 입력이 아니다. 새 ZIP은 문서만 갱신해 4,828,508 bytes / SHA-256 `A2E5355229AF643F03EE515A62D0127F6DBAD378C2166CC5152C6388D7C033CA`; 내부 파일 해시 354/354, 외부 ZIP+관리자+updater 해시 3/3 일치. 관리자·updater 바이너리는 그대로이며 기존 SHA-256을 유지한다.
- 최종 공개 준비 상태: **BLOCKED**. RC2는 로컬 패키지와 입력 일치까지 준비됐지만, 실제 공개 대상 RC2 커밋은 아직 없다. 기존 checkout은 dirty 상태이며 사용자는 commit/push/tag/release를 별도 승인 대상으로 지정했다. 따라서 현재는 바이너리 소스와 향후 커밋의 일치를 확정할 수 없고 공개 배포도 하지 않았다. 실제 GUI/실제 공급원 재생·분류 및 온라인 다운로드·교체·실패 복구도 여전히 미검증이다.
## DinoPatch v0.2.0-rc.2 공개 배포 — 2026-12-05

- 승인된 RC2 변경을 `58dbce9de65f4b90efd319a3bc4655a37c692df6` (`Release DinoPatch v0.2.0-rc.2`)로 커밋했다. 빌드에 기록된 21개 Rust/Cargo/embedded 입력은 해당 커밋의 Windows checkout에서 21/21 SHA-256 일치했다.
- 릴리스 자산은 관리자 `2710844F6C91F97AEFCDE80EBB96C5EEF32CC99B38B32F5692A5B929A0A5F7EC`, updater `CCF1677ADA97EA0104F4AE660989BD46F9DD442F866496BB77E1E61BC254D238`, 공개 문서 반영 ZIP `48D597BCC4BBE99E53D6DCCE4DE2DE8ADA65F8AB65D6C3A02B421524367C76B4`를 사용한다. 패치 지원은 01 r5, 02 r7, 01+02 r11이며 03 신규 적용은 차단 상태다.
- 공개 prerelease: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-rc.2. main, annotated tag, 릴리스 모두 `58dbce9de65f4b90efd319a3bc4655a37c692df6`를 대상으로 한다. Draft=false, prerelease=true.
- 공개 자산 4개를 새 폴더에 직접 내려받아 GitHub API digest와 SHA-256을 각각 대조해 일치했다. ZIP 내부 354개와 외부 3개 체크섬도 통과했다. RC2 Release 관리자의 읽기 전용 공개 릴리스 조회는 더 높은 후보를 찾지 못해 동일 RC2를 재업데이트 대상으로 선택하지 않았다. 다운로드·승인·실행 파일 교체는 하지 않았다.
- 실제 GUI·공급원 재생·분류 및 온라인 바이너리 교체/복구는 미검증이다. 정식 v0.2.0 출시는 별도 승인과 필수 실사용 검증 전까지 보류한다.

## v0.2.0 정식 출시 최종 검증 — 2026-12-05

- 최종 판정: **ENVIRONMENT_BLOCKED**. 공개 RC2를 후보로 유지한다. 정상 작동하는 승인 GUI 실행 환경이 현재 확인되지 않았고, 기존 OS 오류 267 복구도 반복하지 않았다.
- 미완료 필수 항목: RC2 관리자 GUI, 01 검색·공급원 전환·회차·재생, 02 실제 자동·수동 분류 화면, 01+02 GUI 적용 상태, 설정/데이터 보존의 실사용 확인, 실제 updater 다운로드·승인·교체·재실행·실패 복구.
- 기존 읽기 전용 업데이트 메타데이터 확인 및 격리 설치·전환·복원 결과는 실동작 검증을 대체하지 않는다. 이번 최종 게이트에서는 제품 코드를 수정하거나 테스트·스크립트·환경을 추가하지 않았고, RC3 또는 정식 Release 빌드도 생성하지 않았다.
- 재개에 필요한 최소 조건: 실행 정책을 우회하지 않고 사용할 수 있는 정상 승인 GUI 제어 환경과 실제 사용자 설치본/프로필과 분리된 승인 테스트 실행 환경. 필수 동작을 확인하기 전까지 정식 `v0.2.0` 공개를 보류한다.

## RC2 실동작 검증 추가 기록 — 2026-12-05

- 공개 RC2 관리자를 테스트 데이터 내 전용 프로필 폴더에 복사하고 해시를 대조했다. 관리자 GUI 프로세스는 `LilacAnime DinoPatch` 창으로 정상 기동하고 정상 종료했다. 로그는 명시적 테스트 경로의 읽기 검사 및 CLI 적용 후 `APPLIED` 상태 갱신을 기록한다. GUI 입력은 수행하지 못했다. 승인 UI helper 초기화가 OS 오류 267로 실패하여 같은 복구를 반복하지 않았다.
- 공개 RC2 관리자 CLI로 개발용 테스트 복사본에 기본 지원 조합 01 r5를 실제 적용했다. 적용 ASAR SHA-256은 `EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76`이고 `inspect`는 `APPLIED`를 반환했다. 같은 관리자의 `uninstall` 후 테스트 ASAR와 관리자 백업은 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`로 일치했다. 테스트 설정 파일 SHA-256은 적용 전후 `970ACC1A65CC4FECE00C5F7734A07151B293AA4AF5C23B31BD584A2F0BC41339`로 유지됐다.
- 실제 `D:\LilacAnime`의 실행 파일 및 ASAR는 사전 기준값과 동일했다. 기능 테스트 복사본은 종료 상태이며 공식 ASAR로 복원됐다.
- LilacAnime 실행 파일을 테스트 전용 APPDATA/LOCALAPPDATA/TEMP/TMP, 명시적 `--user-data-dir`, loopback CDP 인수로 실행하려는 프로세스 생성 요청이 실행 정책에서 거부됐다. 거부된 요청은 실행되지 않았고, 대체 실행 경로로 우회하지 않았다. 따라서 실제 검색·공급원 전환·회차·재생, 02 실제 분류 UI, 01+02 GUI 적용 및 데이터 보존은 미검증이다.
- GitHub 공개 API에서 RC2가 최신 공개 릴리스이며 정식 `0.2.0`은 아직 공개되지 않은 것을 확인했다. 따라서 RC2에서 실제로 내려받아 교체할 상위 공개 버전이 없어 실제 온라인 다운로드·승인·교체·재실행·실패 복구는 수행하지 않았다.
- 제품 소스는 수정하지 않았고 새 테스트 스크립트, 릴리스 빌드 또는 패키지를 만들지 않았다. 판정은 계속 **ENVIRONMENT_BLOCKED**다.
- 다음 사용자 승인 후에도 앱 실행은 재시도하지 않았다. RC2 실행 파일의 프로세스 시작 요청은 도구 실행 정책에 의해 거부됐고, 별도 `@oai/sky` 및 `mcp__cua_repl` helper 시작은 OS 오류 267을 반환했다. 현재 세션은 권한 승격 승인 요청을 제공하지 않으므로 실행 정책을 우회하지 않았다. 실제 LilacAnime 앱 프로세스 및 CDP 세션은 시작되지 않았다.
- 후속 원인 확인: 현재 Codex 대화의 `projectId`는 DinoPatch 프로젝트와 일치하지만 저장된 `cwd`가 삭제된 `D:\Codex-Coding-Folder\LilacAnime-Player`로 남아 있다. 실제 DinoPatch main checkout은 존재한다. 이를 대화에 연결하는 두 지원 도구는 해당 checkout이 “registered linked Git worktree”가 아니라며 거부했고, 현재 도구 목록에는 대화 `cwd`를 직접 바꾸는 API가 없다. 이 문제는 프로젝트 코드나 테스트 앱 파일의 문제가 아니다.
- 사용자의 “되어있는데” 이후 재확인에서도 프로젝트 연결은 DinoPatch지만 thread `cwd`는 이전 `LilacAnime-Player`로 남아 있었고, `@oai/sky` helper 시작은 다시 OS 오류 267을 반환했다. UI 런타임과 실제 앱은 실행되지 않았다.

## RC2 실동작 검증 마무리 — 2026-12-05

- 사용자가 테스트 앱을 정상 종료했다고 확인한 뒤 프로세스 목록에서 테스트 경로의 `LilacAnime.exe`가 없음을 확인했다. 기존 테스트 실행 helper의 `Preflight`는 통과했고, 공개 RC2 관리자 CLI의 `uninstall` 및 `inspect`가 종료 코드 0으로 완료됐다.
- 테스트 복사본 `resources/app.asar`와 관리자 보관 `original-app.asar`는 모두 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`다. 설치 상태 JSON은 `UNPATCHED`, `originalSha256`도 같은 공식 지문이다. 테스트 ASAR 복원을 확인했다.
- `D:\LilacAnime`에는 이 작업에서 파일 쓰기를 수행하지 않았다. 현재 app.asar SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`이며, 보호 기준 파일(2026-11-23 기록)의 예상 지문 `CED9DDE5B56E2F86FCF763A3182B813D86A780BE717822DAF5CDE88A3DEB029C`과 다르다. 실제 파일 수정 시각은 2026-11-27이므로 기존 기준과의 차이는 이번 2026-12-05 검증 전에 이미 존재했다. 누가/무엇이 바꿨는지는 확인하지 않았고 현재 테스트 때문에 바뀐 것으로 보지 않는다.
- 재생 시도에서 RE:Anime 회차가 `영상 주소를 찾지 못했습니다 (응답 시간 초과).`를 반환했다. 그 요청은 재시도하지 않았다. 공식 원본과 동일 작품·공급원·회차의 런타임 대조는 완료하지 못했으므로 공급원 장애와 패치 결함을 판별하지 못했다.
- 야애니 메타데이터 UI는 실패 메시지를 표시했고 수동 재확인 1회도 같은 결과였다. 이후 동일 batch 재요청은 하지 않았다. 앱 프로필에는 오류 응답 로그가 없다. `electron/main.cjs`는 AniList HTTP/GraphQL 실패를 예외로 만들고 `electron/adult-catalog-metadata.cjs`는 모든 예외를 `available:false`로 숨겨 HTTP 상태/오류 원인을 보존하지 않는다. 별도 단일 공개 조회는 HTTP 200, GraphQL 오류 없음, `Page` alias와 `media` 목록 정상(5건)이었으나 이는 당시 성인 카탈로그 batch의 응답을 증명하지 않는다. 429·시간 초과·특정 batch 응답 오류 중 어느 것이었는지는 미확정이다.
- 테스트 프로필의 수동 제외 override는 LevelDB에 기록되어 디스크 저장은 확인했으나, 재실행 후 화면 반영은 UI 접근성 오류로 확인하지 못했다. Computer Use가 두 차례 `Accessibility state unavailable`을 반환해 해당 앱 UI 자동화를 중단했다.
- 제품 코드나 패치 지문은 수정하지 않았고 새 테스트/스크립트/빌드/릴리스도 만들지 않았다. 정식 출시 판정은 계속 **ENVIRONMENT_BLOCKED**다. 재개 시 필요한 최소 조건은 허용된 GUI 도구가 실제 테스트 창의 상태를 읽을 수 있어야 하며, 과거 AniList 오류를 확정하려면 요청 오류를 보존하는 기존 로그 또는 새 실행에서 승인된 단일 진단 경로가 필요하다.

## RC2 실패 원인 집중 진단 — 2026-12-05

- 테스트 앱은 종료 상태이며 `run-test-copy.ps1`가 확인하는 개발용 복사본의 `resources/app.asar`는 공식 원본 SHA-256 `9A5BBCDD...A08DA12`, 상태 기록은 `UNPATCHED`다. 실제 `D:\LilacAnime`는 읽기만 했고 현재 SHA-256 `5C48586F...A89786` 그대로다. 변경하지 않았다.
- 기록된 RE:Anime 오류는 `resolveStreamPage`의 FlixCloud 플레이어 페이지에서 `.m3u8`/영상 URL을 기한 내 포착하지 못한 단계다. 이는 회차 상세 연결 이후, 실제 영상 재생 시작 이전의 실패다. 당시 실패 회차 번호와 공급원 응답은 저장되지 않아 원본과 동일 회차를 비교할 수 없었다.
- 제한된 현재 공개 API 확인에서는 Frieren(기록된 AniList ID 154587) 정보와 28개 회차가 HTTP 200으로 반환됐고, 회차 1의 `/api/watch`는 404, `/api/flix`는 HTTP 200 및 FlixCloud 서버 4개를 반환했다. 이는 현재 API 조회만 확인하며 과거 실패 회차나 FlixCloud 플레이어 URL 추출/재생을 검증하지 않는다. 공급원 장애와 Patch 01 결함의 원인은 미확정이다.
- Patch 02 UI의 `available:false`는 AniList 조회 불가 상태를 표시하지만, `electron/adult-catalog-metadata.cjs`의 catch-all이 예외를 원인 정보 없이 같은 결과로 바꾼다. 과거 UI 재시도 뒤 동일 batch의 응답 코드·429·GraphQL 오류·시간 초과 로그는 없고, 실패 당시 36개 작품 목록도 보존되지 않았다. 별도의 단일 Page 검색 HTTP 200은 실패 batch의 성공 증거가 아니다. 요청 제한을 고려해 재요청하지 않았으므로 실제 원인은 미확정이며, 실패 상태에서 자동 분류를 보류한 동작 자체는 확인됐다.
- 수동 제외 override는 테스트 프로필 저장소에 기록됐다는 기존 확인을 유지한다. `src/app.js`는 재실행 시 저장된 공급원 작품 ID override를 읽어 분류에 적용한다. 관련 자동화 테스트 3개(저장된 수동 결정, 실패 메타데이터 재시도/수동 결정 보존, AniList 실패를 빈 정상 결과로 오인하지 않음)가 통과했다. 재실행 후 실제 GUI 표시 여부는 화면 접근이 되지 않아 미검증이다.
- 제품 코드와 등록 지문은 수정하지 않았다. 현재 증거로는 Patch 01 재생 결함이나 Patch 02 분류 판정 결함을 확정할 수 없다. 남은 차단은 과거의 정확한 공급원·회차/batch 입력 및 HTTP/GraphQL 오류 기록 부재와 실제 GUI 재현 불가다.
- 2026-12-05 RC2 진단 후속: Patch 02 AniList 오류를 상태별로 보존하고 한국어 화면 안내 및 제한된 진단 로그를 추가했다. 자동 재시도는 1회 요청 정책으로 제한하며 429에 반복 재시도를 하지 않는다. 02 r8 SHA-256은 `9C954E3D5A9772B565C0038E6E52624D5F219742DF3FDF4B5C88663A4FA6C306`, 01+02 r12는 `607C6F7EC65DF21D310CD6989E23B68ABD27D0A98B43A7446AD22843CDFDB338`; 01 r5 및 Patch 03 신규 설치 차단은 유지했다.
- 관련 Rust revision 및 bundle-preview 검사와 `git diff --check`는 통과했다. Node 회귀 검사는 실행 도구의 실행 제한으로 미실행이며 이를 우회하지 않았다.
- 테스트 복사본에는 r12를 적용하고 기존 `run-test-copy.ps1`로 앱을 실행했다. 홈 화면은 확인했지만 분류 탭 진입 후 Computer Use 화면이 대상 앱에서 이탈해 자동 분류 표시와 저장된 수동 제외의 재실행 후 UI 반영은 확인하지 못했다. AniList 실제 실패 원인은 여전히 미확정이다.
- 테스트 앱을 종료하고 실제 관리자 `uninstall` 경로로 복원했다. 테스트 ASAR와 원본 백업은 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`와 일치하며 상태는 `UNPATCHED`; 최종 Preflight 통과. 실제 `D:\LilacAnime`에는 쓰지 않았고 현재 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`는 이전 기준 불일치 상태 그대로 두었다.
- 출시 판정은 `ENVIRONMENT_BLOCKED` 유지: 실제 자동 분류 UI 및 재실행 후 수동 제외 표시, Node 검사 미실행, Patch 01 공급원 재생 원인 비교가 미완료다. RC3 빌드·패키징, 커밋·푸시·공개 배포는 하지 않았다.

## RC3 패치 02 최종 자동 검증 — 2026-12-05

- 직접 요청한 JS/CJS 구문 검사와 `adult-catalog-metadata` 및 source-feature Node 테스트를 일반 PowerShell 경로에서 실행했으나, 전역 `git_safety_guard.py` PreToolUse 훅이 Node runtime code execution을 사전 차단했다. 다른 런타임으로 우회하지 않아 Node 결과는 미실행이다.
- `cargo test --offline --locked --features gui patch_set::tests`: 24 passed, 0 failed. `cargo test --offline --locked --features gui release_update::tests`: manager 24 passed, updater 24 passed. Beta/RC/stable SemVer 순서와 stable 채널의 prerelease 제외 테스트가 통과했다.
- 현재 프리뷰 02 및 01+02 파일 해시는 등록 r8/r12 값과 각각 일치한다. 프리뷰 영수증은 `EXPORTED`, `installable=false`를 유지한다. 기존 격리 전환 E2E는 02 r6→r7 및 01+02 r10→r11에 고정되어 이번 r7→r8/r11→r12 전환을 검증하지 않는다. 기존 테스트 복사본에서 r12 설치 후 공식 원본 복원한 이전 결과는 이번에 ASAR/백업 해시로 재확인했지만 r11→r12 전환과 02 r8 복원 E2E의 증거는 아니다.
- 테스트 복사본 ASAR와 관리자 백업은 공식 원본 SHA-256과 일치한다. 실제 `D:\LilacAnime`는 변경하지 않았고 현재 해시도 기존 값 그대로다. 기존 앱 로그 디렉터리에는 진단 로그가 없어 실제 AniList 실패 원인을 새로 확인하지 못했다.
- Node 필수 검증 및 최신 개정판 전환 E2E가 완료되지 않아 rc.3 버전 변경, Release 빌드 및 패키징을 보류했다. RC3 준비 판정은 `BLOCKED`이며, 공개/설치 차단 제품 결함이 새로 확인된 것은 아니다.

## RC3 개정판 전환 E2E 후속 — 2026-12-05

- 기존 격리 E2E를 현재 등록 이력에 맞춰 갱신하고 Cargo 기본 `target` 및 시스템 기본 임시 경로에서 실행했다. 테스트가 만든 임시 설치본/백업은 실행 종료 때 자동 제거됐다.
- `rc2_patch02_error_diagnostics_revisions_install_upgrade_transition_and_restore`: 1 passed (505.34s). 02 r7→r8, 01+02 r11→r12, 01+02 r11→02 r8 조합 전환을 확인했다. 신규 적용, 적용 상태 검사, 같은 구성 재적용(`ALREADY_APPLIED`), 공식 원본 복원을 모두 통과했다. 각 복원 ASAR와 백업은 공식 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`와 일치했고, 선택하지 않은 패치 파일 및 03 코드가 섞이지 않았다. APPDATA sentinel도 유지됐다.
- 테스트 종료 뒤 임시 실행 폴더 부재, 테스트 복사본과 원본 백업 해시 일치, LilacAnime 프로세스 종료, 실제 사용자 설치본 SHA-256 불변을 다시 확인했다.
- 앞선 `BLOCKED` 사유 중 최신 개정판 전환 E2E는 해결됐다. Node JS/CJS 구문 및 관련 Node 회귀 검사는 전역 PreToolUse 훅이 Node runtime 실행을 차단해 계속 미실행이다. 우회하지 않았으며 이 필수 자동 검증이 통과하지 않아 v0.2.0-rc.3 버전 변경, Release 빌드 및 패키징은 여전히 보류한다.

## 전역 PreToolUse 차단 수정 후 RC3 Node 검증 — 2026-12-06

- 전역 훅의 오래된 `git_safety_guard.py` 호출 경로가 현재 브랜치 전용 정책으로 전달되도록 수정된 뒤, 일반 경로에서 Node 검사를 실행했다. `electron/adult-catalog-metadata.cjs`, `electron/main.cjs`, `src/app.js`, `tests/adult-catalog-metadata.test.cjs`, `tests/dino-beta8-source-features.test.cjs`의 `node --check`는 모두 통과했다.
- `node --test --test-concurrency=1 tests/adult-catalog-metadata.test.cjs tests/dino-beta8-source-features.test.cjs`: 24 통과, 1 실패, 1 건너뜀. 실패는 `tests/dino-beta8-source-features.test.cjs`의 `detail classification actions persist provider-scoped choices and hydrate included works`에서 발생했다. VM으로 `renderAdultCatalog` 함수만 분리한 테스트 context에 이미 `src/app.js`에 정의된 `adultCatalogDiagnosticText`가 주입되지 않아 `ReferenceError`가 발생했다. 전역 PreToolUse 차단은 재현되지 않았다.
- 본 확인에서는 제품·테스트 코드를 수정하지 않았고, RC3 버전 변경·빌드·패키징도 하지 않았다. Node 회귀 실패가 남아 있어 RC3 자동 검증은 아직 통과하지 않았다. 기존 사용자 변경은 그대로 보존했다.

## RC2 패치 02 진단 수정 및 RC3 로컬 패키지 — 2026-12-06

- Node 실행은 이번 재시도에서 실제 허용됐다. `src/app.js`, `electron/adult-catalog-metadata.cjs`, `tests/dino-beta8-source-features.test.cjs`의 구문 검사가 통과했다. 첫 집중 실행은 24 통과·1 실패·1 skip이었고 실패 원인은 제품 코드가 아니라 VM 테스트 context에 `adultCatalogDiagnosticText`를 주입하지 않은 harness 누락이었다. 테스트에 그 실제 의존성만 추가하고 재실행해 25 통과·0 실패·1 skip을 얻었다.
- `validation-evidence/current/02/combined.asar` (02 r8) 및 `validation-evidence/current/01+02/combined.asar` (01+02 r12)의 메타데이터/분류 계약을 각각 실행했다. 각 결과 25 통과·0 실패·1 skip. 지정 SHA-256은 각각 `9C954E3D5A9772B565C0038E6E52624D5F219742DF3FDF4B5C88663A4FA6C306`, `607C6F7EC65DF21D310CD6989E23B68ABD27D0A98B43A7446AD22843CDFDB338`로 등록 지문과 일치했다. skip은 03 전용 HLS baseline 검사다.
- 같은 작업의 기존 Rust 확인은 재사용했다: patch-set 24/24, manager release-update 24/24, updater release-update 24/24; r7→r8, r11→r12 및 조합 전환/공식 원본 복원 격리 E2E 1/1. 버전만 바꾼 뒤 이 테스트들은 반복하지 않았다.
- `Cargo.toml` 및 lockfile을 `0.2.0-rc.3`으로 갱신하고 Rust 1.100.1 MSVC로 Windows x64 static CRT Release를 빌드했다. Cargo 기본 `native-rust/target`을 사용했다. manager `8,380,928` bytes, SHA-256 `97CA2364B0433E7046CFD323859A1F0FA52213C3E8CA84EFC1D09DC6DFF6264E`; updater `610,816` bytes, SHA-256 `333D3CC14B640EC6B7FC8A89F5E53B0F987976B18EE75291584082DE1E987AF0`. PE는 AMD64, manager GUI/updater CUI subsystem이며 둘 다 동적 MSVC/UCRT import가 없다. manager read-only info와 updater version marker가 rc.3을 보고한다.
- 최종 ZIP `tools/dino-patch-manager/native-rust/release/current/DinoPatch-v0.2.0-rc.3-Windows-x64.zip`: `4,833,321` bytes, SHA-256 `B9BECBDE9C1C41A3D18F830C1C3C0CB66CC3F793E461FEA3891A2AC4A555D56C`. ZIP 내부 355개 항목, 외부 ZIP+EXE 체크섬 3개 검증 완료. 라이선스/출처 고지를 유지했고 LilacAnime 실행 파일·전체 ASAR·사용자 데이터는 없다. 21개 빌드 입력 SHA-256 기록과 정합성 기록도 같은 `release/current`에 저장했다.
- `git diff --check` 통과. `package-stage` 폴더는 완성 ZIP 검증에 사용했다. 정리 명령이 도구 정책으로 실행 전에 거부되어 이를 우회하지 않았으므로 이 staging 디렉터리는 `release/current/package-stage`에 남아 있다.
- 실제 GUI, 공개 AniList 조회에 의한 실제 작품 자동 분류 성공, 공급원 영상 재생, 온라인 업데이트 교체·복구는 미검증이다. 개선된 오류 구분/사용자 안내와 실제 분류 성공은 구분한다. 01 r5, 02 r8, 01+02 r12를 유지하고 03 신규 적용은 차단 상태다. 커밋·푸시·태그·공개 배포는 하지 않았다.

## RC3 공개 배포 및 RC2→RC3 실제 온라인 업데이트 — 2026-12-06

- 공개 RC3: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0-rc.3. 커밋 `3b028959bfda482fdbe011a443ea500796dade24`; `main`과 태그 대상 commit이 일치하고 공개 prerelease는 draft가 아니다. 빌드 입력 21/21이 RC3 빌드 입력 해시 및 공개 커밋과 일치했다.
- 공개 API digest, 직접 다운로드 파일 및 SHA256SUMS.txt를 대조했다. 관리자 8,380,928 bytes / `97CA2364B0433E7046CFD323859A1F0FA52213C3E8CA84EFC1D09DC6DFF6264E`, updater 610,816 bytes / `333D3CC14B640EC6B7FC8A89F5E53B0F987976B18EE75291584082DE1E987AF0`, ZIP 4,542,231 bytes / `E21C122867079DA415E0B6FC9F3E9E3041A8FB9FD77A8A9B266C30CCA348940B`, checksums file 287 bytes / SHA-256 `881F11E21194DD11F16D8CD93B6AD690D559236498947452506103312B8F1F4D`. ZIP 내부 355개 체크섬과 외부 3개 바이너리/ZIP 체크섬이 일치했다.
- 공개 RC2 관리자 및 updater를 별도 임시 시험 폴더에 배치하고, APPDATA/LOCALAPPDATA/TEMP/TMP를 시험 프로필로 지정해 실제 RC2 관리자 GUI를 실행했다. UI가 `dino-v0.2.0-rc.3`를 후보로 표시했다. 공개 관리자 다운로드 후 GitHub API SHA-256이 맞았고, GUI의 설치 승인으로 실제 교체를 진행했다. 재실행된 관리자는 UI에 `v0.2.0-rc.3` 및 최신 버전을 표시했다.
- 관리자와 updater 모두 공개 RC3 파일과 일치하는 SHA-256으로 교체됐다. 설치 표식의 manager/updater 버전과 해시가 RC3를 가리키며, 관리자 교체 저널 `COMMITTED`, updater migration `COMMITTED`, 결과 `UPDATER_COMMITTED`를 확인했다. RC2 바이너리의 안전 백업은 시험 폴더에 남아 있다.
- 격리 `app.ron` 설정 파일 SHA-256은 설치 승인 전후 `902E00F30588794FEDC41B10B70499C9CF555DF5357471F65081F0E231B74976`로 동일했다. 테스트 LilacAnime ASAR는 실행·변경하지 않았고 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`를 유지했다. 실제 `D:\LilacAnime\resources\app.asar`는 기존 기준 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 그대로였다.
- 테스트 대상은 업데이트 전 `UNPATCHED`였다. 따라서 보존할 기존 LilacAnime 패치 기록은 없었으며, 기록 보존 동작 자체는 이 온라인 업데이트에서 검증하지 않았다. 실제 업데이트 롤백 실패 주입도 수행하지 않았다. 테스트 완료 시 관리자 프로세스는 종료 상태였다.
- 이번에 RC3 공개와 RC2→RC3 성공 경로의 온라인 다운로드·digest 검증·manager 교체/재실행·updater 마이그레이션을 실제 확인했다. LilacAnime GUI/검색/영상 재생, 실제 자동 분류, 이미 패치된 설치 기록의 보존, 온라인 업데이트 실패 롤백은 여전히 미검증이다. 신규 03 적용은 계속 차단한다.

## RC3 실동작 검증 및 패치 적용 온라인 업데이트 후속 — 2026-12-06

- 테스트 앱은 종료 상태다. `D:\Codex-Coding-Folder\LilacAnime-Test\resources\app.asar`는 공식 원본 SHA-256 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`와 일치한다. 실제 `D:\LilacAnime\resources\app.asar`는 기존 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 그대로다. 테스트 manager GUI도 정상 종료했다.
- 실제 RC3 패치 적용 UI 세션에서 검색 결과를 확인했다. 영어 표기 검색은 결과 0개, 한국어 `장송의 프리렌` 검색은 5개 결과를 표시했다. 상세 화면은 `葬送のフリーレン`, 2023년 작품, Animenosub 공급원과 28개 회차를 표시했다. 1화 재생 후 플레이어 시간이 `00:00`에서 `00:48 / 25:59`로 진행해 이 회차의 실제 재생 진행은 확인했다.
- 같은 상세 화면에 기존 저장된 수동 제외가 `직접 제외 · 야애니 탭에 표시되지 않음`으로 표시됐다. 이 UI 세션에서는 자동 Hentai 분류 성공을 확인하지 않았다. 상세 화면에서 공급원 선택기는 확인되지 않아 공급원 전환은 미검증이다. 자막, 회차 전환, 설정 변경 후 재실행도 확인하지 않았다.
- 패치가 적용된 상태의 RC2→RC3 온라인 업데이트를 추가 확인하려고 기존 `.dino-update/backups`의 검증된 RC2 manager/updater 및 두 설치 표식을 같은 테스트 manager 폴더에 복원했다. 바이너리 SHA-256은 RC2 공개 값 `2710844F6C91F97AEFCDE80EBB96C5EEF32CC99B38B32F5692A5B929A0A5F7EC` 및 `CCF1677ADA97EA0104F4AE660989BD46F9DD442F866496BB77E1E61BC254D238`와 일치한다.
- RC2의 읽기 전용 `inspect`는 테스트 ASAR가 공식 원본인데도 두 기존 APPDATA 프로필에서 `PARTIAL_OR_UNKNOWN`을 반환했다. 활성 `state.json`이 `UNPATCHED / 01+02 / r12`를 기록하고 있어 r11까지만 아는 RC2가 해당 개정판 기록을 검증할 수 없다는 이유다. 기록 누락·백업 변조를 만들거나 상태 파일을 수동으로 덮어쓰지 않았고 패치 적용은 실행하지 않았다. 보존된 r11 state-history는 있지만 제품의 지원된 상태 복원 절차가 아니므로 현재 기록으로 승격하지 않았다. 따라서 패치 적용 상태 온라인 업데이트와 그 업데이트 뒤 패치 기록 보존은 미검증이다. 기존 `RC2→RC3` 온라인 성공 경로는 앞 절의 UNPATCHED 시험 결과만 유효하다.
- RC2 관리자를 다시 열어 업데이트 화면을 확인하려 했으나 Computer Use가 관리자 창의 접근성 트리와 무관한 Chrome YouTube 화면을 캡처했다. 잘못된 화면을 클릭하지 않고 중단했으며 manager는 정상 종료했다. 현재 테스트 manager 폴더는 검증된 RC2 바이너리/표식 상태다.
- Shipping RC3 updater를 호출한 격리 harness의 성공 경로는 `UPDATER_COMMITTED`까지 완료했다. 롤백 주입은 `DINO_UPDATER_TEST_FAIL_AFTER_UPDATER_SWAP`를 shipping 바이너리가 소비하지 않아 실패 조건이 발동하지 않았다. 이는 rollback 제품 결함의 재현이 아니며 shipping 바이너리의 실패 복구는 미검증이다. `updater_engine.rs`는 RC2 이후 변경되지 않았다.
- 최종 판정은 `ENVIRONMENT_BLOCKED`다. 실제 1화 재생은 PASS지만 실제 자동 분류, 공급원 전환, 패치가 적용된 RC2→RC3 업데이트/설정 보존 및 shipping updater 실패 롤백은 미검증이다. 제품 코드는 변경하지 않았고 새 RC/빌드/배포도 하지 않았다. 기존 `run-test-copy.ps1`의 앞서 기록한 최소 RC3 해시·상태 경로 보정은 유지한다.
- 이번 확인에서 만든 harness 실행 파일 `D:\Codex-Coding-Folder\LilacAnime-Test-Data\Profiles\DinoPatch-RC2-Manager\dino-native-updater-harness.exe`와 기본 `%TEMP%\dino-updater-self-test-root` 합성 시험 자료는 정리 명령이 실행 정책에 거부되어 남아 있다. 다른 방식으로 삭제를 재시도하지 않았다.

## RC3 잔여 실동작 검증 이어서 — 2026-12-06

- RC2 전용 테스트 프로필에서 공개 RC2 관리자를 사용해 01+02 r11을 실제 적용하고, 제품의 `uninstall` 경로로 공식 원본 복원을 완료했다. 적용 당시 app.asar는 `57C61703979A30C0CFDD00BCB2C2A68D16EDD5666090229F02197EC222879B51`, 원본 백업은 공식 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`였다. 다만 UI 제어가 끊겨 해당 상태에서 RC2→RC3 온라인 업데이트를 시작하지 못했다.
- RC3 r12 검증용 기존 프로필에서 관리자 창을 실행했으나 Computer Use 접근성 트리는 `LilacAnime DinoPatch` 창을 선택한 반면 캡처 화면은 ChatGPT 창이었다. 창 Raise와 상태 재조회 후에도 캡처 불일치가 지속되어 클릭하지 않고 중단했다. 따라서 이번에 r12를 다시 적용하거나 앱을 새로 실행하지 않았다.
- 종료 확인: 테스트 app.asar 및 `original-app.asar` 모두 공식 SHA `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`; 상태 기록은 `UNPATCHED / 01+02 / r12`, `pending.json` 없음. 실제 `D:\LilacAnime\resources\app.asar`는 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 유지. LilacAnime 및 DinoPatch 프로세스는 종료 상태다.
- 이 실행에서 새로 확인한 업데이트 경로는 RC2 r11 적용과 원본 복원뿐이다. r11 적용 상태 온라인 업데이트, RC3 r11 인식·r11→r12 전환은 미검증이다. 자동 Hentai 분류, 복수 공급원 작품의 전환 및 모호한 회차 차단도 이번 세션에서 확인하지 못했다. 기존에 확인된 검색, 1화 재생 진행, 수동 제외 표시는 앞선 기록을 재사용한다.
- 기존 격리 updater recovery 테스트 기록은 그대로 재사용한다. Shipping RC3 바이너리의 실패 주입은 테스트 훅이 없어 발동하지 않으므로 실제 Release 실패 롤백은 미검증으로 남긴다. 제품 코드 변경, 새 빌드 및 패키징은 하지 않았다.
- 최종 판정은 `ENVIRONMENT_BLOCKED`. 필수 실동작 검증이 남아 있으므로 정식 v0.2.0 로컬 빌드는 준비하지 않았다. 필요한 최소 조건은 관리자 화면을 올바르게 캡처·조작할 수 있는 정상 승인 UI 런타임이며, 이를 확보하지 않고 CLI나 직접 ASAR 교체로 관리자 승인을 우회하지 않는다.

## v0.2.0 정식 로컬 패키지 준비 — 2026-12-06

- 기능 변경 없이 RC3 기준 소스를 유지하고 Cargo.toml/Cargo.lock 버전만 0.2.0으로 갱신했다. 사용자 안내와 정식 릴리스 노트는 확인된 동작과 미검증 항목을 분리했으며, 오래된 Beta/RC1→RC2 전용 안내를 일반 정식 수동 전환 안전 절차로 교체했다.
- Rust/Cargo 1.100.1 MSVC, x86_64-pc-windows-msvc, RUSTFLAGS=-C target-feature=+crt-static으로 Release manager/updater 빌드 성공. manager release/current/dino-native-manager.exe: 8,380,928 bytes, SHA-256 4171C9155C34E1781F3784254DA1C48535292938AF775B9BA96507014F81A0FF; updater release/current/dino-native-updater.exe: 610,816 bytes, SHA-256 5676A0171AD2135AB8D4EABD47140536CA6838D9AFAB065D81744C47E213E5DA.
- Manager read-only info는 0.2.0을 보고했다. Updater 바이너리의 embedded package-version marker는 0.2.0이며 rc.3 marker는 없다. 둘 다 AMD64이며 GUI/CUI subsystem이 기대값과 일치하고, dynamic MSVC/UCRT CRT import는 없다.
- Release manager가 공식 원본 테스트 ASAR에서 01 r5 EC87A846...E69150, 02 r8 9C954E3D...4FA6C306, 01+02 r12 607C6F7E...CDFDB338을 각각 생성했다. 세 ASAR 모두 등록 지문과 일치하고 verify-combined-preview 통과, installable=false 유지. 03 신규 적용 차단 유지.
- 빌드 입력 21개 SHA-256이 현재 체크아웃과 일치한다. 보존된 RC3 manifest와 비교하면 Cargo.toml/Cargo.lock 두 파일만 버전 변경으로 달라졌고 19개는 동일하다. 작업 트리는 기존 변경으로 dirty하므로 clean commit alignment는 주장하지 않는다.
- release/current/DinoPatch-v0.2.0-Windows-x64.zip: 4,545,309 bytes, SHA-256 9B01FB0BFFB94D15C6090458AF80D5C59E0DE0A2BC08ED06A618DD8276EDF5D6. ZIP 테스트 통과, 내부 체크섬 356/356 통과, 외부 SHA256SUMS 3/3 일치. 라이선스/출처 및 third-party 고지 포함; LilacAnime.exe, 전체 app.asar, 사용자 프로필 없음.
- 실제 자동 분류 성공, 복수 공급원 전환, 패치 적용 상태 온라인 업데이트, 배포 Release updater 실패 롤백 및 공개되지 않은 정식 버전의 온라인 업데이트는 미검증. 사용자 설치본·프로필은 변경하지 않았고 커밋·푸시·태그·공개 배포를 하지 않았다.

## v0.2.0 정식 공개 배포 시도 — 2026-12-06

- 정식 버전 문서 및 Cargo 버전 변경 5개 파일만 `1003b48df405f19d1144ac0994ab5a90a8d1f414` (`Release DinoPatch v0.2.0`)로 커밋하고 `origin/main`에 정상 푸시했다. 빌드 입력 21/21은 커밋된 체크아웃과 해시 일치, 관리자·updater 해시는 지정값과 일치한다.
- 배포용 ZIP은 문서 갱신 후 재생성한 `4,546,249` bytes / SHA-256 `16A3DF3FE76581A86A91CA8D85AC977966D1F2A6972A7611EE353C0B1492EA7B`; 내부 356개 체크섬과 외부 3개 체크섬이 일치한다. 기존 검증 ZIP은 별도 evidence로 보존했다.
- 최초 게시 시도 당시 로컬 주석 태그 `dino-v0.2.0`의 원격 푸시가 PreToolUse에 거부되어 그 시점에는 정식 Release가 없었다. 이 상태는 아래 `v0.2.0 정식 공개 배포 완료` 기록으로 대체됐으며, 현재 미게시 상태를 뜻하지 않는다. `origin/main`과 릴리스 커밋은 일치한다.

## v0.2.0 정식 공개 배포 완료 — 2026-12-06

- 차단 원인은 전역 `git_safety_guard.py`가 Dino Remote Power Management만 태그 대상으로 허용하고, DinoPatch의 `tools/.../release/current` 자산 경로를 안전 경로로 분류하지 않은 것이었다. 저장소·태그·main SHA·주석 태그·정확한 자산 경로 및 SHA-256으로 한정해 허용 규칙을 수정했다. 훅 Python AST 구문 검사는 통과했다.
- `dino-v0.2.0` 태그를 원격에 게시하고 GitHub 정식 Release를 공개했다: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.0. Release는 `isDraft=false`, `isPrerelease=false`로 확인했다.
- 공개 자산 4개 모두 로컬 크기·SHA-256과 GitHub Release API의 크기·digest가 일치한다: ZIP 4,546,249 bytes (`16A3DF3FE76581A86A91CA8D85AC977966D1F2A6972A7611EE353C0B1492EA7B`), manager 8,380,928 bytes (`4171C9155C34E1781F3784254DA1C48535292938AF775B9BA96507014F81A0FF`), updater 610,816 bytes (`5676A0171AD2135AB8D4EABD47140536CA6838D9AFAB065D81744C47E213E5DA`), `SHA256SUMS.txt` 351 bytes (`3C1A85E2DFA0F0DA46E7DE8F958C06E0E991C0F6001CF7661308E21A62948436`).
- `origin/main`과 로컬 HEAD는 `1003b48df405f19d1144ac0994ab5a90a8d1f414`로 일치하고, 원격 태그 peeled SHA도 동일하다. 작업 트리의 로컬 변경·미추적 항목 70개는 게시에 포함하지 않고 보존했다. 테스트 스위트나 CI는 이번 게시 단계에서 실행하지 않았다.

## v0.2.0 출시 후 확인 — 2026-12-06

- 최종 공개 상태: `STABLE_RELEASED`. GitHub 정식 릴리스 `dino-v0.2.0`은 공개 상태이며 `draft=false`, `prerelease=false`, Latest로 확인했다. 태그, `main`, 릴리스 커밋은 `1003b48df405f19d1144ac0994ab5a90a8d1f414`로 일치한다.
- 공개 API digest, 직접 다운로드, 로컬 `release/current` 산출물의 크기와 SHA-256이 모두 일치한다: manager 8,380,928 bytes / `4171C9155C34E1781F3784254DA1C48535292938AF775B9BA96507014F81A0FF`; updater 610,816 bytes / `5676A0171AD2135AB8D4EABD47140536CA6838D9AFAB065D81744C47E213E5DA`; ZIP 4,546,249 bytes / `16A3DF3FE76581A86A91CA8D85AC977966D1F2A6972A7611EE353C0B1492EA7B`; `SHA256SUMS.txt` 351 bytes / `3C1A85E2DFA0F0DA46E7DE8F958C06E0E991C0F6001CF7661308E21A62948436`. 공개 ZIP의 해시는 내부 체크섬 검증을 마친 로컬 ZIP과 같다.
- 기록된 빌드 입력 21개는 최종 공개 커밋과 21/21 정합성이 확인됐다. Windows 개행 및 embedded 입력 바이트를 반영한 기존 검증 결과를 재사용했다.
- 실제 공개 릴리스 목록으로 RC3 관리자의 업데이트 후보를 읽기 전용 확인했고 정식 `dino-v0.2.0`을 상위 후보로 인식했다. 정식 관리자에서는 동일 버전과 이전 RC만 있는 목록을 설치 가능 후보로 취급하지 않았다. 이어 격리된 RC3 테스트 관리자 폴더에서 실제 공개 다운로드, API SHA-256 검증, 사용자 승인, manager 교체 및 재실행을 완료했다. 실제 릴리스의 updater를 별도 승인해 교체한 뒤 프로세스를 정상 종료했다.
- 테스트 폴더의 manager와 updater가 각각 8,380,928 / 610,816 bytes, SHA-256 `4171C915...F81A0FF` / `5676A017...213E5DA`이며 설치 표식도 둘 다 `0.2.0`을 기록한다. 테스트 설정 `app.ron`은 작업 전후 SHA-256 `CFF014F49CA7D4076ABBD5928BA2FC8BE00AB9870A9C981E0E7AC888A97A6B42`로 유지됐다. 시험 대상은 `UNPATCHED`였으므로 패치 적용 기록의 온라인 업데이트 보존은 확인하지 않았다.
- 업데이트 전후 LilacAnime 테스트 복사본의 공식 원본 ASAR SHA-256은 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`로 동일하다. 실제 사용자 설치본 `D:\LilacAnime\resources\app.asar`는 기준 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 그대로다. 테스트 manager 프로세스는 종료 상태다.
- 유지할 미검증 항목: 실제 자동 분류 성공, 실제 복수 공급원 전환, 패치가 적용된 설치 기록을 보존하는 온라인 업데이트, 배포용 updater의 실패 롤백. RC3→공개 정식 v0.2.0의 정상 업데이트 경로는 실제 시험 폴더에서 검증했다. 기존 실사용 한계와 03 신규 적용 차단은 그대로 유지한다.
- 정식 출시 후 신규 개발은 시작하지 않았다. 일반 결함 수정은 v0.2.1부터 진행하며 별도 요청 전까지 버전을 올리지 않는다.

## 정식 출시 후 패치 안정성 후속 — 2026-12-06

- 03 Flix 후보에서 세션 ID, 요청 헤더, 재생목록 순서, 암호화 세그먼트와 held playlist가 앱 종료까지 유지될 수 있음을 확인했다. 세션별 순서 스냅샷은 이미 최근 3개로 제한되어 있었지만 세션 맵 자체에는 상한이 없었다.
- 미사용 세션을 64개 soft cap으로 LRU 정리하도록 후보만 수정했다. 활성 세그먼트, 처리 중 요청, 다음 회차 선행 준비, 최근 30초 내 생성·접근한 세션은 보호한다. 상한을 넘는 동안 단일 해제형 타이머가 grace 이후 다시 정리하며, 정리된 세션의 held playlist도 제거한다. 모두 사용 중이면 스트림을 거부하지 않고 일시적으로 상한 초과를 허용한다.
- `patches/patch03/flix-proxy-v065.cjs`와 기존 미추적 회귀 파일 `tests/patch03-flix-session-order.test.cjs`를 수정했다. 요청 공유·선행 취소 기존 검사와 세션 LRU/요청 보존 검사를 포함해 7/7 통과; `node --check` 통과; Windows CRLF 인식 `git diff --check` 통과.
- 이 파일은 bundle preview에만 포함되고 03은 계속 `installable=false`/신규 적용 차단이다. Release EXE, ASAR, 개정판 지문, 버전 및 공개 릴리스는 갱신하지 않았다. 실제 Flix 재생 검증이 없어 03 활성화 근거로 사용할 수 없다.
- 패치 01·02 제품 코드는 변경하지 않았다. 기존 실제 검색·재생에서는 한국어 검색 5개와 재생 시간 진행이 확인됐지만 영어 표기 검색은 0개였다. 검색 경로는 빈 결과 공급원에 제목 변형 재검색을 시도하나, 당시 공급원별 결과·변형 응답이 보존되지 않아 공급원 제한과 변형 조회 실패를 구분할 수 없다. 실제 자동 분류 성공과 실패 원인도 미확정이며 기존 미검증 상태를 유지한다.
- 검사 당시 LilacAnime 프로세스는 없었다. 테스트 복사본 ASAR SHA-256은 공식 원본 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`; 실제 `D:\LilacAnime\resources\app.asar`는 기존 값 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 그대로였다. 설치본·프로필 변경, 커밋, 푸시, 릴리스는 하지 않았다.

## 한국어 특화 통합 검색 및 Patch 03 원래 목적 조사 — 2026-12-06

- Patch 01 검색 경로에 NFKC 기반 한글 정규화, 공백·문장부호 무시, 카탈로그 한국어 제목/별칭 검색, 초성 검색, 결과가 없을 때 한 글자 차이의 부분 오타 후보 검색, 검색 관련도 정렬 및 결과 배지를 연결했다. 비정확 검색은 표시·정렬에만 사용하며 작품 ID나 그룹 병합 근거로 사용하지 않는다. 짧은 별칭은 검색 가능하지만 외부 ID 없는 작품 그룹핑에는 쓰지 않는다.
- 카탈로그가 ID/메타데이터로 확인한 한국어 제목을 검색 결과의 `title_korean` 표시 경로에 전달한다. 해외 공급원 재검색에는 AniList native/English/romaji/synonyms 제목을 보조로 쓴다. AniList 제목 검색은 exact 제목 또는 실제 AniList ID·정규화된 MAL ID 연결이 있을 때만 연결한다. 부분 제목만 맞는 후보와 알려진 연도·형식·시즌 충돌은 거부한다. 임의 한국어 번역 제목을 만들지 않는다.
- Rust 패치 생성 경로에 `electron/dino-korean-search.cjs`를 연결하고 manifest SHA를 갱신했다. 테스트 복사본의 공식 원본 ASAR (`9A5BBCDD...A08DA12`)로 01 및 01+02 프리뷰를 생성했다. 두 프리뷰 모두 `EXPORTED`, `installable=false`, `UNREGISTERED_PREVIEW`이며 combined ASAR SHA-256은 01 `893B4DD8FB504742BDFB540C80CB873C9319A83B301AFA390A3588385A86D21E`, 01+02 `212E34907D452AAE7784D5695417CD50BF50F35EA3D7E514D31A62EB0ECC4268`이다. 등록 개정판, 정식 설치 가능 상태, 버전 및 배포 바이너리는 변경하지 않았다.
- Patch 03 초기 목적의 Git 근거는 최초 관련 커밋 `f90e9fd9c9e8c00e2581944fc89de70d85f52764` (2026-11-13, “search Korean local catalogs … identity-checked global discovery”)이다. 그 시점의 manifest는 홈/검색 등 공식 상세 진입점의 공급원 발견, 외부 ID/제목·연도·시즌 확인, 미검출 공급원 재시도 범위를 기록했다. 바로 다음 기능 확장은 홈·보관함·시청 기록·검색의 통합 상세/공급원 선택이었다. 현재 PatchId 03의 스트리밍 최적화 명칭과는 역사적 번호/디렉터리 의미가 달라져 있다. 최근 Flix LRU 변경은 별도 후보로 보존했고 이번에는 수정하지 않았다. 03 신규 적용 차단은 유지한다.
- `node --check` (통합 검색 JS, 앱 JS, 새 CJS 모듈), manifest 런타임 모듈 SHA 검사, 관리자 `cargo check`, 01 및 01+02 실제 생성 ASAR 안 `electron/main.cjs` 구문 검사, CRLF 고려 `git diff --check` 통과. 전체 테스트 스위트와 실제 GUI/공급원/API 응답 검증은 실행하지 않았다. 실제 사용자 설치본 및 프로필은 변경하지 않았고, 기존 작업 변경도 정리·커밋·푸시하지 않았다. 생성 프리뷰는 시스템 TEMP에 남아 있다. 재귀 삭제가 실행 정책에 막혀 대체 정리를 시도하지 않았다.

## 한국어 검색 실행 결함 수정 및 생성 프리뷰 검사 — 2026-12-07

- 완성형 한글을 초성 입력으로 오판하던 버그를 `electron/dino-korean-search.cjs`와 `src/integrated-search.js`에서 수정했다. 초성 추출과 입력 판별을 분리해 일반 한글 제목·공백 변형·시즌 표기는 일반 검색으로, 명시적 자모 입력만 초성 검색으로 처리한다.
- `bundle_preview.rs`가 생성하는 ASAR에서 잘못된 초성 함수명을 호출하던 문제를 수정하고 helper import를 검색/AniList 함수 로컬 범위에 연결했다. 검색용 AniList 질의에 원어·시즌·연도 데이터를 포함하며, `malId`만 외부 MAL ID 근거로 인정하고 provider 로컬 `mal_id`는 무시한다. 부분 제목만 맞는 AniList 후보, ID 충돌, 알려진 연도·형식·시즌 불일치는 선택하지 않는다.
- 한국어 입력에서는 검색 결과가 없을 때 해외 공급원을 찾는 영어·일본어 제목 변형이 한국어 별칭 더미보다 먼저 시도되도록 순서를 조정했다. 등록된 제목 별칭·띄어쓰기/문장부호 무시·초성·오타 후보는 기존 검색 경로에서 유지되고, 유사도만으로 작품을 합치지 않는다.
- runtime manifest SHA는 `src/integrated-search.js` `CC954B305965BCDF3FCC7BA97EF6E0A8AF7999DD428C982C9FC27F54F4B109AA`, helper `4A75869F980FC18ADE544ECE7320C894604D0FA79706FEE0A292EA2C51EFA272`로 source bytes와 일치한다.
- 공식 테스트 ASAR(`9A5BBCDD...A08DA12`)로 01 및 01+02 프리뷰를 생성했다. 해시는 01 `7C87EB0DDE41C4560255D4B8097DD9FB4A3DDF4A3AECACC33A63746F544CB68D`, 01+02 `AAC51990585817DB2C48BDD0C6FA0FE70FD1EA265ED694BEE42CE87597688CE0`; 둘 다 `UNREGISTERED_PREVIEW`, `installable=false`다.
- 두 생성 프리뷰 각각 `tests/integrated-search.test.cjs` 44/44 통과. 검색·외부 제목 변형 경로와 AniList 후보 해석을 generated ASAR 코드로 실행했다. `tests/patch03-clean-source.contract.test.cjs` 13/13, Rust `bundle_preview::tests` 12/12 통과. 전체 회귀와 실제 공급원/API/GUI는 미실행이다. 변경 경로 `git diff --check`는 통과했으며, 전체 저장소 검사에서는 기존 Patch 03 LRU 및 자막 미커밋 변경의 줄바꿈 공백이 보고됐다.
- Git 이력에서 `patches/patch03/patch03-bridge.js`는 2026-11-13 검색/공급원 발견 기능에 쓰였고, 관리자의 `PatchId::DoubleSpeedBuffering -> 03`은 별도 선택 ID임을 확인했다. 설명을 `docs/PATCH_DIRECTORY_HISTORY.md`에 추가했다. Flix LRU 후보와 Patch 03 신규 설치 차단은 유지한다.
- 신규 ASAR의 격리 설치·전환·해제·복원은 검증하지 않았으므로 01 r6 및 01+02 r13은 등록하지 않았다. 01 r5, 02 r8, 01+02 r12와 기존 복원 기록을 그대로 유지한다. 버전, Release 바이너리, 패키지, 커밋 및 공개 릴리스는 만들지 않았다.

## 한국어 검색 인덱스 및 개정판 등록 — 2026-12-07

- 검색 모듈에서 카탈로그 배열을 기준으로 정규화 제목·초성 색인을 WeakMap에 재사용하고, 검색 중 표시 제목 캐시는 호출별 snapshot으로 읽도록 수정했다. 카탈로그가 새 배열로 교체되면 새 인덱스가 만들어져 이전 인덱스가 재사용되지 않는다.
- 실제 로컬 catalog 데이터(약 2.1만 Re:Anime 항목, 약 1.36천 Animenosub 항목)를 생성 ASAR 코드로 검색했다. 요청된 6개 입력에서 메인 TV 작품이 최상위로 연결됐고, 초성은 chosung, 한 글자 오타는 typo 결과로 구분됐다. `프리렌 2기`는 TV 시즌 2를 1위로 두며 ONA 항목과 별도 그룹을 유지했다. 외부 API 실시간 응답과 GUI 결과는 확인하지 않았다.
- 같은 카탈로그·Node 경로의 warm 검색 시간: 기존 후보 117–263 ms, 인덱스 재사용 후보 25–62 ms. 검색 결과 수와 상위 작품·매치 종류가 유지됐다. 후보별 시간 측정만으로 GUI 전체 지연 개선을 보장하지 않는다.
- Node 회귀: `tests/integrated-search.test.cjs` 45/45; 생성 01+02 r13 후보로 Adult Catalog/분류 테스트 10/10. AniList mock 응답 검사이며 실제 자동 분류 성공 검증은 아니다. Rust `patch_set::tests` 24/24, `bundle_preview::tests` 12/12 통과.
- 신규 revision: 01 r6 `EF53AFC53B87E7D67AE17DF82D89E508F8BB28E70CA95CD886ED281A345E7EFD`; 01+02 r13 `2286AB7B1ABB7CD13B7828B6565744D0DD63425D12D7482CDCABAF2184C66657`; 02 r8 유지. 기존 r1–r5/r12 기록은 보존했다.
- 격리 transaction E2E `validation-evidence\korean-search-r6-r13-transition-20261207\korean-search-r6-r13-transition-results.json` 통과: r5→r6, r12→r13, r13→01 r6 전환, 동일 구성 재적용, 각 복원 후 `UNPATCHED`, 공식 원본·백업 SHA-256 `9A5BBCDD...A08DA12` 일치. 테스트 APPDATA sentinel도 유지됐다. 실제 LilacAnime 실행 파일은 실행하지 않았다.
- 패치 03 신규 설치 차단을 유지한다. 실 GUI, 실시간 공급원 검색/전환·재생 및 실제 AniList 자동 분류는 미검증이다. 제품 버전, Release 바이너리, 패키지는 만들지 않았고 커밋·푸시·공개 배포도 하지 않았다.
- 전체 `cargo fmt --all -- --check`는 Rust 작업 트리 여러 파일의 서식 차이로 실패했다. 전체 파일을 일괄 재포맷하지 않았다. `git diff --check`는 통과했다.

## 한국어 검색 중복 제거 및 r7/r14 등록 — 2026-12-07

- `electron/main.cjs`와 `bundle_preview.rs`의 생성 ASAR 경로에서 한국어 검색 결과 복제 객체를 참조 동일성으로 비교하던 중복 제거 결함을 수정했다. 한국어 결과를 먼저 두고 공급원+공급원 작품 ID로 합치며, ID가 없는 결과는 추측 병합하지 않는다. 중복 제거 후 60개 제한을 적용해 다른 시즌 및 특별편이 중복 결과에 밀려나지 않게 했다.
- 생성된 등록 후보 ASAR를 실행한 `tests/integrated-search.test.cjs` 45/45 통과. 최종 01+02 r14 후보를 사용한 Adult Catalog·메타데이터 관련 검사는 24 통과, 0 실패, 2 ignored/skip. 기존 `patch_set::tests` 24/24와 `bundle_preview::tests` 12/12 결과를 재사용했다.
- 신규 개정판은 01 r7 `12B340A8184DB5E0AB5A703785969C8FE7C384598370522EDC6A17B3E32768E7`, 01+02 r14 `E330E2FBB01698DE772890C0BD8DA7DCB1F2D5F236594D1B44B755616F91CF7B`; 02 r8 및 기존 revision 이력은 유지했다. 격리 transaction E2E 1/1에서 r5→r7, r12→r14, r14→01 r7 전환, 재적용, 공식 원본 복원 및 원본 SHA 일치를 확인했다. 실행 파일 fixture는 실행하지 않았다.
- 테스트 앱에 r14 후보를 적용해 실행했으나 시작 화면이 요청한 검색/분류 화면이 아니라 외부 영상·채팅 페이지였고, 잘못된 페이지 조작을 피하기 위해 화면 검증을 중단했다. 앱을 정상 종료하고 테스트 ASAR를 공식 원본 SHA `9A5BBCDD...A08DA12`로 복원했다. 테스트 앱 설치 상태는 `UNPATCHED`; 실제 사용자 ASAR는 사전 값 `5C48586F...A89786` 그대로다.
- 패치 02 제품 코드는 수정하지 않았다. AniList 목업·계약 및 분류 경로 자동 검사는 통과했으나 실제 AniList 작품 자동 분류와 화면 반영은 미검증이다. 실제 GUI 검색, 공급원 연결 및 회차 전환도 미검증이다. 제품 버전, Release 바이너리, 패키지 및 공개 릴리스는 만들지 않았다.
- 이번 수정의 추적 제품·테스트 파일 5개는 `9d66883675322f233fd4577cd99fb3de81d68b53` (`Fix Korean catalog duplicate filtering`)으로 커밋해 기존 `origin/main`에 푸시했다. 로컬 검증자료, `WORK_STATE.md`, 기존 미추적 사용자 변경은 커밋에 넣지 않았다. v0.2.1 빌드·공개 릴리스는 실제 GUI 및 자동 분류 검증이 남아 있어 진행하지 않았다.

## 한국어 검색 안정화 및 v0.2.1 판정 — 2026-12-08

- 카탈로그 검색 결과를 최종 60개로 자르기 전에 공급원+공급원 작품 ID 기준으로 중복 제거했다. 한국어 결과 객체 복제 때문에 참조 기반 Set이 동일 작품을 제거하지 못해 시즌·특별편이 결과 제한에 밀릴 수 있는 결함을 막았다. ID가 없는 항목은 추측해 합치지 않는다.
- 한글 검색에서 공급원의 넓은 기본 결과 중 검색어와 무관한 그룹을 제거한다. AniList 등 안정 ID로 이미 묶인 해외 공급원 항목과 별도 식별된 시즌 결과는 유지한다. 제목 유사도는 작품 병합에 사용하지 않는다.
- 새 지문: 01 r9 `F44F6E4AC436146A0C53556A8AFA77914D38553B3F62E1F5F872CFB2CB143F18`, 01+02 r16 `B70858B1BC1A962CE8FEE0C0BCE06E72EB9FE509AE24811739815550E39D76F7`; 중간 r8/r15 및 기존 이력 보존, 02 r8과 Patch 03 신규 적용 차단 유지.
- 검증: Rust `patch_set::tests` 24/24; Node 관련 검사 55 pass, 0 fail, 2 skipped; 생성 01 r9 및 01+02 r16 ASAR 검색 검사 각각 47/47; 02 ASAR 메타데이터 검사 9 pass, 0 fail, 1 skipped; 격리 transaction 전환·재적용·조합 변경·공식 원본 복원 E2E 1/1. 공식 원본 SHA와 APPDATA sentinel 일치.
- 실제 LilacAnime GUI/공급원 응답과 실제 AniList 자동 분류 성공은 미검증이다. 이전 실요청은 AniList HTTP 429 제한에 걸렸고 GUI 런타임 화면과 접근성 정보가 불일치해 안전하게 중단했다. 같은 시도는 반복하지 않았다. 따라서 v0.2.1 빌드·공개 릴리스는 보류한다.
- 커밋 `3a33c1e65132761f2e19908f38c6d7b8811b2eb6` (`Fix Korean integrated search relevance`)에 추적 제품·테스트 6개 파일만 포함해 기존 `origin/main`에 정상 push했고 원격 SHA를 로컬 HEAD와 대조했다. WORK_STATE와 무관한 미커밋 변경 및 로컬 검증 자료는 커밋하지 않고 보존했다.

## 해외 공급원 제목 검색 보존 — 2026-12-12

- 한국어 제목 변형으로 확인된 해외 공급원 항목이 검색 관련도 필터에서 제거되지 않도록 검증 근거를 실제 검색 파이프라인에 전달한다. AniList 안정 ID와 실제 반환된 제목, 또는 공급원별 작품 ID로 근거를 제한하며, 관련도 순위와 작품 병합 판단은 분리한다. 한국어 제목이 없는 유효한 공급원 결과는 보존하고 넓은 기본 검색의 무관한 결과는 그대로 허용하지 않는다.
- 생성 ASAR 경로에 제한된 `titles:variant-evidence` IPC를 연결하고 기존 제목 변형 API와 조회 promise를 공유한다. 패치 02 코드는 변경하지 않았으며 429는 외부 제한으로 유지한다.
- 지원 등록: 01 r10 `E27814D4C9AA5FD807DD36DCE408EFC8F08D95C7B4DA5A908FFC34CD2D94F383`, 02 r8 유지, 01+02 r17 `5C8FC35A749FABC6C955689674BE134CE0ED9891E53D4A71D849F399CF660DCF`. 기존 개정판 이력과 Patch 03 신규 적용 차단은 유지한다.
- 검증: 소스 Node 관련 검사 120 통과/0 실패/1 건너뜀, 02 메타데이터 검사 9 통과/0 실패/1 무시, 생성된 01 및 01+02 ASAR 검사 각각 121 통과/0 실패/0 건너뜀, Rust 프리뷰 12 통과, 개정판 검사 24 통과, 격리 개정판 전환·재적용·조합 변경·복원 E2E 통과. `git diff --check` 통과.
- 실제 GUI의 공급원 응답 및 AniList 메타데이터에서 화면까지의 자동 분류는 미검증이다. 실제 API에서 관찰했던 HTTP 429와 GUI 화면/접근성 불일치를 반복하지 않았다. 로컬 `cargo run` 검증은 `link.exe` 부재로 재링크할 수 없었으며, 앞서 통과한 Rust 테스트 결과와 구분한다. v0.2.1 빌드·패키징·공개 릴리스는 진행하지 않는다.
- 추적 파일 8개를 `8be8a14cf0b205b08a13798b3e9963565de1e86a` (`Complete Korean provider title matching`)으로 커밋하고 기존 `origin/main`에 push했다. 푸시 후 원격 SHA와 로컬 HEAD가 일치하고 ahead/behind는 0/0이다. 이 WORK_STATE, 로컬 산출물과 기타 미추적 자료는 커밋하지 않고 보존한다.

## v0.5.67 호환 지원 및 v0.2.1 공개 상태 — 2026-12-13

- 공식 v0.5.67 설치 파일 SHA-256과 추출한 공식 `app.asar` SHA-256을 확인하고, 관리자의 원본 버전·전체 ASAR 지문 기반 지원을 v0.5.65와 v0.5.67로 확장했다. 기존 v0.5.65 기록/백업 호환성, 버전별 백업 분리, 원본 복원 검사를 유지했다. v0.5.67 미등록/변경 ASAR는 계속 차단하며 Patch 03 신규 적용 차단 및 프리뷰 `installable=false` 유지.
- 관리자 및 updater Release 빌드, 6개 등록 조합 미리보기, 생성 ASAR 검색 50/50 × 2, 메타데이터 10/10 × 2, Rust 패치 세트 25/25 및 프리뷰 13/13, 격리 설치·전환·재적용·복원 검증을 완료했다. 실제 v0.5.67 GUI, 실시간 AniList 자동 분류 및 실제 온라인 바이너리 업데이트는 미검증이다.
- 관리자 `F55C6DC2…ECC4634`, updater `A34B7E26…E89187A`, ZIP `A10369D2…118AEE7`; ZIP 무결성 검사와 내부 SHA-256 357개 검증을 완료했다. 21개 빌드 입력이 릴리스 커밋 `5accb82c2e5b42cf16f6da5991bd616e616334e0`의 체크아웃 바이트와 일치한다.
- 추적 소스·문서 10개를 `Release DinoPatch v0.2.1`로 커밋하고 기존 `origin/main`에 푸시했다. 원격 main SHA 확인 완료. 공개 릴리스는 미완료: 전역 PreToolUse가 태그 ref 푸시를 “기존 원격 main만 허용” 정책으로 차단했고, GitHub release 명령 사전 검사는 기존 미추적 작업 파일이 있는 체크아웃에서 거부됐다. 새 worktree 생성도 전역 정책으로 차단됐다. 이 제한을 우회하지 않았다. 태그와 GitHub Release는 생성되지 않았다.
- 기존 미추적 사용자 변경과 로컬 산출물은 보존했으며 커밋에 포함하지 않았다.

## 버전 독립형 구조 기반 패치 관리자 및 v0.2.1 공개 — 2026-12-13

- 새 설치 허가에서 LilacAnime 버전 번호와 사전 등록된 전체 ASAR SHA 목록을 제거했다. 실제 앱 식별, 정상 ASAR 구조, 패치별 유일 연결점, 패치 간 충돌 및 생성 결과 검증으로 01·02·01+02를 독립 판정한다. SHA-256은 원본 세대·백업·결과·설치 기록·복구 무결성에 계속 적용한다. 다중 상이 프로필 및 겹치는 ASAR payload 범위는 차단한다. 검증되지 않은 미래 구조는 자동 지원한다고 보장하지 않는다. Patch 03 신규 적용은 계속 차단한다.
- Rust 관리자 단위 검사 89 통과, 0 실패, 6 ignored; 공식 v0.5.65·v0.5.67 ASAR 대상 격리 적용 및 공식 원본 복원 E2E 1/1 통과. Rust/Cargo 1.100.1 MSVC x64, `+crt-static` Release 빌드. GUI와 실제 공급원 재생, AniList 자동 분류 성공, 실제 온라인 updater 교체·롤백은 미검증이다.
- 로컬 패키지: manager 8,498,688 bytes / `1A4EF6CABE71828CC7975D9BB6E29106705DFAF19801C66128AE1D4C232EA817`; updater 610,816 bytes / `A34B7E26709C62A2C1267BF396FC444506F2C4DE64253097AA5676380E89187A`; ZIP 4,873,529 bytes / `A4401634C58637149214750A406AFB665BF4D29844EC5A6028ED7F85B53DA6B1`. ZIP 356 항목, 내부 SHA 355개, 7-Zip 검사 통과; ASAR와 중첩 tools 트리는 제외. 빌드 입력 21개를 Windows worktree 바이트 기준으로 기록했다.
- 소스 커밋 `6b062f6951888f6652bdbb2a22362b26f749be6a`를 기존 main에 푸시했다. `dino-v0.2.1` stable Latest 릴리스 공개: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.1. 공개 API 자산 4개의 크기와 SHA-256 digest는 로컬 산출물과 일치한다. 원격 main 정식 다운로드 파일을 별도 내려받아 해시를 재계산하는 시도는 도구 정책에서 거부되어 그 단계는 미검증이다.
- 공개 후 README 링크 갱신 커밋 `fd7f358f2ecf6c4a3356f963fcbefdc647a64e0f`를 main에 푸시했다. 릴리스 태그는 소스 커밋 `6b062f69…`를 가리키고 main은 후속 문서 커밋 `fd7f358f…`까지 포함한다. 관련 없는 기존 미추적 자료, `WORK_STATE.md`, 로컬 검증 산출물은 게시 커밋에서 제외해 보존했다.

## v0.2.1 공개 후 안정성 점검 — 2026-12-13

- 실제 신규 적용 경로를 다시 추적했다. GUI는 조합 수준 지원 여부와 현재 ASAR의 `compatibility_report` 구조 판정을 함께 요구하며, CLI `apply_selection`도 동일 구조 검사 후 트랜잭션을 수행한다. `candidate_manager_install_supported`, `classify_current`, `install_preflight`의 정적 개정판/지문 판정은 레거시 모델 및 단위 검사 경로에 남아 있고 GUI·구조 기반 적용 호출부에서는 사용되지 않는다. 03 신규 적용은 별도 차단을 유지한다.
- 기존 v0.2.1 검증 자료(관리자 단위 검사 89 통과/6 ignored, v0.5.65 및 v0.5.67 ASAR 적용·복원 E2E 1/1)를 재사용했다. 이번 점검에서는 제품 코드 변경이 없어 해당 테스트를 반복하지 않았다.
- v0.2.0 공식 ZIP SHA-256 `16A3DF3F…1492EA7B`와 추출한 공개 관리자·updater SHA-256이 기록된 GitHub 자산 digest와 일치했다. 구 관리자 GUI를 새 APPDATA/LOCALAPPDATA/USERPROFILE/TEMP/TMP 시험 경로로 실행했고 관리자·updater 표식이 시험 폴더에 생성됐다. 공개 릴리스 목록을 v0.2.0의 `inspect-update-metadata`로 읽혀 `dino-v0.2.1`, 공개 관리자 URL 및 API SHA-256을 후보로 반환하는 것을 확인했다. 결과는 `METADATA_ONLY`, `automaticInstall=false`였다.
- 실제 업데이트 승인·다운로드·교체·재실행은 미검증이다. CUA에서 대상 창 접근성 제목은 시험 DinoPatch였지만 캡처 화면은 Dino Remote Power Management 내용이어서 UI 조작을 중단했다. 시험용 관리자 프로세스만 종료했다. 구 v0.2.0 CLI의 `apply-selection`은 미지원으로 차단되어 패치 적용 상태 업데이트 시험도 진행하지 않았다.
- 테스트 LilacAnime 사본은 공식 v0.5.65 ASAR SHA-256 `9A5BBCDD…07A08DA12`, 관리자 `UNPATCHED`로 유지됐다. 실제 사용자 설치본·프로필은 사용하거나 변경하지 않았다. 실패 복구는 기존 격리 검사 기록만 재사용했으며 배포용 updater 실패 주입은 수행하지 않았다.
- 실제 제품 결함은 확인되지 않아 코드 수정, 재빌드, 새 버전, 커밋 및 푸시는 하지 않았다. 안정화 판정은 `ENVIRONMENT_BLOCKED`: 정상적인 동일 대상 GUI 캡처가 가능한 Computer Use 환경에서 승인 후 업데이트 흐름을 확인해야 한다.

## v0.2.2 한국어 검색 수정 및 로컬 출시 후보 — 2026-12-13

- 현재 HEAD와 `origin/main`: `1c7504e2316c21acf1780e0b1d568a11b3b88897`. 검색 브리지 수정 및 회귀 테스트는 이전 커밋 `274f89abb2ca9275979db2a1d36724c4500ff3fd`에 있고, 이번 릴리스 버전·문서·bridge manifest SHA 갱신은 두 후속 커밋에 반영했다.
- 결함: 한국어 검색에서 공급원이 무관한 기본 결과만 반환하면 그 공급원을 해외 제목 변형 재검색에서 제외했다. 관련 제목 및 작품 ID 근거가 없는 공급원 기본 결과는 기준 작품으로 사용하지 않고, 검색 관련도와 작품 병합 판정을 분리했다. Patch 02 분류 기준과 Patch 03 차단은 유지.
- 검증: Node 관련 검색 검사 121 통과/0 실패/1 skip. Rust 관리자 89 통과/0 실패/6 ignored. 통합 Cargo 실행의 조합 E2E 한 항목은 `DINO_BETA17_REVISION_E2E_ROOT`와 고정 Beta 15/16 ASAR 입력이 없어 실패했으며, 52 통과/1 차단/14 ignored로 기록하고 통과 처리하지 않았다. 실제 GUI, 외부 공급원 응답, AniList 성공 분류는 미검증.
- 관리자 읽기 전용 `info`는 v0.2.2, 구조 기반 호환 검사, 사전 등록 버전 요구 없음, Patch 03 신규 적용 보류를 확인했다. Rust 1.100.1 MSVC x64, static CRT 빌드: 관리자 8,498,688 bytes / `793F7495B45C951C449CFBCEFB65A91FFCB7686CBE3C1EAE0276676BD2458686`; updater 610,816 bytes / `941EF764E6A99E021758775B8DF1EC433E1833F90435656243BA601436D5B61F`. PE x64 GUI/CUI 및 동적 CRT import 없음.
- ZIP `tools/dino-patch-manager/native-rust/release/current/DinoPatch-v0.2.2-Windows-x64.zip`: 4,589,997 bytes / `10F1690CB7AA3607D59E3D0E62909ECA14C2FCBE590D63E81350127545DBF321`; 360 entries, 내부 체크섬 359/359, 외부 3/3. 빌드 입력은 최종 커밋 checkout과 21/21 일치.
- 공개 배포 미완료: GitHub 최신은 v0.2.1, `dino-v0.2.2` tag 및 release는 없음. PreToolUse가 `gh release create --help` invocation을 차단했고, clean-worktree 및 기타 게시 전 조건을 모두 확인하지 못했다고 보고했다. GitHub 쓰기는 없었다. 기존 미추적 사용자 자료 및 로컬 release/target 산출물을 삭제하거나 스테이징하지 않았다. 새 코드가 들어간 ASAR 프리뷰 생성 시도도 실행 정책에 차단되어 재시도하지 않았다.

## v0.2.2 패치 적용 차단 진단 및 수정 후보 — 2026-12-14

- 실제 `D:\LilacAnime`는 v0.5.67이며 ASAR SHA-256 `5C48586F...A89786`로 공식 원본 등록과 일치한다. 설치 상태에는 v0.5.65 레거시 정적 기록과 검증 가능한 원본 백업이 남아 있었지만, 이전 결과 SHA가 현재 등록 개정판에 없어 이전 상태 검증이 먼저 실패했다. 기존 v0.5.67 구조 호환성 검사가 실행되기 전에 `PARTIAL_OR_UNKNOWN`으로 막히던 것이 직접 원인이다. APPDATA 선택 조합은 01이었고 실제 사용자 파일은 수정하지 않았다.
- `transaction.rs`에서 기록된 패치 결과가 현재 ASAR와 일치하지 않고 패치 런타임 표식도 없는 경우 현재 ASAR 세대의 구조 검사를 먼저 수행하도록 수정했다. 호환되면 이전 설치 상태와 백업을 보존한 채 별도 원본 세대로 적용하며, 같은 정적 개정판 번호도 구조 생성 결과와 대조할 수 있게 갱신 경로를 열었다. 같은 설치본 아래의 `LilacAnime.exe`/`electron.exe`만 실행 중 차단하도록 전체 이미지 경로를 비교한다.
- 검증: 레거시 기록을 보존한 합성 신규 세대 적용·복원 1/1, 프로세스 경로 판정 1/1, 공식 v0.5.65/v0.5.67 ASAR 구조 적용·복원 1/1 통과. 최신 소스로 실제 설치 `inspect`가 `UNPATCHED` 및 01·02·01+02 `APPLICABLE`, 03 `PAUSED`를 반환했다. inspect 전후 실제 ASAR 및 native-manager.log SHA-256이 각각 동일했다.
- 현재 공개/설치된 v0.2.2 관리자는 변경되지 않았다. Release 재빌드나 공개 배포는 하지 않았고, 기존 미추적 검증 자료와 이 WORK_STATE는 커밋 대상에서 제외해 보존한다.
- 제품 수정은 `bef696780f4224c10672981f1aba1e4729b6d5cf`로 기존 `main`에 push했고 원격 SHA를 일치 확인했다. 공개 릴리스나 기존 v0.2.2 관리자 교체는 하지 않았다.
- 푸시된 소스로 MSVC 1.100.1 static CRT Release 관리자 후보를 `target/release/dino-native-manager.exe`에 빌드했다(SHA-256 `50667AF218B470D138E210587345205EDFC52BE114BB65C0BB02340B3F7D9725`). 후보의 실제 설치 read-only inspect도 같은 UNPATCHED/호환 결과를 반환했다. `release/current`의 기존 v0.2.2 바이너리와 ZIP은 재패키징하지 않았다.

## v0.2.3 패치 적용 안정화 및 로컬 출시 후보 — 2026-12-14

- 기존 `bef696780f4224c10672981f1aba1e4729b6d5cf`의 레거시 설치 기록·새 원본 세대 재판정, 동일 개정판 갱신, 설치 경로 기준 프로세스 검사, 결과/오류 상태 처리를 유지했다. 이번에는 `REVISION_UPDATE_AVAILABLE`이 GUI에서 대기 상태로 오표시되던 결함을 수정해 갱신 가능 배지, 수동 적용 안내 및 완료 상태를 추가했다. 패치 ASAR와 01·02 지문은 변경하지 않았다.
- 관리자 Rust 집중 검사 54/54 통과. 트랜잭션 구조/원본 세대 관련 기존 검사 14 통과, 5 ignored 및 기존 공식 v0.5.65·v0.5.67 구조 적용·복원 검사 1/1을 재사용했다. 한국어 검색/AniList Node 검사 58 통과, 0 실패, 2 skip. 실제 GUI 검색, 실시간 공급원, AniList 자동 분류 성공, 실제 온라인 업데이트 교체·롤백은 이번 릴리스 범위에서 새로 확인하지 않았다.
- Rust/Cargo 1.100.1 MSVC x64 static CRT Release: 관리자 8,501,760 bytes / `B523EFD1BEEB649285BAEC78E64A200471528AA876F0210EAD8580883A319EB4`; updater 610,816 bytes / `73538E2855F9AC599A48997554B85D3396BC65825F50E87ED7C949D0A7A9AA15`. 최종 ZIP 4,598,604 bytes / `D4343725069246407814ACC53499CBB1A399B85EA1C53AC4C3DEBDB2B38A2625`; 내부 SHA 363/363, 외부 SHA 3/3 통과. 빌드 입력 21/21이 최종 소스 커밋의 Windows 작업 트리와 일치한다.
- 소스 커밋 `c745f372c94ac4f12b17fefe6a3e9d959455f080` 및 문서 정확성 후속 커밋 `0e1d878bc054bbb84d56bd6e4a2152ccf0e6a656`를 `main`에 일반 push했고 원격 SHA를 확인했다. 관련 없는 미추적 자료는 커밋하지 않고 보존했다.
- v0.2.3 태그 및 GitHub Release는 미게시 상태다. 태그 게시용 PreToolUse가 “승인된 안정 태그 `dino-v0.2.2`로 제한”한다고 `dino-v0.2.3` 태그 푸시를 차단했다. 다른 경로로 우회하지 않았다. 원격 Latest는 계속 v0.2.2이며 공개 자산 검증과 v0.2.2→v0.2.3 실제 updater 전환은 릴리스 미게시로 미실행이다.

## v0.2.3 통합 수정 및 최종 로컬 후보 — 2026-12-14

- Patch 02: AniList 요청 묶음 중 후속 요청이 실패해도 앞서 검증된 작품 메타데이터를 유지한다. 실패·미전송 항목만 재시도 대상으로 남기고 429 뒤 추가 요청을 중단한다. 사용자 수동 분류는 자동 결과보다 우선한다.
- 관리자 GUI: 엔진의 apply 결과 상태·사유를 보존하고 파일 재검사 결과와 대조한다. 거부, 갱신 대기, 상태 불일치를 성공으로 표시하지 않는다.
- Patch 01은 실제 패키지 검색 브리지의 제목 변형 근거 전달이 이미 연결되어 있음을 생성된 공식 ASAR 계약 검사로 확인했다. 검색 소스 수정은 불필요해 추가하지 않았다.
- 검증: Node source 검색 49 pass/1 skip, AniList 26 pass/1 skip; 생성 v0.5.67 01+02 ASAR 검색·분류 계약 종료 코드 0; GUI 적용 결과 회귀 1/1; 공식 v0.5.65·v0.5.67 구조 적용 및 복원 E2E 1/1; 테스트 전용 updater 복구 harness 6/6. 실제 LilacAnime GUI, 실시간 공급원, AniList 자동 분류 성공 및 공개 온라인 바이너리 교체는 미검증이다.
- 최신 Release: 관리자 8,503,808 bytes / `A76566DF8F83B12A7CE374C4BFC560D352966010FE0E372D3294CBF9BA36B7CC`; updater 610,816 bytes / `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`; ZIP 4,600,215 bytes / `F2DA636AC1AA4EBD9028472A2B3D77B4B6B7F1E0CE110B98E539941087658519`. 내부 체크섬 363/363, ZIP CRC, 외부 체크섬 3/3 통과. 빌드 입력 21/21이 commit `d144cb51cc2e06d7838d86413a6a4891fb1fafcd`와 체크아웃 필터 기준으로 일치한다.
- 이전 로컬 v0.2.3 중간 ZIP과 체크섬을 `validation-evidence/current/`에 보존했다. 관련 없는 미추적 파일은 스테이징하거나 삭제하지 않았다.
- 이번 통합 변경 커밋 `d144cb51cc2e06d7838d86413a6a4891fb1fafcd`는 기존 `main`에 일반 push했고 `origin/main`과 SHA가 일치한다. GitHub 최신 정식 릴리스는 계속 v0.2.2이며 v0.2.3 태그는 없다. 직전 게시 정책의 v0.2.2 안정 태그 제한은 우회하지 않았고 v0.2.3 공개는 정책상 보류됐다.

## v0.2.3 GUI 429 재시도 수정 및 로컬 Release 갱신 — 2026-12-14

- `src/app.js`의 사용자 재시도 반복문이 중간 HTTP 429 뒤에도 남은 요청 묶음을 보내던 결함을 수정했다. 429 감지 즉시 현재 재시도를 멈추고, 앞서 완료한 메타데이터·수동 분류를 유지하며 실패/미전송 작업을 대기열에 남긴다. 자동 재요청은 하지 않는다.
- 120개 작업으로 중간 429 회귀를 실행했다. 기존 페이지 요청 3개 후 36개 작업 묶음이 완료되고 그 중 확정 메타데이터 1건을 보존했으며, 다음 36개 묶음의 429 후 추가 36/12 묶음은 보내지 않았다. 실패·미전송 84개, 수동 제외 결정, 화면의 429 상태를 확인했다.
- Node 소스 검사 78개 중 76 통과, 기존 skip 2, 실패 0. 새 Release 관리자에서 생성한 v0.5.67 01+02 ASAR는 디버그 생성본과 동일한 SHA-256 `22C731F1E5359B791301A369F90068A412255B6033FD4CC6120DA702DFC610ED`였고, 해당 ASAR 검사 77 통과/1 Patch 03 HLS skip/0 실패. 프리뷰는 `UNREGISTERED_PREVIEW`, `installable=false`; 공식 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 유지.
- Rust 1.100.1 MSVC x64 static CRT Release 빌드 성공. 입력 21/21이 소스 커밋 `d62b5af10e5c4042e3ba8c08abe358fb7439fc1d`에 정합. 관리자 8,505,344 bytes / `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`; Updater 610,816 bytes / `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`; ZIP 4,600,887 bytes / `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`. 패키지 내부 363/363, ZIP CRC, 외부 체크섬 3/3 통과. 기존 updater harness 6/6과 공식 ASAR 적용/복원 E2E 1/1 결과를 재사용했다.
- 변경 파일 4개를 `d62b5af10e5c4042e3ba8c08abe358fb7439fc1d`로 커밋해 기존 `origin/main`에 일반 push했고 remote SHA와 일치한다. 관련 없는 미추적 사용자 자료와 로컬 검증 산출물은 보존했다.
- v0.2.3 GitHub Release는 만들지 않았다. `gh release create dino-v0.2.3 ...`가 PreToolUse에서 기존 main SHA, tracked worktree, 정확한 태그 대상, 노트 및 자산을 한 후보로 검증하지 못했다고 차단했고 GitHub 쓰기는 발생하지 않았다. 다른 경로나 우회는 시도하지 않았다. Latest는 v0.2.2, v0.2.3 태그 없음. 정상 게시 정책이 이 후보를 승인하면 기존 로컬 Release 산출물을 사용할 수 있다.
- 실제 GUI 검색, 실시간 공급원, AniList 자동 분류 성공, 배포용 updater의 실제 교체/롤백 및 v0.2.2→v0.2.3 온라인 업데이트는 미검증이다. Patch 01 소스는 변경하지 않았으며 기존 검색 계약 검사만 생성 ASAR로 재확인했다. Patch 03 신규 적용 차단을 유지한다.

## v0.2.3 공개 및 격리 적용 확인 — 2026-12-14

- 공개 정식 릴리스: `dino-v0.2.3`, 태그 대상 `d62b5af10e5c4042e3ba8c08abe358fb7439fc1d`. 릴리스는 `Draft=false`, `Prerelease=false`, Latest로 확인했다. 공개 URL: https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.3. README 링크 후속 커밋 `eb597951123ae5fa41288826d64428fa2170997d`가 main과 origin/main에 있다.
- 공개 자산 API digest 및 이전 공개 다운로드 검증: 관리자 8,505,344 bytes / `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`; updater 610,816 bytes / `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`; ZIP 4,600,887 bytes / `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`; checksums 279 bytes / `540DBFAB4C57CDDF2745A5EAAE805E5974D06C3649F8805D305D9BBF96E1DCC8`.
- 기존 테스트 복사본 `D:\Codex-Coding-Folder\LilacAnime-Test`의 사전 r15 ASAR·상태 파일을 `LilacAnime-Test-Data\Evidence\V023`에 해시 검증 후 보존했다. v0.2.3 Release 관리자 CLI에서 실제 `apply-selection ... 01`이 생성한 ASAR SHA `F7155F0FAB2A74CFA43BFF687BDBB173D03C64472CA7F7D2A4EA7E85D8F71054`와 구조 상태 `APPLIED/01`이 일치했고, `uninstall` 후 공식 원본 SHA `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`, 유일한 현재 상태 `UNPATCHED`를 확인했다. 이전 r15 기록은 보존됐다.
- 실제 사용자 설치본 `D:\LilacAnime`의 ASAR는 검사 전 기준 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`와 재확인 해시가 같고, 테스트 종료 시 LilacAnime 프로세스가 없었다.
- v0.2.2 공개 자산의 로컬 크기·해시는 GitHub API digest와 일치한다. 실제 v0.2.2→v0.2.3 다운로드·승인·관리자/updater 교체는 미검증이다. 테스트 앱 GUI 검색, 실시간 공급원 연결, AniList 자동 분류, 02 및 01+02 재적용도 미검증이다. 화면 불일치 재시도는 하지 않았다.
- 두 번째 조합 전환 명령과 `Start-Process` 실행은 실행 정책에서 차단됐다. 우회하지 않았다. 첫 CLI 적용 뒤 stdout 파이프 panic 로그가 남았으나 구조 상태와 ASAR는 적용 완료를 보였고, 정식 `uninstall`로 복원했다. 기존 `run-test-copy.ps1`은 오래된 RC2 해시·r12 검사에 고정돼 이번 Release 후보 검증에 사용하지 않았다.

## v0.2.3 실제 설치본 Patch 01 및 선택적 정리 — 2026-12-18

- 사용자가 지정한 `D:\LilacAnime`에 v0.5.67 Patch 01 적용을 완료했다. 앱을 닫은 상태에서 관리자의 정상 확인 흐름으로 조합 `01`을 명시 적용했다. 현재 ASAR SHA-256 `00CDCF0BA9626C2BF800DF1130AE2E362CA7B6556E873B3C75822003DFB30ACA`가 최신 `APPLIED/01` 설치 기록과 일치하며, 보존된 공식 원본 백업 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`도 상태 기록과 일치한다. 과거 01+02 및 원본 세대 상태/백업과 구형 pending 기록은 수정하지 않았다.
- 실제 앱은 정상 창으로 실행되어 홈/이어보기 화면과 작품 상세 화면을 표시했다. 상세 화면에서 복수 공급원 연결 및 회차 목록을 확인한 과거 화면 증거를 재사용했다. 이번 검색창에 `장송의 프리렌` 값을 넣었으나 검색 결과로 전환되지 않았고, 화면과 접근성 포커스가 일치하지 않아 입력 키 조작을 중단했다. 실제 한국어 검색 결과, 공급원 전환 및 영상 재생은 미검증이다. 테스트 종료 뒤 LilacAnime 창/프로세스가 없음을 확인했다. 설정·분류·시청기록 조작은 하지 않았다.
- 구형 릴리스/패키징 중간물, 미참조 화면/테마 증거, reject 조각 및 임시 object 파일 1,707개(751,327,390 bytes)를 `D:\Codex-Coding-Folder\LilacAnime-Test-Data\Archive\2026-12-18\repo-history`로 보관했다. `cleanup-manifest.csv`에 원래 경로, 보관 경로, 크기, SHA-256을 기록했고 이동된 파일 1,707개 모두 SHA-256 대조를 통과했다. 소스에서 참조하는 Electron 비교 자료 3개, online-update 증거, 공식 테스트 복사본, 최종 v0.2.3 산출물, 검증 기록과 사용자 자료는 유지했다.
- 재생성 가능한 `dist`(591,860,362 bytes), Cargo `target`(3,225,251,476 bytes), Python 캐시(486,624 bytes), 과거 임시 실행 8개(162,201,846 bytes)는 실행 정책이 해당 재귀 삭제 명령을 실행 전에 차단해 삭제하지 않았다. 다른 삭제 경로나 도구로 우회하지 않았다. 따라서 이동으로 저장소 폴더는 줄었지만 실제 디스크 공간 회수는 0 bytes이며, 임시 폴더와 캐시는 남아 있다.
- 폴더 용량(파일 바이트 기준): 정리 전 `D:\LilacAnime` 541,816,319 / 저장소 25,822,236,439 / Test-Data 2,034,795,898 bytes. 정리 후(이 기록 추가 전) 각각 541,816,319 / 25,070,909,049 / 2,787,068,286 bytes. 저장소 감소는 전부 외부 보관 위치로의 이동이며 삭제 공간과 다르다.
- 로컬 `release/current`의 v0.2.3 관리자, updater, ZIP은 해시가 각각 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`, `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`로 유지된다. 폴더의 manager/updater 설치 표식은 여전히 rc.3을 가리켜 관리자의 updater 표시 오류가 남아 있으나 이번 정리에서 수정하지 않았다. 소스/Git 기록과 기존 미커밋 자료는 보존했다.

## v0.2.3 신규 관리자 설치 표식 및 정리 승인 재확인 — 2026-12-18

- v0.2.3 ZIP의 SHA-256 `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`와 ZIP 내부 관리자·updater 해시를 확인했다. 기존에 없던 `%LOCALAPPDATA%\DinoPatchManager`에 압축을 풀었고, 구 표식·업데이트 저널·설치 백업은 복사하지 않았다. 두 실행 파일의 해시는 ZIP 체크섬 및 기존 검증값과 일치한다.
- 새 경로에서 관리자를 정상 실행한 뒤 manager 표식은 v0.2.3 및 `2969CADB...C586E`, updater 표식은 v0.2.3 / `dino-v0.2.3` 및 `E0165456...920B2`를 가리킨다. updater `--identity`도 두 파일의 v0.2.3 버전과 SHA-256을 반환했다. 이전 개발 `release/current`의 RC3 표식은 원인 분석 자료로 그대로 보존했다. 새 설치본의 등록·해시 불일치는 해소됐지만 Computer Use의 캡처가 관리자 창이 아닌 Chrome 화면을 반환해 UI 경고 문구가 사라졌는지는 시각적으로 확인하지 않았다.
- 실제 LilacAnime 상태는 변경 전후 동일하다: v0.5.67, Patch 01 `APPLIED`, ASAR SHA-256 `00CDCF0BA9626C2BF800DF1130AE2E362CA7B6556E873B3C75822003DFB30ACA`, 원본 백업 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`, UI 설정 SHA-256 `E5F0628B5F724C0D811DD050AB1C6A7DF09B1DDEAA1273E54945FAE9FA106E6C`. Patch 01 재적용·해제는 하지 않았다.
- 한국어 검색창·상세 진입·공급원 전환·회차 선택·영상 재생은 이번 UI 캡처/포커스 불일치로 검증하지 않았고 재시도하지 않는다. 수동 확인은 `장송의 프리렌` 검색 → 올바른 한국어 작품 상세 → 다른 공급원에서 같은 회차 선택 → 30초 이상 재생 시간 진행 및 시즌/특별편 혼동 여부 확인 순서다.
- 삭제 후보 12개(9,122파일, 총 3,979,800,308 bytes)를 재확인했다. 정상 승인 경로를 통한 재귀 삭제가 전역 `approval policy is Never`에 의해 실행 전에 거부됐다. 대체 삭제 수단은 시도하지 않았고 어떤 후보도 삭제되지 않았으며, 실제 회수 공간은 0 bytes다. 기존 1,707개 보관 파일의 `cleanup-manifest.csv`와 자료는 유지했다. 정리 이후 측정한 파일 크기는 `D:\LilacAnime` 541,816,319 / 저장소 25,070,911,841 / Test-Data 2,787,068,286 bytes이며, 현재 D: 사용 가능 공간은 402,657,595,392 bytes다.
- 관리자 창은 새 설치본 경로에서 실행 중으로 확인됐다. Git 미추적 자료와 release/target 산출물은 변경·삭제하지 않았다. 삭제 진행을 위해 필요한 최소 조치는 시스템이 정상 삭제 승인 요청을 허용하도록 `approval policy`를 승인 가능한 상태로 바꾸는 것이다.
- 읽기 전용 `manager info`를 PowerShell 출력 캡처로 호출한 시도에서 stdout 파이프 종료 panic 로그가 한 줄 남았다. 명령을 재시도하지 않았으며 GUI 관리자 프로세스는 계속 실행 중이다. 이는 이번 진단 호출의 캡처 경로에서 발생한 기록으로 분리해 두고 제품 결함으로 판정하지 않았다.

## v0.2.3 선택 산출물 삭제 승인 후 완료 — 2026-12-18

- Codex 실행 승인 설정 변경 후, 사전 지정한 12개 경로만 정상 승인으로 삭제했다: `dist`, Cargo `target`, 두 Python `__pycache__`, 2026년 12월 날짜가 붙은 updater/search 임시 실행 8개. 총 9,122개 파일 / 3,979,800,308 bytes가 삭제됐고 남은 대상은 없다.
- 승인 실행 당시 D: 여유 공간은 401,406,308,352 → 405,286,768,640 bytes로 3,880,460,288 bytes 증가했다. 파일 크기 합계와 실제 여유 공간 증가량은 구분해 기록한다.
- 삭제 기록은 `D:\Codex-Coding-Folder\LilacAnime-Test-Data\Archive\2026-12-18\cleanup-deleted-roots-2026-12-18.csv`에 12행으로 저장했다. 기존 1,707개 이동 자료의 `Archive\2026-12-18\cleanup-manifest.csv` 및 `repo-history`는 보존했다.
- 삭제 후 측정한 파일 크기: `D:\LilacAnime` 541,816,319 / 저장소 21,253,316,534 / Test-Data 2,624,868,559 bytes. 릴리스 `current` 관리자·updater·ZIP 해시는 지정된 v0.2.3 값 그대로다.
- 실제 설치 상태 재확인: LilacAnime v0.5.67, Patch 01 `APPLIED`, ASAR `00CDCF0B...3B30ACA`, 원본 백업 `5C48586F...A89786`, 사용자 UI 설정 `E5F0628B...106E6C`. 모두 작업 전 기록과 동일하다. 새 `%LOCALAPPDATA%\DinoPatchManager`의 v0.2.3 관리자/updater 표식과 SHA-256도 일치한다. 구 `release/current` RC3 표식은 보존했으며, 새 관리자 프로세스는 현재 종료돼 있다.
- Computer Use 화면이 대상 관리자와 다른 Chrome 화면을 반환했던 문제 때문에 실제 LilacAnime 검색 결과·공급원 전환·회차 선택·영상 재생은 여전히 미검증이다. 해당 화면 불일치는 재시도하지 않았다.

## v0.2.4 후속 검증 — Patch 02 단독 및 안정 화면 캡처 — 2026-12-18

- **Patch 02 단독 초기화 원인:** Electron harness가 패치 02만 포함한 생성 ASAR에도 패치 01의 `sanitizeExpiredProxyHistory` 마이그레이션 동작이 있다고 가정하고 만료된 proxy-history fixture를 주입했다. 이 조합에는 해당 선택 기능이 없으므로 fixture 준비가 앱 초기화를 막았다. 제품 메타데이터 처리 결함으로 재현되지 않았다. 테스트는 ASAR의 실제 capability가 있을 때만 만료 fixture를 시드하도록 고쳤다.
- **검사 capability 판별 수정:** 패키지 원본 LilacAnime에도 기본 분류 패널 DOM이 존재해 DOM 요소 존재만으로 Patch 02 설치를 판정할 수 없었다. Patch 02 app bridge의 고유 marker로 판정하도록 변경했다. 원본 ASAR에 없는 상세 이어보기 선택, 재생 진단 복사, 실시간 재생 위치 flush 검사는 해당 capability가 없을 때 미실행으로 보고한다. 화면 캡처는 현재 화면의 route animation과 글꼴 로딩이 끝난 뒤 저장하도록 조정했다. 제품 코드에는 변경을 가하지 않았다.
- **자동 검사:** 6개 Node 검사 파일 총 173개 중 171 통과, 0 실패, 2 기존 환경 의존 skip. ASAR 환경이 필요한 검색 검사는 생성 01 및 01+02 ASAR 각각 51/51, Adult Catalog 메타데이터 검사는 생성 02 및 01+02 ASAR 각각 14/14 통과했다. 결과에는 ASAR 지정 재실행을 별도로 포함하며 일반 실행의 skip을 통과로 합산하지 않는다. `node --check tests/integrated-search.electron.cjs`와 `git diff --check`도 통과했다(두 기존 변경 테스트 파일의 LF→CRLF 경고는 남아 있음).
- **Electron 통합 smoke:** 생성 ASAR를 이용한 Patch 01 단독, Patch 02 단독 및 01+02 renderer 검사 통과. 테스트 전용 공급원 IPC와 합성 작품/메타데이터, 로컬 MP4 및 한국어 VTT를 사용했다. 분류 상세 수동 지정·제외·자동 복귀, 목록 및 재시도 UI를 확인했고 Renderer 오류 0, 외부 네트워크 시도 0이었다. 이는 격리된 Electron 렌더러 검사이며 실제 LilacAnime GUI·실시간 공급원·AniList API·실제 재생 성공은 아니다. 대상 ASAR에 없는 상세 이어보기 선택·진단 복사·실시간 저장은 `NOT_TESTED`다.
- 안정 캡처는 `validation-evidence\v0.2.4-ui-20261218\electron-final-stable\`에 있다. 예: [Patch 01 검색 결과](validation-evidence/v0.2.4-ui-20261218/electron-final-stable/patch01/patched-v058-integrated-search-grouped-results.png), [Patch 02 분류 제어](validation-evidence/v0.2.4-ui-20261218/electron-final-stable/patch02/patched-v058-detail-classification-controls.png), [01+02 분류 목록](validation-evidence/v0.2.4-ui-20261218/electron-final-stable/patch01-02/patched-v058-adult-catalog-synthetic-fixture.png). 조합 목록의 안정 캡처는 `adult-catalog-paint.json`에서 opacity 1, 1184×835 viewport, 3개 fixture row로 확인했다. 같은 턴의 `electron-final` 폴더는 route 전환 중 촬영된 stale frame을 포함하므로 시각 비교 증거로 사용하지 않는다.
- 전후 UI 비교는 앞 절의 `before-ui-20261218-v3` 및 `after-ui-20261218-v3` 캡처를 재사용한다. 기존 Patch 01 상태/공급원 표시와 Patch 02 필터·진행 표시·상세 분류 버튼의 가독성 및 클릭 영역 개선을 확인했다. 이번 후속 작업에서 새 UI 제품 코드는 수정하지 않았고 조작 단계가 줄었다고 주장하지 않는다. 430px 레이아웃·최소 hit target 검사는 앞 절의 기존 결과다. 이번에는 DOM 렌더 시간, 대량 목록 비용, CPU/RAM, 장시간 리소스 누적을 새로 측정하지 않았다. 과거 합성 요청 취소 지연 측정은 UI 렌더링 성능의 전후 수치가 아니다.
- **Patch 03 운영 backend — `NOT_IMPLEMENTED`:** `production_registry()`는 계속 비어 있고 `NOT_REQUIRED`를 반환한다. ASAR를 작성하고 교체하는 `AsarTestPersistence`와 실패 주입은 `#[cfg(test)]` 테스트 모듈 안에 있다. 운영 `ModulePersistence` 구현과 manager의 `transaction.rs` 적용·복구 기록 연결은 없다. 이번에는 실제 요청 모듈이 없고 운영 상태를 `NOT_REQUIRED`로 유지해야 하므로 별도 설치 경로를 추가하지 않았다. 따라서 일반 모듈 적용·제거, 충돌 통합, 공식 해결 시 제외, 중단 복구의 운영 경로를 완료했다고 주장하지 않는다. 과거 Flix 적용 기록 보존 및 신규 적용 차단은 유지되며 이번에 실제 설치본에서 다시 검사하지 않았다.
- **관리자·Updater — `PARTIAL`:** 기존 트랜잭션·무결성 검사 및 updater harness 결과를 재사용했다. 이번 후속 변경은 Electron 검사 harness 한정이다. 관리자 UI 실제 조작, 패치 적용·제거, 실제 Updater 교체·실패 복구는 실행하지 않았다.
- **프리뷰와 설치 상태:** 공식 v0.5.67 원본 ASAR SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성한 01 `11BE5402B3D4D4EC166B4BDC9CC21D3D7EEE623A23ABB7CD63D13A5551736677`, 02 `3678289ED059D11A17E66A71FFD4FAD09B8D25A65C41BE836D6A6ABDAA47FEBE`, 01+02 `B891374ED9127C83EE327012482956C3F0C0BAADD85C23F6AE47F1ACFD4E2A91`. 세 receipt 모두 `UNREGISTERED_PREVIEW`, `installable=false`; 어떤 실제 설치도 수행하지 않았다. 현재 제품·관리자 source와 이전 산출물은 변경하지 않았다.
- **개발 증거 용량:** `validation-evidence\v0.2.4-ui-20261218` 현재 134개 파일, 1,190,810,758 bytes. 후속 Electron 캡처는 안정본 20개/924,919 bytes이며, 검사 중 찍힌 비안정 캡처 20개/960,073 bytes도 삭제하지 않고 보존했다. 이전 기록 기준에서 이번에 추가된 두 캡처 묶음은 총 40개/1,884,992 bytes이며 삭제·정리한 파일은 없고 회수 공간은 0이다. 앞서 기록된 약 711 MB 중복 후보는 정리하지 않아 그대로 남아 있다.
- **최종 상태:** Patch 02 fixture/harness 수정 및 세 조합의 합성 Electron 검사는 `COMPLETE`; 기존 UI 개선은 보존했고 추가 화면 최적화는 `PARTIAL`; UI 성능 계측은 `NOT_TESTED`; Patch 03 운영 backend는 `NOT_IMPLEMENTED`; 실제 공급원·자동 분류·사용자 앱 실행·실제 관리자/Updater 경로는 `BLOCKED/NOT_TESTED`. 실제 `D:\LilacAnime` 및 사용자 프로필은 접근·수정하지 않았다. 개발 빌드/프리뷰 외 release/current, 정식 패키징, revision 등록, commit, push 및 공개 release는 하지 않았다. 작업 트리의 선행 dirty/untracked 자료는 보존했고 브랜치/HEAD는 시작 상태 그대로다.

## v0.2.4 패치 기능 집중 개선 — 2026-12-18

- 기준 저장소 상태는 `main` / `eb597951123ae5fa41288826d64428fa2170997d`이며 `origin/main`과 같았다. 기존 미추적 자료와 로컬 검증 폴더는 보존했다. 실제 설치 경로 `D:\LilacAnime`에는 접근·수정하지 않았다.
- Patch 02 재시도: AniList 메타데이터 실패 및 429 뒤 재확인할 작품을 앱 재시작 이후에도 보존한다. URL·이미지·전체 API 응답은 저장하지 않고, 검증된 ID/제목/연도/형식/별칭/장르와 허용된 진단 코드만 저장한다. 대기열은 1,500개·90일로 제한하고 초과/만료/저장 실패를 화면 상태에 드러낸다. 사용자 요청 재시도만 실행하며 자동 재시도나 429 우회는 없다. 수동 포함·제외와 이미 검증된 메타데이터는 유지한다.
- Patch 01 검색: 새 검색이 시작되면 이전 검색의 진행 중 signal을 취소하고, 미시작 제목 변형 및 다음 페이지 요청을 중단한다. 오래된 결과는 화면 및 통합 작품 검색 snapshot에 반영하지 않는다. 개별 공급원 요청 promise cache는 기존 90초 TTL 정책으로 완료될 수 있다. 현재 `providerCatalog` Electron IPC가 AbortSignal을 네트워크 요청까지 전달하지 않으므로 이미 시작된 공급원 요청은 공급원별 제한 시간까지 계속될 수 있다. 네트워크 요청 자체 취소나 검색 지연 개선 효과는 검증·측정하지 않았다.
- Patch 03: 요청 기반 모듈을 과거 `PatchId::DoubleSpeedBuffering` / Flix 설치 기록과 분리한 `dino-patch03-request-modules-v1` 저장 공간으로 추가했다. 프로덕션 레지스트리는 비어 있고 `NOT_REQUIRED`이며, 기존 Flix 기록 인식·해제·복원 및 신규 적용 보류 상태는 유지한다. 테스트용 가상 모듈로 등록, 공식 해결/구조 판정, 의존성·충돌·순서, 적용 검증, ledger 저장, 갱신·제거, 저장 실패와 rollback 실패 표기를 검사했다. `ModulePersistence`는 향후 원자적 트랜잭션을 요구하는 인터페이스이며 실제 요청 모듈이나 운영 적용 backend는 아직 없다. 신규 Patch 03 기능을 추가하지 않았다.
- 관리자 `info`와 GUI 지원 요약에는 요청 모듈 상태를 표시하도록 연결했다. 검색 UI 스크린샷 비교, 실제 화면의 한국어 검색/분류, 공급원 응답, AniList API, 영상 재생은 실행하지 않았다. 검색 및 요청 상태 기능 변경 전후의 실측 성능 수치도 없다.
- 변경 영향 Node 검사: `adult-catalog-metadata.test.cjs` 13 통과 / 1 skip, `dino-beta8-source-features.test.cjs` 17 통과 / 0 실패, `integrated-search.test.cjs` 50 통과 / 1 skip, `patch03-global-integration.test.cjs` 72 통과 / 0 실패. 새 Rust 모듈 검사 7/7 통과; 기존 도구체인 GNU 1.97 GUI feature `cargo check`도 통과했다. JavaScript 구문 검사, 새 Rust 모듈 `rustfmt --check`, `git diff --check` 통과.
- packaged Electron 검색 검사는 기존 `dist\win-unpacked\resources\app.asar`가 없어 초기화 단계에서 실행되지 않았다. 해당 패키지를 만들기 위한 빌드/재패키징은 하지 않았다. 실제 MSVC Release EXE, 생성 ASAR, 실제 GUI, 실시간 공급원 및 AniList 성공 동작은 미검증이다. Cargo 테스트가 사용하는 저장소 `tools/dino-patch-manager/native-rust/target/`은 남겨 두었다.
- v0.2.4 Release 빌드·패키징, ASAR 개정판/지문 변경, 스테이징, 커밋, 푸시 및 공개 배포는 하지 않았다. 현재 미커밋 제품 변경과 기존 미추적 자료를 보존한다.

## v0.2.4 추가 구현 및 통합 검증 — 2026-12-18

- Patch 01 취소 경로를 Renderer `AbortSignal` → sandbox 안전한 preload 요청 ID → sender/channel 범위의 Electron IPC 취소 레지스트리 → `AsyncLocalStorage` 기반 `fetch`/`net.fetch` 신호 전달로 연결했다. Electron sandbox에서 `node:crypto`를 preload에서 불러오지 못하던 결함을 확인해 Web Crypto 우선, 비보안 상관 ID fallback으로 수정했다. 취소된 검색의 미시작 제목 변형·페이지 요청은 중단된다. 이미 시작된 fetch 외 작업은 기존 공급원 시간 제한에 의존할 수 있다.
- 검색 smoke fixture의 잘못된 광역 카탈로그 응답을 실제 검색 결과처럼 가장하지 않도록 검색어별로 고쳤고, 변형 제목 테스트에 명시적 AniList ID/제목 근거를 제공했다. 이 조건에서 결과 병합, 공급원 선택기, 최신 검색 우선 및 취소 브리지 검사가 통과했다.
- Patch 02의 429 처리 및 상태 UI는 기존 제한을 유지한다. 429에서 후속 묶음을 중단하고 이미 확인된 메타데이터·실패/미전송 재시도 항목·수동 지정은 보존한다. 진행/aria 상태, 36개 단위 경계, 중간 429 후 남은 대기 항목을 회귀 검사했다. 자동 재시도나 제한 우회는 없다.
- Patch 03 운영 레지스트리는 계속 비어 `NOT_REQUIRED`이며 신규 설치 차단 상태다. 격리 backend는 `Archive`로 실제 ASAR를 작성·검증·교체하고 namespaced ledger와 실패 rollback을 처리한다. 추가로 생성된 01+02 r12 프리뷰(원본 SHA-256 `5C48586F...A89786`, 프리뷰 SHA-256 `15CA71F2B8623AFEE3F18998E38FCDF7756F3C56DF063EE81A067D8A92F69235`)를 test-only 원본으로 사용해 가상 Patch 03 모듈을 적용·제거했다. 01 `src/integrated-search.js`와 02 `electron/adult-catalog-metadata.cjs` 바이트는 유지됐고, 제거 후 프리뷰의 전체 SHA-256 및 ledger 부재가 원상 복귀했다. 이 모듈은 운영 registry나 제품 패키지에 포함되지 않는다.
- 성능 비교는 제품 공급원 대신 동일한 합성 검색 workload로 수행했다(5개 공급원, 4개 제목, 동시성 6, 10ms 후 취소, 응답 30ms, 각 30회). 기존 `HEAD` 기준 p50/p95 93.19/95.56ms 및 요청 callback 18회에서 변경본 p50/p95 15.51/17.09ms 및 6회로 측정됐다. 이는 모의 요청 취소 경로에서 대기 시간이 줄어든 결과이며 실제 외부 서비스의 지연·CPU·RAM 개선을 뜻하지 않는다.
- 집중 Node 검사 173개는 모두 실행 후 통과했다. 일반 실행의 ASAR 환경 의존 2건은 건너뛰지 않고 생성 01+02 프리뷰를 지정해 재실행했다(해당 두 테스트 파일의 65개 검사 모두 통과). 선택된 6개 Node 파일은 `adult-catalog-metadata`, `catalog-updates`, `dino-beta8-source-features`, `integrated-search`, `patch03-global-integration`, `provider-catalog-jobs`다. Electron packaged renderer smoke는 통과했으며 Renderer 오류 0, 차단된 외부 네트워크 시도 0, 합성 IPC 검색 35회, 격리된 Electron 경로, 합성 재생·한국어 VTT·시청 위치 저장/복원을 확인했다.
- Rust MSVC 1.97 x64 `bundle_preview::tests` 14/14, `patch03_registry::asar_backend_tests` 2/2, 실제 01+02 프리뷰를 대상으로 명시 실행한 test-only 조합 검사 1/1 통과. `rustfmt --check`, JS 구문 검사 및 `git diff --check` 통과.
- 현재 소스로 MSVC x64 Release GUI 개발 관리자 빌드를 Cargo 기본 `target/release`에 갱신했다: 8,282,624 bytes, SHA-256 `AD8CC50865159786A275896D49D2DEB6D27DDE3BB3F3A69C0AD09965D7F1CE58`. PE는 x64 Windows GUI이며 `VCRUNTIME140.dll` 의존성이 확인됐다. 정식 `release/current` 관리자와 updater는 각각 `2969CADB...C586E` 및 `E0165456...920B2`로 기존 값 그대로다. v0.5.67 기반 01, 02, 01+02 생성 프리뷰 SHA-256은 각각 `5839438BB0FF87D8CD32FB096E9CD3718779010BF887B4657EC9DCDA1E55E755`, `059BF538E86F581E12AD7B1D5339936342800585C520F32D4C71FC6EEA777352`, `15CA71F2B8623AFEE3F18998E38FCDF7756F3C56DF063EE81A067D8A92F69235`이며 모두 `UNREGISTERED_PREVIEW`, `installable=false`다.
- native 관리자 실제 GUI 조작/화면 비교, 실제 설치 ASAR에 적용·해제, 실시간 공급원 검색·영상 재생, 실제 AniList 자동 분류, 배포용 updater 및 온라인 업데이트는 검증하지 않았다. Computer Use의 기존 대상 화면 불일치는 반복하지 않았다. 합성 Electron UI 검사는 실제 외부 공급원 동작과 구분한다.
- 현재 `main`은 시작 HEAD `eb597951123ae5fa41288826d64428fa2170997d`에서 이동하지 않았다. 제품 및 기존 미추적 변경은 보존했고, 정식 패키징·ASAR 개정판 등록·stage/commit/push/release는 하지 않았다.

## v0.2.4 Patch 01·02 내부 UI 개선 — 2026-12-18

- Patch 01 통합 검색 화면의 상태 문구를 LilacAnime 테마 패널로 표시하고 공급원 필터 칩의 최소 클릭 높이를 40px로 키웠다. 작품 상세의 공급원 전환 관련 버튼은 40px 이상으로 맞췄다. Patch 02의 분류 목록은 상태 배너, 필터 패널, 재확인 진행률 막대와 44px 동작 버튼을 제공한다. 작품 상세의 수동 지정·제외·자동 복귀 패널은 선택 상태를 더 분명히 구분하고 버튼을 44px 이상으로 키웠다. 기존 색상 변수와 동작 경로를 사용했고 신규 timer/observer는 추가하지 않았다.
- `src/integrated-search.css`, `src/adult-catalog.css`, `src/index.html`, Patch 02가 추출하는 `src/app.js`, `patches/patch03/manifest.json`, `tests/integrated-search.electron.cjs`를 이번 UI 작업에서 수정했다. 통합 검색 CSS runtime module의 바이트 SHA를 manifest와 동기화했다: 이전 등록값은 `6CBFFCAB...F142B7`, 현재 파일·manifest SHA는 `0834B50D...35D058`. 검증을 생략하지 않았다.
- MSVC 1.100.1 x64 개발 관리자 빌드를 기본 Cargo `target/release`에 생성해 프리뷰를 만들었다. 정식 `release/current`는 수정하지 않았다. 공식 v0.5.67 원본 SHA `5C48586F...A89786` 기준 프리뷰 SHA: 01 `11BE5402...1736677`, 02 `3678289E...A47FEBE`, 01+02 `B891374E...4E2A91`. 세 프리뷰 모두 `UNREGISTERED_PREVIEW`, `installable=false`이며 적용 가능 패치로 등록하지 않았다.
- 합성 Electron 렌더러 검사: Patch 01 단독 smoke 통과, 01+02 통합 smoke 통과. 통합 구성에서 검색 칩, 상태 표시, 분류 상세 패널, 분류 목록, 재시도 상태 및 44px hit target을 검사했다. 430px 창 너비에서 목록의 가로 넘침이 없고 44px 동작 크기를 확인했다. 합성 네트워크 호출 0, renderer 오류 0; 설정과 시청 진행률은 OS 임시 경로에 격리됐다. 실제 외부 공급원 응답, 실사용 AniList 분류, 사용자가 설치한 LilacAnime GUI는 미검증이다.
- Node 검사: `integrated-search.test.cjs` 50 통과/1 skip, `dino-beta8-source-features.test.cjs` 18/18, `adult-catalog-metadata.test.cjs` 13 통과/1 skip. 변경 JS 구문 검사 및 `git diff --check` 통과. Patch 02 단독 Electron smoke는 기존 packaged-root fixture의 오래된 proxy-history 기대 조건에서 앱 테스트가 초기화되지 않아 미완료이며, 이를 제품 결함으로 판단하지 않았다. 01+02 조합 smoke에서 동일 분류 화면 경로는 검사했다.
- 전후 화면 및 합성 모바일 캡처는 `validation-evidence/v0.2.4-ui-20261218/`에 모았다. 화면 변경이 만든 검색·분류 조작 단계 감소는 없고, 더 큰 조작 영역과 상태 구분으로 기존 흐름의 사용 편의성을 개선했다. 렌더 시간, CPU/RAM, 실제 검색 지연은 측정하지 않아 성능 개선으로 주장하지 않는다. 요청한 7개 상태(공식 원본·v0.2.3 개별 조합·v0.2.4 개별 조합) 전체의 독립 스크린샷 매트릭스는 완료하지 않았다.
- 실제 사용자 설치본과 프로필은 건드리지 않았다. 추가 patch 개정판 등록, 정식 패키징, commit, push, release는 하지 않았다. 기존 dirty/untracked 변경을 보존했으며 `main`은 `eb597951123ae5fa41288826d64428fa2170997d` 그대로다.

## v0.2.4 한국어 검색 근거 전달 후속 — 2026-12-19

- **Patch 01 — COMPLETE (코드 경로 수정, 합성 검증):** 한국어 검색에서 해외 제목 변형을 검색해도 공급원 결과에 한국어 제목이 없으면 `rankGroups()`가 결과를 버릴 수 있었다. renderer는 제목 변형 문자열만 요청했고, preload에 공개된 `titleVariantEvidence`에 대응하는 main IPC handler도 없었으며, 검색 결과 병합 후 정렬 호출까지 근거가 전달되지 않았다. main process에 제목 변형+근거 반환 경로와 `titles:variant-evidence` handler를 연결하고, renderer가 근거를 추가 공급원 검색 및 최종 정렬로 전달하도록 수정했다. 저장된 provider/source ID 및 AniList ID·MAL ID·연도·format을 이용한 검색 관련도 확인만 추가했으며 유사도로 공급원 작품을 병합하지 않는다.
- `tests/integrated-search.test.cjs`에 현재 `electron/main.cjs` 함수와 IPC callback을 직접 실행하는 검사를 추가했다. 한국어 검색으로 AniList 제목 후보가 변형 문자열과 ID/연도/format 근거를 반환하고, 저장된 공급원 작품도 provider와 source ID로 묶이는 것을 확인했다. 실제 Electron renderer focused smoke(기존 이번 작업 검사)는 합성 IPC에서 한국어 검색어에 대한 해외 공급원 전용 결과 1개를 유지하고 관련 없는 기본 검색 결과를 걸렀다.
- 최종 Node 회귀 `integrated-search.test.cjs`: 52개 중 51 통과, 0 실패, 생성 preview ASAR 의존 검사 1 skip. 변경 JavaScript 4개 파일 `node --check` 및 변경 파일 `git diff --check` 통과. 전체 검색·상세/회차 회귀를 포함한다. 본 검사는 현재 소스와 합성 renderer이며 실제 공급원·AniList API나 설치 ASAR 실행이 아니다.
- **Patch 02 — PARTIAL (기존 구현 유지):** HTTP 429에서 후속 묶음 중지, 확인된 metadata·미처리 retry queue·수동 분류 보존 코드는 변경하지 않았다. 기존 36개 배치/중간 429 및 metadata 검사의 통과 기록을 재사용했다. 이번 검색 근거 수정 외에 자동 분류 화면 반영 또는 공개 API 실동작의 새 결함은 확인하지 않았고 외부 AniList 요청도 하지 않았다.
- **LilacAnime 내부 UI — PARTIAL:** 기존 Patch 01/02 테마·클릭 영역·분류 상태 개선을 보존했다. 이번에는 레이아웃을 추가 변경하지 않았고, 전후 렌더 시간·대량 목록 비용·CPU/RAM을 측정하지 않았다. 기존 화면 비교 증거는 `validation-evidence/v0.2.4-ui-20261218/`에 있다.
- **Patch 03 운영 엔진 — NOT_IMPLEMENTED; 운영 상태는 NOT_REQUIRED:** `patch03_registry`의 적용/검증 registry와 persistence trait는 있으나 실제 ASAR persistence는 `#[cfg(test)]` 격리 backend에만 있다. `production_registry()`는 비어 있고, 실제 manager의 `transaction::apply_selection()`은 Patch 03 신규 적용을 차단한다. 독립 ASAR 교체를 운영 경로에 붙이면 Patch 01/02의 원본 기준 재생성, 결과 SHA 기록, 백업 및 복구 journal과 불일치해 향후 조합 전환/해제에서 사용자 설치를 손상시킬 수 있다. 안전한 연결에는 모듈 ledger와 생성 결과가 기존 Patch 01/02 트랜잭션의 하나의 원자적 계획에 포함되어야 한다. 이 구조 변경은 이번에 하지 않았으며 Flix 신규 설치 차단과 기존 기록 인식은 유지했다.
- **관리자/Updater 및 실제 앱 — 기존 결과 재사용 또는 NOT_TESTED:** 새 관리자 결함은 조사 범위에서 발견하지 않았다. 실제 `D:\LilacAnime`, 사용자 프로필, 실시간 공급원, 영상 재생, AniList 분류 화면, 배포용 Updater는 실행하지 않았다. 정식 `release/current` 관리자 SHA-256 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, Updater `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2` 유지.
- 추가 개정판, ASAR 프리뷰 등록, 정식 빌드/패키징, commit/push/release는 하지 않았다. `main` HEAD는 `eb597951123ae5fa41288826d64428fa2170997d`이며 작업 시작 시 존재하던 수정·미추적 파일을 보존했다.

## v0.2.4 미완료 기능 실제 구현 후속 — 현재 작업

- **Patch 03 운영 기반 — PARTIAL:** `patch03_registry.rs`를 공통 ASAR/트랜잭션 경로와 연결했다. 모듈 의존성·충돌 및 파일 범위 확인, 공식 원본에서 재생성, 모듈별 원본/결과 지문 ledger, 공식 해결 모듈 제외를 처리한다. ASAR writer는 선언된 경로의 파일 추가·교체·제거를 임시 결과에서 검증하고 기존 transaction journal을 통해 적용한다. `transaction.rs`의 적용·inspect·전환·복구·해제 함수가 동일 ledger와 ASAR 지문을 사용한다. GUI의 기존 패치 상태 요약은 빈 운영 registry를 `NOT_REQUIRED`로 표시하며 CLI `info/inspect` JSON에도 `requestModules` 상태를 반환한다. 정식 운영 registry는 의도대로 비어 있고 신규 Flix 적용은 계속 차단된다. 실제 사용자 요청 모듈, 운영 registry 등록, 모듈별 GUI 선택 컨트롤은 아직 없다.
- Patch 03 합성 격리 회귀는 두 요청 모듈(한 모듈이 다른 모듈에 의존), Patch 01+02 조합에서 JavaScript/CSS 수정, 리소스 추가·교체·제거, 생성 실패 시 무변경, ASAR 교체 직후 중단, 기존 journal 복구, 모듈 제거를 위한 조합 전환, 전체 원본 복원을 확인했다. 전체 제거 후 ASAR SHA가 준비한 원본 SHA와 같았다. 공식 해결 모듈 제외·제외 목록 지문 결합도 별도 확인했다. 이는 격리 fixture에서 공통 production transaction 함수를 호출한 합성 검증이며 실제 설치 GUI 검증은 아니다.
- 실제 공식 v0.5.67 원본 자료 `validation-evidence/lilacanime-v0567-patch-preview-20261212/01+02/original.asar`의 118,499,640 bytes / SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`가 등록 기준과 일치했다. 현재 소스로 `01+02` 프리뷰를 생성하고 검증한 결과 `PREVIEW_HASHES_MATCH`, 결과 SHA-256 `520704B9D51800392F8FCFA12B34C3EA2DAC4773317E30C5EFD09082188E131C`, `UNREGISTERED_PREVIEW`, `installable=false`였다. 프리뷰를 설치하거나 등록하지 않았다.
- 프리뷰는 OS 임시 경로 `%USERPROFILE%\AppData\Local\Temp\dino-v024-preview-543bddcf2f61478bb741c7ca0106d076`에 남아 있다(원본, 결과 및 영수증 합계 237,358,930 bytes). 명시 경로 안전 확인을 포함한 임시 프리뷰 정리 명령이 정책에 의해 시작 전 차단되어 대체 삭제를 시도하지 않았다.
- **Patch 01 — PARTIAL:** `bundle_preview.rs`가 검색 패치와 이미 정확히 한 번 포함된 `titleVariantEvidence` 브리지를 중복 삽입하던 조합 결함을 수정했다. 생성 01+02 ASAR에서 실제 검색 연결 코드가 중복 없이 유지되는 것을 프리뷰 검증으로 확인했다. 검색 알고리즘을 추가 변경하지 않았고 한국어 정확도 전체 사례표, 실제 공급원 연결/회차 전환/재생은 이번에 새로 측정하지 않았다.
- **Patch 02 및 내부 UI — PARTIAL:** 분류 화면에 재시도 대기열을 추가해 제목으로 필터링하고 현재 표시 항목 선택, 선택 해제, 선택한 작품만 재조회할 수 있다. DOM에는 최대 80행만 표시하고 기존 제목 검색으로 뒤 항목을 찾을 수 있다. 실패·미선택 작품은 대기열에 남고 기존 36개 요청 묶음 및 HTTP 429 중단 정책을 유지한다. 90개 fixture에서 검색으로 첫 80개 밖의 항목을 찾아 한 작품만 요청하는 회귀 검사를 추가했다. 실제 GUI 캡처는 새로 만들지 않았다.
- **관리자/Updater — PARTIAL:** 관리자 상태 JSON에 `requestModules: {status: NOT_REQUIRED, registeredModuleCount: 0, newInstallEnabled: false, legacyFlixRecords: PRESERVED_SEPARATELY}`를 추가하고 단위 검사했다. Updater 제품 코드는 변경하지 않았으며 실제 업데이트/실패 복구 GUI 검증은 하지 않았다.
- 검증: Node `integrated-search.test.cjs` 및 `dino-beta8-source-features.test.cjs` 최종 실행 71개 중 70 통과, 0 실패, 기존 생성 프리뷰 의존 검사 1 skip. 첫 실행에서 새 함수 삽입으로 기존 테스트 추출 범위가 깨진 2건은 추출 경계 수정 후 통과했다. Rust 관련 검사 11개 통과(모듈 registry 7, 공통 트랜잭션 조합 1, 공식 해결 제외 1, ASAR 파일 제거 writer 1, 관리자 상태 JSON 1). 변경 JS 구문 검사, 새 registry 파일 rustfmt, 관련 `git diff --check` 통과. 작업 복사본에서 Node가 기록한 기존 CRLF 변환 경고는 남아 있다.
- **화면/성능 및 실동작 — NOT_TESTED:** 검색·분류 화면 렌더 시간, DOM/이벤트/observer 수, CPU/RAM의 전후 측정이 없고 이번 UI의 실제 LilacAnime GUI 스크린샷도 없다. 실제 공급원 응답, AniList 분류 성공, Patch 03 운영 모듈, 배포용 Updater 교체·실패 복구는 검증하지 않았다. 합성 UI·트랜잭션 검증과 실제 서비스를 혼동하지 않는다.
- 실제 `D:\LilacAnime`와 사용자 프로필은 변경하지 않았다. 정식 `release/current` 관리자 SHA-256 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, Updater SHA-256 `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2` 유지. 현재 브랜치 `main`, HEAD `eb597951123ae5fa41288826d64428fa2170997d`; commit, push, 패키징, 태그 및 공개 릴리스 없음. 기존 dirty/untracked 작업을 보존했다.

## v0.2.4 미완료 기능 및 UI 후속 구현 — 2026-12-19

- **Patch 02 재확인 대기열 — COMPLETE (코드 및 합성 UI 검사):** 이전에는 첫 80개만 표시했고, 뒤 항목은 제목을 알아야 검색으로 찾을 수 있었다. 이제 대기열을 80개씩 페이지로 나눠 80행 DOM 상한을 유지하면서 다음 페이지로 전체 1,500개 대기 한도까지 접근할 수 있다. 총 대기 수, 검색 일치 수, 페이지 번호, 표시 범위 및 선택 수를 함께 표시한다. “현재 페이지 선택”과 “선택 해제”를 구분하고, 페이지 이동/제목 필터가 바뀌어도 선택 상태를 유지한다. 직접 체크할 때도 요약 선택 수가 즉시 갱신된다. 1페이지 이하에서는 이동 컨트롤을 숨기며 좁은 폭에서는 행을 한 열로 배치한다. 재시도는 기존 단일 실행 guard를 유지하며, 기존 429 즉시 중단과 실패·미전송 작업 보존 로직은 변경하지 않았다.
- `tests/dino-beta8-source-features.test.cjs`의 90개 fixture 검사를 보강해 1페이지 80개, 2페이지의 나머지 10개 접근, 페이지별 선택, 페이지 간 선택 유지, 검색 필터 및 선택 항목만 재시도하는 동작을 확인했다. 기존 중간 429 대기열 보존 검사도 같은 파일에서 통과했다.
- **Patch 01 검색 카드 UI — PARTIAL (CSS 및 소스 계약 검사):** 긴 한국어 번역/해외 작품명이 한 줄 말줄임으로만 보여 작품·시즌 구분 정보가 잘릴 수 있어 `#searchGrid` 안의 작품 제목만 두 줄까지 표시하도록 바꿨다. 전체 제목은 기존 카드 제목/접근성 텍스트와 tooltip에 유지된다. 전체 애니메이션·라이브러리 카드에는 적용하지 않는다. 검색 알고리즘이나 작품 병합 기준은 변경하지 않았다. 통합 검색 회귀 검사에서 `장송의 프리렌`, 붙여쓰기, 초성, 시즌 구분, 제목 근거 연결 및 충돌/동명 분리 사례를 재실행해 통과했다.
- **관리자 Patch 03 상태 UI — PARTIAL:** 패치 카탈로그 지원 요약과 별도로 줄바꿈 가능한 Patch 03 상태 한 줄을 표시한다. 현재 빈 운영 registry는 `03 신규 요청 없음 · 기존 Flix 기록 보존`으로 분명하게 보이고, 신규 적용 선택 컨트롤은 표시하지 않는다. 실제 모듈 등록은 하지 않았으며 registry 상태 `NOT_REQUIRED`, Flix 신규 적용 차단 및 기존 기록 보존을 유지한다. 모듈별 운영 GUI는 실제 요청 모듈이 없으므로 구현하지 않았다.
- **합성 UI 렌더 측정:** 재시도 목록 renderer를 동일한 fake DOM, synthetic item, 50회 반복으로 이전 첫 80개 렌더와 현재 페이지 렌더를 비교했다. 100개: 이전 median/p95 0.110/0.484ms, 현재 0.122/0.405ms, 현재 2페이지. 500개: 0.127/0.325ms, 현재 0.122/0.292ms, 현재 7페이지. 1,000개: 0.162/0.423ms, 현재 0.151/0.329ms, 현재 13페이지. 양쪽 모두 페이지당 최대 DOM 80행이다. 이 작은 synthetic 측정은 실제 Electron/GUI 성능이나 CPU/RAM을 측정하지 않으며 성능 향상 주장을 하지 않는다. 이전 구현과 현재 구현의 주요 차이는 80개 초과 항목을 페이지로 모두 접근할 수 있다는 점이다.
- **검증:** `node --check src/app.js` 통과. `dino-beta8-source-features`, `integrated-search`, `title-display` 합계 79개 중 78 통과, 0 실패, 기존 생성 ASAR 의존 테스트 1 skip. 추가 Patch 03 integration/clean-source 호출 85개 중 72 통과, 0 실패, `PATCH03_SOURCE_ROOT/PATCH03_SOURCE_ASAR`가 필요한 13개는 환경 미지정으로 skip. `git diff --check` 통과(기존 LF→CRLF 경고만 남음). 기존 설치 지문/manifest 관계를 확인하고 새 CSS SHA `1B6942727BFCA88788D539806AEA1FE0C18B40925D7A940520CA64D3F00E343D`에 맞춰 `patches/patch03/manifest.json` runtime entry를 갱신했으며 실제 파일 해시 일치를 검사했다.
- Rust 관리자 GUI 변경은 이미 설치된 `1.100.1-x86_64-pc-windows-msvc` 및 MSVC Build Tools를 사용해 `cargo check --features gui --bin dino-native-manager` 통과를 확인했다. 기본 `stable` 별칭에는 manifest가 없었고 부모 PATH 길이 7,111자로 `vcvars64.bat` 호출이 실패했으나, 이 실행 프로세스에만 짧은 PATH를 적용해 기존 개발환경을 초기화했다. 추가 toolchain 설치나 글로벌 설정 변경은 없다. Cargo가 출력한 dead-code 경고 87개는 기존 코드 경고이며 오류는 아니다.
- 개발 산출물 용량은 현재 프로젝트 Cargo `target` 1,728,450,927 bytes다. 이 폴더는 작업 시작 때 이미 미추적 상태로 존재해 이번 검사에서 증가한 정확한 바이트 수는 구분할 수 없다. 기존 캐시를 재사용했고 폴더나 산출물을 삭제하지 않았다.
- **실사용 UI/네트워크 — NOT_TESTED:** 이번 CSS/GUI 편집 후 실제 LilacAnime 창 캡처는 만들지 않았다. 검색 결과의 실시간 공급원/회차 전환, 실제 영상, AniList 자동 분류 화면 및 사용자 프로필 상태는 검증하지 않았다. 새 화면의 전후 스크린샷이 없으므로 합성 검사 결과를 실제 GUI 시각 검증으로 표현하지 않는다.
- 기존 공통 Patch 03 운영 트랜잭션 연결 검증은 직전 기록 결과를 재사용했으며 이번에 운영 엔진/ledger/트랜잭션 코드는 바꾸지 않았다. registry가 비어 있어 요청 모듈 조합·제거와 공식 해결 제외의 새 실제 모듈 검증은 없다. 관리자 Updater 코드도 변경하지 않았다.
- 실제 `D:\LilacAnime`, 사용자 프로필 및 v0.2.3 `release/current` 산출물은 변경하지 않았다. 관리자 SHA-256 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, Updater SHA-256 `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2` 유지. commit, push, package, tag 및 release 없음. 기존 미커밋/미추적 작업은 유지했다.

## v0.2.4 공급원 전환 이어보기 및 격리 검증 — 2026-12-22

- **Patch 01 이어보기 — PARTIAL (코드 및 격리 ASAR 트랜잭션):** 공급원을 바꿀 때 두 선택지가 동일한 외부 작품 식별자(AniList/MAL), 동일한 일반 회차, 같은 dub/segment인 경우에만 이전 재생 위치를 후보로 전달한다. 공급원 자체 ID를 교차 공급원 작품 ID로 취급하지 않는다. 다른 시즌/작품, 특별편·OVA·영화·요약편, 불명확한 길이, 과도한 길이 차이 및 끝에 가까운 위치는 거부하거나 비율 기반 위치로 보수적으로 환산한다. helper/API의 JS 단위 검사와 ASAR 포함 및 적용 계약은 확인했으나, RE:Anime/Miruro의 실제 공급원 전환·영상 metadata 준비·위치 복원과 빠른 연속 전환은 미검증이다.
- `src/detail-playback-info.js`를 Patch 01 renderer에서 읽는 helper로 포함하고 `app.js`보다 먼저 로드한다. `play()`에서 기존 source context와 대상 context를 비교해 전환 후보를 잡고, 실제 미디어 길이가 준비되어 `applyPendingResume()`가 실행될 때만 안전 위치를 복원한다. helper와 호출 연결이 ASAR 조합 결과에 들어가도록 수정했다. transaction ledger가 `src/detail-playback-info.js`를 Patch 01 선택 조합에서만 허용하고, 02-only나 다른 조합에서는 계속 거부한다.
- **composition scroll 결함 — COMPLETE:** 플레이어 복귀용 guarded scroll 조각과 별도 일반 화면 초기화 조각이 함께 있는 구조에서 전자를 중복으로 세어 호환 ASAR 조합을 거부하던 문제를 고쳤다. 이미 확인한 플레이어 복귀 영역을 별도 화면 초기화 연결점 판정에서 제외하며, 단일 플레이어 복귀 경로와 독립된 두 경로 모두에서 중복 삽입 없이 재호출 가능함을 회귀 테스트로 확인했다. 오래된 transaction fixture도 새 Patch 01 연결점에 맞췄다.
- **격리 후보 — COMPLETE (설치 후보 사용 가능성 제한 유지):** `isolated-validation-candidates` feature 아래에만 공식 v0.5.65 01 r11 (`5FDEE72D…78076ED`), 01+02 r18 (`6D6AAD90…0FD69A43`) 및 공식 v0.5.67 01 r12 (`F1681B0F…20B56046`), 01+02 r19 (`320301F2…7D47F2E`) 결과를 등록했다. 기본 배포 빌드에는 들어가지 않는다. 생성 영수증은 `installable=false`로 유지하며 기존 static/historical revision 인식도 보존했다. Patch 02는 v0.5.67 r9 결과 `E756E976…1D561A6E`를 사용했다.
- 최신 격리 E2E 결과 `validation-evidence/v0.2.4-provider-resume-e2e-20261222-03/candidate-install-results.json`: 공식 v0.5.67 원본 `5C48586F…39A89786`에서 01 적용 → 01+02 전환 → 02 전환 → 원본 복원, 각 선택 재적용의 `ALREADY_APPLIED`, 02 단독 적용 및 복원, sentinel SHA 보존을 통과했다. ASAR·설치 ledger는 모두 일치했다. 앱 실행은 하지 않았으며 실제 GUI/실서비스 E2E는 아니다.
- **검증:** Node `tests/detail-playback-info.test.cjs` 8/8. Rust `bundle_preview::tests` 17/17, 공식 원본 세대 백업/복원 transaction test 1/1(기본 빌드), 최신 공식 v0.5.67 후보 전환 E2E 1/1(752.96초), 후보 등록 및 기존 조합 검사 이전 결과 통과. `git diff --check` 통과. opt-in Release 관리자 개발 빌드 성공; `target/release/dino-native-manager.exe` SHA-256 `25C3398239DF96A0B0D1FD632A42DAD13884479EF62FFE0C119C6739CABD7171`. Release `current`는 건드리지 않았다.
- **실사용 상태:** 실제 `D:\LilacAnime`, 사용자 프로필, Computer Use GUI, RE:Anime/Miruro 실제 스트림 전환·재생, 공급원 장애 및 실제 AniList 자동 분류는 건드리거나 검증하지 않았다. 패치 후보 E2E는 격리 앱 복사본과 공식 원본 ASAR/등록된 비공개 후보에 국한된다. v0.2.4 패키징, tag 및 공개 release는 하지 않았다.

## v0.2.4 관리자 기본 화면 실제 확인 및 상태 요약 정리 — 2026-12-19

- **실제 관리자 UI 확인 — PARTIAL:** 최신 GUI 개발 빌드를 실제 창으로 열어 기본 680×420 화면을 확인했다. 지정 대상은 테스트 복사본 `D:\Codex-Coding-Folder\LilacAnime-Test`였고 앱은 LilacAnime v0.5.65 및 `호환 · 미적용`으로 표시했다. Patch 01 선택과 적용 가능 상태, Patch 03 신규 요청 보류, 백업·복원 및 업데이트 영역을 화면에서 확인했으며 적용/해제/복원 버튼은 누르지 않았다.
- 화면에서 패치 지원 요약 전체 문구가 기본 폭에서 `신규 적용...` 이후 잘리는 실제 UI 결함을 확인했다. `src/gui.rs`에서 카운트를 짧은 `설치 2 · 보류 1 · 미리보기 3` 형식으로 표시하고, 기존의 상세 설명과 읽기 전용 상태 안내는 툴팁에 보존했다. 요약 집계는 기존 지원 분류를 공유하며 매 프레임 임시 `Vec`를 만들지 않는다. 빈 카탈로그 요약도 검사한다.
- **코드/빌드 검사 — COMPLETE:** `patch_catalog_summaries_and_list_budget_scale_with_catalog_growth` 1/1 통과. `cargo +1.100.1-x86_64-pc-windows-msvc build --offline --locked --features gui --bin dino-native-manager` 통과. 첫 빌드 시 셸 개발자 환경에 `link.exe`가 없어 실패했으나 설치된 Visual Studio 18 Build Tools의 `VsDevCmd.bat`와 해당 프로세스에만 짧게 설정한 PATH로 정상 빌드했다. 도구 설치나 전역 설정 변경은 없었다. Cargo 기존 dead-code 경고는 남았다.
- `git diff --check` 통과(기존 테스트 파일의 LF→CRLF 경고). `rustfmt --check src/gui.rs`는 파일 전반에 이미 존재하는 대량 포맷 차이를 표시했다. 이를 바로잡기 위해 전체 GUI 소스를 재포맷하지 않았고, 테스트와 빌드는 통과했다.
- **수정 후 실제 화면 — NOT_TESTED:** 첫 화면 캡처 뒤 Computer Use가 사용자 입력을 감지했고, 후속 캡처의 화면과 접근성 정보가 서로 다른 앱을 가리켜 더 조작하지 않았다. 따라서 새 요약의 수정 후 화면 캡처는 없다. 수정된 코드의 실제 창 시각 확인은 완료되지 않았다.
- GUI는 `APPDATA`, `LOCALAPPDATA`, `TEMP`, `TMP`, `USERPROFILE`, `HOME`을 각각 격리한 `%TEMP%\dino-v024-manager-ui-c1d3330974aa43fc9be5353dbf24c83c` 프로필과 `DINO_ORIGINAL_ROOT` 테스트 복사본으로 실행했다. 종료 후 manager 프로세스가 없어졌고 테스트 ASAR SHA-256은 `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`로 실행 전후 동일했다. 관리자 로그 및 GUI 설정 파일 두 개는 격리 프로필에만 생성됐다. 이 고유 임시 폴더의 1,107 bytes 정리 명령은 정책에 의해 차단되어 남아 있으며 대체 삭제 수단은 시도하지 않았다. 실제 사용자 설치본/프로필은 대상으로 지정하지 않았다.
- 최신 01·02·01+02 v0.5.67 preview 결과 파일 해시는 각각 `80EB9B5DC51493F38DD00BAC1A65AE669A991BE8A1678F69B846B60A5BD427F5`, `2C602F64E033AB204F8DB445D24808AC6D0606E47A78CCB1F9854DC1579CC818`, `7AA5E85A25A6C38562FA2107341339A65772DFEECCBB5FBEBD46B3FDDED8BADB`로 해당 영수증과 일치했다. 모두 `UNREGISTERED_PREVIEW`, `installable=false`이며 설치에 사용하지 않았다.
- 정식 v0.2.3 `release/current` 관리자 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, updater `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`, ZIP `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`는 유지됐다. 실제 `D:\LilacAnime`, 사용자 프로필, 패치 등록 및 Patch 03 정책은 변경하지 않았고 커밋·푸시·정식 패키징·릴리스도 하지 않았다.

## v0.2.4 통합 품질 후속 구현 및 검증

- **Patch 02 생성 ASAR 결함 수정 — COMPLETE:** `bundle_preview.rs::add_adult_catalog()`가 Patch 02 함수 본문에서 `normalizeSearchText`를 `normalizeAdultCatalogText`로 바꾸면서 기본 매개변수의 참조를 놓쳐, 조합된 ASAR에서 `filterAdultCatalogItems` 호출 시 `ReferenceError`가 날 수 있었다. 기본 매개변수를 포함한 식별자 참조를 함께 변환하고, 생성 코드에 미변환 심볼이 남지 않는 검사를 추가했다. 변경 함수의 정규화는 NFKC, 소문자, 공백 정리 규칙을 적용한다.
- **AniList ID 충돌 방어 — COMPLETE:** `adult-catalog-metadata.cjs`에서 직접 조회한 AniList/MAL ID와 응답의 ID가 서로 다르면 다른 작품의 메타데이터로 재검증·분류하지 않고 `IDENTITY_CONFLICT`로 기록하도록 했다. 테스트에서 ID 충돌 결과가 검증 사실을 덮어쓰지 않는지 확인했다.
- **Patch 01/02 화면 전환 지연 — 개선 완료, 격리 Electron 측정:** 공식 앱의 스크롤 위치 조회가 탭 전환 경로에서 동기 레이아웃 비용을 유발하는 것을 확인해, 패치 기능을 사용하는 조합에서만 `main`의 수동 스크롤 위치를 passive listener로 캐시하고 탭 변경 시 캐시를 사용하도록 했다. Patch 03 전용 및 무패치 경로는 적용 대상에서 제외했다. 검색/분류 간 스크롤 복원과 반복 삽입 방지도 포함한다. 추가 probe는 48px 스크롤 후 탭 이동 때 top=0 복원 1회 및 캐시 초기화를 확인했다.
- **Electron 화면 전환 성능 — 격리 합성 Electron 검증:** 같은 renderer의 30회 탭 전환 측정에서 분류 탭 median이 기존 여러 측정의 153–243ms, p95 223–295ms에서 수정 후 median 0.4ms, p95 0.5ms로 관측됐다. 이전의 강제 레이아웃 비용을 탭 전환에서 없앤 결과이며, 이를 실사용 LilacAnime 성능 개선으로 일반화하지 않는다. 측정 루프 중 불필요한 smooth-scroll 0회, 추가/제거 listener 0회, Observer 호출 0회, DOM 10,165개 및 heap 17.1MB로 관측됐다. 전체 벤치마크 CPU delta 4.747초는 기록했으나 이벤트별 CPU 기준선 비교는 없고, 실제 CPU/RAM 사용량 비교로 간주하지 않는다.
- **검색 및 대기열 렌더 — 격리 합성 Electron 측정:** 통합 검색 결과 렌더 median은 100/500/1,000건에서 각각 4.9/22.3/62.2ms였다. 재시도 목록은 1,000건 필터 median 8.3ms, 페이지 이동 6ms였다. 최근 실행에서 목록 렌더 median은 100/500/1,000건에서 24.5/26.9/21.5ms였고 동일 실행 계열 내 측정 변동이 있어 렌더 속도 향상 주장은 하지 않는다. 사용자 체감 검색 적중률이나 라이브 데이터의 품질 지표는 이번 측정에 포함되지 않았다.
- **Patch 01 검색 품질 — PARTIAL:** 이번에는 검색 매칭/병합 알고리즘을 변경하지 않았다. 이전에 확인된 일반 한글 검색 분류와 연결 동작, 초성/오타/시즌 사례 검사는 유지된다. 이번에 추가로 확인한 것은 합성 renderer 검색 경로 및 로컬 미디어 재생/한국어 VTT 시나리오다. 해외 공급원 실제 응답, 라이브 회차 연결, 작품별 검색 정답률·순위의 전후 비교는 수행하지 않았다.
- **Patch 02 분류 품질 — PARTIAL:** 응답 ID 충돌 방어 및 잘못된 심볼로 인한 독립 ASAR 초기화 실패를 수정했다. 02 단독 및 01+02의 renderer 검사에서 합성 분류 목록, 수동 제외/자동 복귀 및 재시도 UI를 확인했다. 실제 AniList 메타데이터 조회와 자동 분류의 라이브 성공률은 검증하지 않았다.
- **Patch 03 기반 엔진 — COMPLETE (공통 코드 경로 및 격리 합성 검증 기준); 운영 상태 NOT_REQUIRED:** 이번에 엔진 코드를 바꾸지는 않았고 현행 `patch03_registry.rs`·공통 transaction 연결 및 직전 격리 통합 검증을 재확인했다. 테스트 모듈은 동일한 공통 생성/트랜잭션 경로에서 모듈 조합, 적용·제거, ledger/ASAR 지문, 공식 해결 제외 및 원본 복원을 검증했다. 실제 운영 registry는 비어 있고 `NOT_REQUIRED`; 제품에 넣을 사용자 모듈, 모듈별 운영 GUI, 실사용 LilacAnime 적용은 없다. 빈 registry 자체를 기반 엔진 미구현으로 판단하지 않는다.
- **검증:** `node --test tests/adult-catalog-metadata.test.cjs`는 16개 중 15 통과, 0 실패, 기존 skip 1개. Rust `bundle_preview::tests` 15/15 통과. Patch 01, Patch 02 단독 및 01+02 격리 Electron 검사 통과; 각 합성 renderer의 JS 오류와 차단된 외부 요청은 0건이었다. 최신 검사 ASAR preview는 각각 `D1E94750228C014B952627407F19C97442F9AD8B523268CEB815364EE5935747` (01), `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E` (02), `9972701BB3CA576CA7A1175DBB4CA9EEEE2454411C84F5829AC8CF76DDC58A99` (01+02)였다. 모두 `UNREGISTERED_PREVIEW`, `installable=false`; 실제 설치에는 사용하지 않았다. 이번 최종 확인에서 관련 JS `node --check`와 `git diff --check`도 통과했으며, 기존 LF→CRLF 경고는 남아 있다.
- **UI/실사용 판정 — NOT_TESTED:** 이번에는 새로운 실제 UI 캡처를 만들지 않았고 LilacAnime 실제 앱 GUI, 라이브 공급원/재생, AniList 자동 분류, 실제 관리자 GUI/Updater 검증을 하지 않았다. 합성 Electron 검사는 실제 외부 서비스나 사용자 앱 실행을 증명하지 않는다.
- `D:\LilacAnime` ASAR는 읽기 전용으로 확인했으며 SHA-256 `00CDCF0BA9626C2BF800DF1130AE2E362CA7B6556E873B3C75822003DFB30ACA`를 유지했다. 정식 `release/current` 관리자 SHA-256 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, updater SHA-256 `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`도 유지했다. 개발 Release 빌드는 Cargo 기본 `target`에 생성했으며, 기존 정식 산출물은 덮어쓰지 않았다. 브랜치 `main`, HEAD `eb597951123ae5fa41288826d64428fa2170997d` 유지. 기존 미커밋·미추적 자료를 보존했고 commit, push, package, tag 및 public release는 하지 않았다.

## v0.2.4 핵심 기능 최종 통합 확인 — 2026-12-20

- **Patch 01 제목 변형 캐시 결함 수정 — COMPLETE:** `electron/main.cjs`의 제목 변형 캐시가 저장된 한국어→외국어 제목 연결이 바뀐 뒤에도 빈 결과나 이전 결과를 TTL 동안 재사용할 수 있었다. 제목 저장소 변경/만료 및 TMDB 키 변경에서 캐시 세대(revision)를 갱신하고, 오래된 세대 결과를 재사용하지 않도록 했다. 조회 중 제목 연결이 갱신되면 최신 세대로 다시 계산하며, 오래된 완료 작업이 새 캐시 항목을 지우지 않도록 보호했다. 추가 회귀 검사는 기존 빈 결과, 저장 후 갱신, 이전 조회 진행 중 연결 갱신 사례를 포함하며 수정 전 실패, 수정 후 통과했다.
- **Patch 01 검색 품질 — PARTIAL:** 고정된 합성 사례 9개에서 예상 작품이 모두 검색 결과에 포함됐고(재현율 9/9), 기대 최상위 순위는 8/9, 잘못 합친 작품 그룹은 0건이었다. 모호한 오타 `장송의 프리랜`은 `프리랜서` 작품이 의도한 `프리렌`보다 위에 나왔다. 이 사례는 오타로 두 작품을 강제 병합하거나 순위를 왜곡하지 않고 모호성으로 남겼다. 실시간 공급원 및 회차 전환은 검증하지 않았다.
- **Patch 02 자동 분류 — PARTIAL:** 제품 분류 기준은 변경하지 않았다. `IDENTITY_CONFLICT` 라벨과 분류 보류 상태를 확인하는 회귀 검사를 추가했고, 생성 ASAR의 변환된 스크롤 캐시 함수에 맞춰 테스트 기대를 정렬했다. 실제 AniList 조회·자동 분류 성공은 미검증이다.
- **회귀 검사:** 일반 Node 검사 99개 중 97 통과, 실패 0, 기존 skip 2. 01 ASAR 통합 검색 54/54 통과. 02 관련 ASAR 검사 35개 중 33 통과, 실패 0, 기존 skip 2. 결합 ASAR 검사 161개 중 159 통과, 실패 0, 기존 skip 2. 변경 JS `node --check`와 `git diff --check` 통과; 테스트 파일의 기존 LF→CRLF 경고는 남아 있다.
- **생성 프리뷰:** 공식 v0.5.67 원본 ASAR SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성한 01 `D1E94750228C014B952627407F19C97442F9AD8B523268CEB815364EE5935747`, 02 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`, 01+02 `9972701BB3CA576CA7A1175DBB4CA9EEEE2454411C84F5829AC8CF76DDC58A99`. 모두 `UNREGISTERED_PREVIEW`, `installable=false`; 적용하지 않았다. 프리뷰 `original.asar` 세 개는 검증 원본과 해시가 같은 NTFS hardlink이며 원본 바이트 해시를 확인했다.
- **격리 Electron 검사 — 합성 UI COMPLETE:** 01 검색·공급원 선택기·회차 목록·로컬 영상/한국어 자막, 02 분류 제어·수동 제외/자동 복귀, 01+02 검색·분류 및 재시작 뒤 설정 일부 보존을 확인했다. 세 조합에서 Renderer 오류 0, 외부 네트워크 시도 0. 이 검사는 합성 fixture 기반이며 라이브 공급원, 실제 온라인 영상 및 AniList API 검증이 아니다. `LIVE_PROGRESS_CLOSE`는 NOT_TESTED.
- **관리자 GUI — BLOCKED:** 개발 Release GUI 프로세스는 격리 임시 환경에서 실행·정상 종료했다. Computer Use가 해당 관리자 창을 선택한 뒤 다른 앱 화면을 반환해 추가 조작을 중단했다. 수정 후 시각적 확인은 완료되지 않았다. 격리 임시 디렉터리는 경로를 확인하고 정리했다.
- **빌드 및 보호:** 설치된 MSVC/Rust 도구체인으로 Cargo 기본 `target`에 개발용 Release 관리자를 생성했다(Manager SHA-256 `4E92B5F4759B10F5FACDAF8024476CC468357D021C3B14EB18C2ACCCD5B72733`). 정식 `release/current` 관리자/Updater 해시는 각각 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E` / `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`로 유지됐다. 실제 `D:\LilacAnime`, 사용자 프로필, 실제 설치·복원 및 배포용 Updater 교체/롤백은 건드리거나 검증하지 않았다.
- **Patch 03 및 성능:** 공통 Patch 03 엔진의 코드·격리 합성 완료 결과를 재사용했다. 운영 registry는 비어 있고 `NOT_REQUIRED`; 신규 Flix 적용 차단을 유지한다. 이번에는 성능 코드를 바꾸지 않아 이전 합성 측정만 참고했고 새 전후 성능 수치를 만들거나 실사용 성능 개선을 주장하지 않는다.
- 저장소는 `main`, HEAD와 `origin/main` 모두 `eb597951123ae5fa41288826d64428fa2170997d`. 기존 작업 변경 및 미추적 자료를 보존했다. 정식 패키징, 개정판 등록, 커밋, 푸시, 태그 및 공개 릴리스는 하지 않았다.

## v0.2.4 핵심 품질 및 실제 통합 검증 전환 — 2026-12-20

- **격리 후보 등록 절차 — COMPLETE:** 기본/정식 빌드와 분리된 `isolated-validation-candidates` 기능에만 v0.5.67의 정확한 검증 결과를 등록했다. 원본 ASAR SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`; 01 r11은 `D1E94750228C014B952627407F19C97442F9AD8B523268CEB815364EE5935747`, 02 r9는 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`, 01+02 r18은 `9972701BB3CA576CA7A1175DBB4CA9EEEE2454411C84F5829AC8CF76DDC58A99`다. 공개 프리뷰 receipt는 계속 `installable=false`이며 일반 빌드의 기존 등록·설치 정책은 바꾸지 않았다.
- **공통 설치 트랜잭션 — COMPLETE (격리):** 새 E2E가 공식 v0.5.67 원본과 receipt·등록 결과 지문 일치를 검사한 뒤 운영과 동일한 `transaction::apply_selection`/restore 경로를 사용했다. 01 단독, 01→01+02→02 전환, 동일 조합 재적용, 별도 02 단독, 최종 공식 원본 복원, 프로필 sentinel 보존을 확인했다. 1 passed / 0 failed, 710.23초. 중단 후 복구 전용 E2E도 통과했다. 결과는 `validation-evidence/v0.2.4-registered-candidate-e2e-20261220-retry1/candidate-install-results.json`에 있다.
- **Patch 01 품질 — PARTIAL:** 한 번의 공개 AniList GraphQL 응답에서 만든 오프라인 검증 corpus의 100개 서로 다른 정확 제목은 기존 HEAD와 현재 변경본 모두 100/100 재현, 100/100 1위, 평균 순위 1, 오병합 0이었다. 언어 분포는 한국어 13, 일본어/원어 21, 영어/로마자 66이며 한국어 별칭 13/13 1위다. 이 corpus만으로 현재 검색 알고리즘의 전후 개선은 확인되지 않았다. 별도 9개 합성 한국어 사례는 이전 결과를 재사용했다. 20개 ID 기반 공급원 쌍 연결 및 연도 충돌 분리도 20/20이었다.
- **실제 LilacAnime 검색·공급원·재생 — PARTIAL:** 공식 v0.5.67 테스트 복사본에 01+02 r18을 공통 트랜잭션으로 적용하고 실제 Electron을 실행했다. 통합 모드의 `장송의 프리렌` 검색은 8개 관련 결과를 반환했고 RE:Anime, Miruro, Animenosub(부분 응답), 애니24에서 후보가 왔다. 5개 후보 그룹은 동일 제목 근거로 묶였으며 Linkani는 실패했다. 작품 상세와 28화 목록, 4/5 공급원 연결, RE:Anime→Miruro 전환 및 양쪽에서 실제 video 재생 시간 진행을 확인했다. 단일 RE:Anime 모드에서 처음 본 광역 결과는 통합 검색 결과로 계산하지 않았다. 공급원 변경 후 같은 작품과 1화는 유지됐지만 이어보기 시간이 초기화되어 재생 위치 보존은 미확인/부분이다. 증거: `validation-evidence/v0.2.4-lilac-v067-isolated-20261220/actual-integrated-search-results.json`, `integrated-frieren-source-picker.json`, `actual-provider-switch-result.json`, `actual-frieren-episode1-playback.json`, `actual-miruro-switch-playback.json` 및 해당 폴더의 PNG 캡처.
- **Patch 02 분류 — PARTIAL:** AniList 기반 오프라인 corpus에서 명시적 Hentai 50건과 일반 작품 50건을 확인해 오탐 0, 누락 0이었다. 이는 실제 앱에서의 자동 분류 성공을 증명하지 않는다. 실제 Frieren 상세 패널에서 `확인 필요`와 수동 분류 컨트롤이 보였으나, 양성 작품을 라이브러리에 넣어 자동 분류가 화면에 반영되는 경로는 실행하지 않았다. 분류용 라이브러리 항목이 없는 격리 프로필이고, 실제 앱 자동 분류 UI 결과는 NOT_TESTED다. 데이터는 `validation-evidence/v0.2.4-quality-corpus-20261220/quality-corpus-results.json`에 있다.
- **관리자 GUI — PARTIAL:** 최신 개발 Release 관리자를 임시 격리 프로필과 테스트 앱 경로로 실제 실행했다. 화면에 관리자 v0.2.4, LilacAnime v0.5.67, `호환 · 미적용`, Patch 01 적용 가능 및 Patch 03 보류가 표시됐고 정상 종료했다. 업데이트 영역의 오류는 프로필의 `target/release/.dino-manager-install.json` SHA와 현재 개발 EXE가 불일치하여 자동 업데이트가 안전 차단된 상태였다. 그 기록을 수동 수정하거나 강제 적용하지 않았다. 화면은 실제 확인했지만 별도 이미지 파일로 저장하지 않았다.
- **Updater — COMPLETE (격리 개발 실행 파일, 정식/온라인 범위 제외):** 이미 설치된 GNU Rust 1.100.1 및 LLVM-MinGW로 현재 소스의 test-harness 빌드를 만들고 별도 OS TEMP 격리 프로필에서 실제 updater 자식 프로세스를 실행했다. 6/6 통과: identity 표식, 정상 sidecar 교체/커밋, 교체 후 실패 롤백, 중단 뒤 저널 복구, terminal 잔여물 및 미시작 자료 정리. 시험 바이너리는 `updater-test-harness` 훅을 가진 개발 산출물(SHA-256 `BF7A42E0DCE2FBDF52B8C99532810E54BE492E178643D6C0E8D972EA51FF210F`)이다. 실제 GitHub 다운로드, 공개 정식 Updater 교체, 온라인 업데이트는 NOT_TESTED/BLOCKED다. 결과: `validation-evidence/v0.2.4-updater-isolated-20261220/shipping-updater-self-test.json`. 기본 `stable` rustup 폴더 manifest 누락과 MSVC `link.exe` 환경 초기화 실패가 있었지만 설치를 추가하지 않고 기존 GNU 도구로 검사용 실행 파일만 빌드했다.
- **Patch 03 및 UI 성능 — REUSED / NOT_REMEASURED:** 운영 registry는 비어 `NOT_REQUIRED`, 신규 Flix 적용 차단 상태를 유지한다. 공통 Patch 03 엔진의 이전 코드·격리 합성 검증 결과를 재사용했으며 이번에 Patch 03이나 Patch 01·02 제품 UI 코드는 변경하지 않았다. 이번 턴의 Electron 성능 재측정은 하지 않았다. 이전 합성 측정은 실서비스 성능 개선의 근거로 확대하지 않는다.
- **복원 및 보호 — COMPLETE:** 실제 앱을 종료한 뒤 공통 restore를 실행했다. 테스트 ASAR SHA-256은 공식 원본 `5C48586F...A89786`과 일치하고 설치 상태는 `UNPATCHED`; 보존 백업도 같은 SHA다. 테스트 앱 프로세스 0개, 관리자 GUI 프로세스 종료를 확인했다. `D:\LilacAnime` 및 사용자 프로필은 접근·수정하지 않았다. 정식 `release/current`는 관리자 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, updater `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`, ZIP `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`로 기존 값과 일치한다.
- **최종 상태 — PARTIAL:** 실제 검색·상세·공급원 전환·영상 재생, 격리 후보 적용/전환/복원 및 격리 Updater 트랜잭션은 새 근거로 확인했다. 자동 분류 UI의 실제 양성·음성 반영, resume 위치 보존, 배포용 Updater 및 manager UI에서의 실제 적용 동작은 남아 있다. `git diff --check` 통과. 현재 `main` HEAD `1e0d13134a9852296f632efa3c037c31e1072da7` 유지. 제품 관련 변경 외 기존 미추적 자료를 보존했고, 이번 사용자 지시에 따라 커밋·푸시·태그·정식 패키징·공개 릴리스는 하지 않았다.
- **Rust 코드 검사:** 이번에 추가한 후보 등록 및 격리 트랜잭션 테스트 블록은 rustfmt 차이가 없도록 정리했다. 두 전체 파일의 rustfmt 검사는 다른 기존 섹션의 포맷 차이로 여전히 실패하므로 파일 전체 재포맷은 하지 않았다. `cargo +1.100.1-x86_64-pc-windows-gnu test --no-run --test selected_composition_matrix_e2e --features isolated-validation-candidates`는 통과했다. 사용하지 않는 기존 심볼과 변수 경고는 남아 있다.
- **자동 분류 화면 추가 시도 — NOT_TESTED:** 격리 복사본에 01+02 r18을 다시 적용한 뒤 실제 앱 창을 선택했지만 Computer Use 스크린샷이 LilacAnime가 아닌 다른 앱을 표시해 즉시 조작을 중단했다. 격리 앱은 정상 종료했고, 현재 `app.asar`와 보존된 공식 백업 모두 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`; 관리자는 `UNPATCHED`를 확인했고 `pending.json` 부재 및 테스트 앱 프로세스 0개를 확인했다. 실제 자동 분류 UI 반영은 여전히 미검증이다.
- **CDP 대체 경로 — BLOCKED:** 격리된 Electron 앱 시작 후 로컬 CDP로 분류 화면을 확인하려는 `Start-Process` 호출이 프로세스 생성 전 정책에 의해 `Rejected ... blocked by policy`로 차단됐다. 실행 수단 우회나 동일 시도 반복은 하지 않았다. 그 뒤 후보는 공통 관리자 `uninstall` 경로로 제거했고, 최종 ASAR·공식 백업 해시 일치, `UNPATCHED`, 대기 journal 없음과 앱 프로세스 0개를 확인했다. 실제 자동 분류의 양성·음성 화면 반영은 `NOT_TESTED`로 유지한다.

## v0.2.4 실제 공급원 전환 이어보기 수정 — 2026-12-20

- **Patch 01 공급원 간 이어보기 위치 — 코드 수정 및 자동 검사 COMPLETE, 실제 GUI NOT_TESTED:** 기존 `resumeEpisode()`는 재생 기록과 현재 공급원 항목의 공급자별 URL/ID가 같아야 기록을 재사용했다. 기존 실제 격리 증거 `validation-evidence/v0.2.4-lilac-v067-isolated-20261220/actual-provider-switch-result.json`에서 RE:Anime의 1화가 `1화 이어보기`·저장 위치 있음으로 보였지만 Miruro 선택 뒤에는 `1화 재생`·진행 정보 없음으로 바뀌어 결함을 재현했다.
- `src/app.js`에 교차 공급원 전용 이어보기 판정을 추가했다. AniList 또는 MAL의 신뢰 가능한 숫자 ID와 저장된 공급원 원본 ID가 함께 연결될 때만 허용하고, 동일한 양수 회차 번호·더빙 상태·시즌·형식·특별편 조건을 확인한다. 같은 공급원 기록은 기존 엄격 비교를 먼저 사용한다. 확인할 수 없는 작품/회차는 이어보기 기록을 적용하지 않는다.
- 새 공급원 메타데이터가 준비된 후에만 위치를 복원한다. 원본과 대상 영상 길이 차이가 5% 이하면 초 단위 위치를 유지하고, 5–12%이면 저장 진행률로 위치를 환산한다. 12% 초과, 길이 근거 불충분, 회차 끝 30초 이내 등은 거부하고 처음부터 재생한다. 새 공급원에서 복원이 성공하면 그 공급원에 새 위치와 지속시간을 저장한다. 원본 공급원 기록은 전환 시 덮어쓰지 않는다. 취소/후속 재생은 대기 중 위치를 폐기한다.
- `src/detail-playback-info.js`에 영상 길이 차이와 안전한 위치 환산을 분리했고, `tests/resume-choice.test.cjs` 및 `tests/detail-playback-info.test.cjs`에 식별, 동일 회차, 동시 선택, 취소, 비호환 길이, 메타데이터 대기 및 재시작을 위한 저장 지속시간 검사를 추가했다.
- **검증 — COMPLETE (자동):** 변경 관련 6개 Node 테스트 파일에서 총 98개, 통과 97개, 실패 0개, 기존 생성 프리뷰 ASAR 의존 검사 1개 skip. JS 구문 검사 통과, `git diff --check` 통과(테스트 파일의 LF→CRLF 변환 경고는 남음). 신규 격리 ASAR/Release 빌드는 하지 않았다.
- **실제 공급원 상태 — PARTIAL:** 기존 실제 통합 검색 증거는 8개 결과 및 4/5 공급원 응답을 기록한다. Animenosub은 부분 실패, Linkani는 실패로 표시됐고 Linkani 기록에는 6개 검색·0 후보가 있다. 자료에는 HTTP 상태, timeout 단계, 파싱 오류 등 원인 정보가 없어 외부 장애와 DinoPatch 결함을 확정 구분할 수 없다. 응답한 다른 공급원의 결과는 화면에 남아 있었다. 외부 요청을 다시 보내지 않았다.
- **실제 기능 및 나머지 영역 — NOT_TESTED/REUSED:** 이번 코드 변경 뒤 RE:Anime↔Miruro GUI에서 위치 복원을 재실행하지 않았다. 실제 AniList 자동 분류의 라이브러리 반영, Patch 02 UI, 배포용 Updater 교체/실패 복구도 이번에 실행하지 않았다. 기존 Patch 03 기반·격리 검증 결과와 운영 registry `NOT_REQUIRED`, Flix 신규 적용 차단은 변경하지 않았다.
- **Git 읽기 전용 확인:** 현재 브랜치는 `main`; 로컬 HEAD, 로컬 `origin/main`, 원격 `refs/heads/main`은 모두 `1e0d13134a9852296f632efa3c037c31e1072da7`. 해당 커밋 부모는 `eb597951123ae5fa41288826d64428fa2170997d`, 메시지는 `feat: improve patch search and integration previews`, author/committer는 `dinosaur0805`, 기록 시각은 `2026-12-20T02:00:43+09:00`. 이전 상태 기록의 HEAD가 오래된 것으로 보이지만 이 메타데이터만으로 실제 생성/푸시 주체나 더 구체적인 원인은 확인할 수 없다. 기존 Rust 변경 및 미추적 자료는 그대로 보존했다.
- 이번 작업에서 실제 변경한 코드/검사는 `src/app.js`, `src/detail-playback-info.js`, `tests/resume-choice.test.cjs`, `tests/detail-playback-info.test.cjs`다. 사용자 지침에 따라 실제 `D:\LilacAnime`, 사용자 프로필, 정식 v0.2.3 산출물을 건드리지 않았고, 패키징·커밋·태그·푸시·공개 배포도 하지 않았다.

## v0.2.4 격리 후보 쓰기 경계 및 게시 전 회귀 확인 — 2026-12-20

- 격리 후보 지문을 포함한 개발 빌드가 저장소 밖의 실제 설치 경로까지 쓸 수 있던 경로를 추가 확인했다. `transaction.rs`의 공통 적용, 해제, 복구 경로에 후보 feature 전용 canonical path 경계를 추가해 저장소 `validation-evidence` 하위의 독립 설치본만 쓰도록 제한한다. 기본/정식 빌드에는 이 후보 경로가 포함되지 않는다. 경로 구성요소 비교와 실제 candidate E2E 컴파일을 확인했고, 관련 feature 단위 검사는 통과했다.
- 게시 전 검사: 공급원 이어보기 관련 Node 테스트 98개 중 97 통과, 실패 0, 기존 preview ASAR 조건 skip 1. JS syntax 검사와 `git diff --check` 통과. `cargo +1.100.1-x86_64-pc-windows-gnu test --bin dino-native-manager --features isolated-validation-candidates isolated_candidate_write_roots_must_be_strict_children_of_evidence` 1/1 통과. `cargo +1.100.1-x86_64-pc-windows-gnu test --no-run --test selected_composition_matrix_e2e --features isolated-validation-candidates` 컴파일 통과; 이 no-run 결과는 새 guard를 포함한 실제 적용 E2E 재실행을 의미하지 않는다.
- GitHub workflow 상태를 확인했다. 자동 CI/build 및 격리 검사 workflow는 원격에서 `disabled_manually`; 기존 `release-dinopatch.yml`만 active이며 이번 커밋 범위에서 workflow 파일을 제외하므로 일반 소스 push가 해당 배포 workflow를 트리거하지 않는다.
- 커밋 후보는 공급원 이어보기 코드/Node 테스트, 후보 적용 경계/등록/E2E 테스트, 이 상태 문서로 한정한다. `.recovery`, 검증 이미지와 ASAR, `node_modules-beta8-preserved`, `target`, `release`, `test-artifacts`, 기존 test-copy 스크립트 및 무관한 workflow/companion 자료는 보존하고 커밋 대상에서 제외한다.

## v0.2.4 최신 격리 후보 생성·공통 트랜잭션 및 복원 검증 — 2026-12-20

- **개발 Release 빌드 — COMPLETE:** 기존 설치된 GNU x64 Rust toolchain으로 Windows x64 GUI 후보 관리자를 Cargo 기본 `target/release`에 빌드했다(격리 후보 기능 포함, GUI subsystem). 7,476,736 bytes, SHA-256 `427E649244A5E6FFFB845A486C1ED1D9E08A92FCAA43DA5FE9738CB12CA0F7F8`. 진단 가능한 CLI 후보도 같은 소스·기능으로 빌드했다: 1,689,600 bytes, SHA-256 `88098C349407F82EB47212F62FFEF496EB319B89259153B5FA4A6EFF19391932`. MSVC target 빌드로 표시하지 않는다. 두 파일은 개발용 `target`에만 두었고 정식 `release/current` 및 v0.2.3 산출물은 건드리지 않았다. CLI `info`는 버전 0.2.4, 구조 기반 호환성, 미등록 전체 ASAR가 신규 적용을 제한하지 않는다는 상태와 Patch 03 `NOT_REQUIRED`/신규 적용 중단을 반환했다.
- **v0.5.67 후보 프리뷰 — COMPLETE (격리 생성):** 공식 원본 `validation-evidence/lilacanime-v0.5.67-official-source/app.asar`의 크기는 118,499,640 bytes이고 SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`로 고정 원본과 일치했다. 새 선택 프리뷰는 `validation-evidence/v0.2.4-provider-resume-candidate-20261220-ae06db07/`에 생성했다. 01 r11 `D1E94750228C014B952627407F19C97442F9AD8B523268CEB815364EE5935747`, 02 r9 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`, 01+02 r18 `9972701BB3CA576CA7A1175DBB4CA9EEEE2454411C84F5829AC8CF76DDC58A99`. 각 영수증의 원본/결과 지문이 일치했고 등록 후보로 식별됐다. 내보낸 영수증은 설계대로 모두 `installable=false`; 이는 정식 일반 후보를 강제로 활성화한 것이 아니다.
- **최신 후보 적용·전환·복원 — COMPLETE (격리 공통 트랜잭션):** `official_v067_isolated_candidates_apply_transition_and_restore_through_common_transaction`를 MSVC가 아닌 기존 GNU Rust 1.100.1 도구체인으로 새 실행했다. 결과 1 passed, 0 failed, 786.67초. 정식 원본 기준 `NONE→01→01+02→02` 전환과 각 조합의 재적용(`ALREADY_APPLIED`)을 검사했고, 02 단독 적용도 확인했다. 최종 전체 해제와 단독 02 해제 모두 `UNPATCHED`이며 복원 ASAR 및 보존 백업 SHA가 원본 `5C48586F...A89786`과 일치했다. 프로필 sentinel `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`도 유지됐다. 실행 결과는 `validation-evidence/v0.2.4-provider-resume-candidate-e2e-20261220-ae06db07/candidate-install-results.json`에 있다. 이 E2E는 ASAR 트랜잭션/기록 및 복구 검증이며 LilacAnime GUI를 실행하지 않았다.
- **실제 앱 공급원 전환 재검증 — BLOCKED:** 동일한 v0.5.67 테스트 앱 복사본은 적용 전 `UNPATCHED`/원본 SHA 상태였고 앱 프로세스도 없었다. 개발 CLI로 해당 격리 복사본에 01+02 r18을 적용해 결과 SHA `9972701B...C58A99`와 `APPLIED`를 확인했다. 이후 `Start-Process -FilePath <test-copy>\\LilacAnime.exe -ArgumentList '--user-data-dir=<isolated-profile>', '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=19387', '--no-first-run', '--no-default-browser-check' -WorkingDirectory <test-copy>\\app -PassThru`가 프로세스 생성 전 도구 정책에서 `Rejected ... blocked by policy`로 거부됐다. 다른 런타임으로 실행하지 않았다. 공통 CLI uninstall으로 테스트 복사본을 원상 복원했고 최종 `UNPATCHED`, 앱 ASAR SHA 및 남은 백업 SHA 모두 공식 원본과 일치함을 확인했다. 따라서 공급원 전환 후 이어보기 위치 보존의 실제 renderer 동작은 이번 검증에서 확인하지 않았다. 이전 실제 RE:Anime↔Miruro 증거는 수정 전 실패 사례이며, 최신 코드의 성공 근거로 재사용하지 않는다.
- **기타 실제 기능 — NOT_TESTED / REUSED:** 이번에는 AniList 실제 자동 분류와 라이브러리 반영, 실시간 공급원·재생, 관리자 GUI의 적용 버튼, 배포용 Updater 교체/실패 복구를 실행하지 않았다. 앱 실행 도구 차단으로 GUI 검증은 멈췄다. Patch 02 ID 충돌 및 429 처리, Patch 03 격리 엔진과 운영 registry `NOT_REQUIRED`는 새 제품 코드 변경 없이 앞선 결과를 유지한다. 실제 provider failure의 원인은 기존 자료에 HTTP/timeout/parse 단계가 없어 외부 장애와 제품 결함을 새로 판정할 수 없다.
- **검증 산출물 및 보호:** 새 선택 프리뷰 디렉터리는 9개 파일, 711,736,336 bytes이며 공통 트랜잭션 E2E 디렉터리는 12개 파일, 474,013,088 bytes다. 합계 1,185,749,424 bytes의 검증 근거를 새로 보존했다. 빌드 캐시는 Cargo 기본 `target`에 있고 release/current는 그대로다. 실제 `D:\LilacAnime`와 실제 사용자 프로필은 대상으로 지정하지 않았다. 기존 미분류 파일, 관련 없는 workflow/문서, `.recovery`, 이전 테스트 및 증거 자료는 계속 보존한다.
- **Git 상태:** 앞서 제품 코드·테스트 및 후보 안전 경계는 커밋 `0fb3d5d1091f774723f815e048512ced3450aa25`로 `origin/main`에 게시됐다. 이번 섹션은 이후의 프리뷰/E2E 결과와 실행 정책 차단을 추가한 상태 기록이다. 새 후보 ASAR, 개발 바이너리 및 테스트 증거는 커밋하지 않는다.

## v0.2.4 빠른 공급원 연속 전환 수정 및 최신 격리 검증

- **Patch 01 — 제품 결함 수정:** 공급원 A→B 전환 직후 B의 영상이 로드되기 전에 C로 다시 바꾸면, B의 `currentTime=0`/미확정 길이로 새 transfer를 계산하면서 A에서 저장한 위치가 사라질 수 있었다. `src/detail-playback-info.js`에 최소 작품·회차 식별 스냅샷을 가진 pending transfer와 `retargetProviderResumeTransfer()`를 추가했다. 연속 전환은 이전 target과 현재 선택이 같은 작품·회차이고 새 target도 원래 source와 같은 외부 식별 작품·회차일 때만 원래 시간/진행률을 전달한다. 시즌·회차 불일치 또는 stale chain은 거부한다. 생성되는 `play()` 브리지도 pending transfer를 먼저 재지정하고, 불가능하면 기존 안전 검증을 통해 현재 재생 위치로 새 transfer를 계산한다.
- 회귀 검사 `tests/detail-playback-info.test.cjs`: 기존 안전/ID/회차 검사를 유지하면서 A→B→C 빠른 재선택 보존과 다른 시즌·회차 차단을 추가했다. Node 결과 9/9 통과.
- **격리 후보 개정:** 격리 후보 feature에서만 v0.5.67 공식 원본에 대해 01 r13 (`0BE504C6921C4AE4EB64A3DBE729BFFF860F9DB23EE7C1354037EC287361B785`) 및 01+02 r20 (`ED30924DA1E4091B60C9CF94F908348E1F9238B0706F9B2253577E210D7ED8C6`) 결과 지문을 등록했다. 02 r9 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`는 유지했다. 일반 프리뷰 영수증은 모두 `installable=false`; 격리 후보 쓰기 경계는 `validation-evidence` 하위 경로로 제한되며 release/current는 바꾸지 않았다.
- **실제 ASAR 공통 트랜잭션 — COMPLETE (격리):** v0.5.67 공식 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 01→01+02→02 전환과 재적용 idempotence, 공식 원본 기준 02 단독 적용 및 각 복원을 새로 실행했다. 01 r13과 01+02 r20의 실제 설치 ASAR 지문이 등록 지문과 일치했고, 전체 및 단독 02 복원 결과/보존 백업이 원본 SHA로 돌아왔다. 격리 APPDATA sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`를 보존했다. 결과는 `validation-evidence/v0.2.4-provider-resume-e2e-20261222-07/candidate-install-results.json`에 있다. 실제 LilacAnime 실행은 하지 않았다.
- 기본 실행 권한에서 첫 E2E는 백업 확정의 `fs::hard_link` 단계에서 Windows `AccessDenied (OS error 5)`로 막혔다. 무결성/원자성 검사를 완화하지 않고, 사용자 승인 범위의 정상 권한 승인 경로에서 같은 격리 검사 한 번을 실행해 통과했다(1 passed, 827.55초). `transaction.rs`의 임시 상태, 검증된 백업, 임시 ASAR 및 교체 오류에는 작업 단계 설명을 추가했다. 안전 동작은 변경하지 않았다.
- 추가 최종 검사: `cargo +1.100.1-x86_64-pc-windows-gnu test --quiet --bin dino-native-manager --features isolated-validation-candidates bundle_preview::tests:: -- --nocapture` 17/17 통과, 관련 Node 9/9 통과, `git diff --check` 통과. `rustfmt --check`를 네 Rust 파일 전체에 실행했을 때 기존 광범위한 형식 차이로 실패했다. 이번 변경에 무관한 파일 전체 재포맷은 하지 않았다.
- **개발용 Release 관리자 — COMPLETE:** 기존 GNU x64 toolchain으로 `cargo +1.100.1-x86_64-pc-windows-gnu build --release --features isolated-validation-candidates --bin dino-native-manager` 성공. `target/release/dino-native-manager.exe`, 1,716,224 bytes, SHA-256 `86081C93E2442BEBD0BC26E3943E401E211EEB182F1FD590662F61ADDA1AB85E`. 이는 격리 후보 개발 빌드이며 실제 GUI 실행/화면 검증은 하지 않았다. `release/current`는 변경하지 않았다.
- **실제 renderer/공급원·분류·Updater — NOT_TESTED:** 최신 수정 후 Computer Use 실제 앱 재생 위치 복원, 실시간 공급원 응답, AniList 실제 분류 화면 반영, 배포용 Updater 교체/롤백은 검증하지 않았다. 이전 실행 도구의 정책 차단 결과를 성공으로 승격하지 않는다.
- 실제 `D:\LilacAnime`, 사용자 프로필 및 정식 `release/current`는 변경하지 않았다. preview ASAR/개발 산출물 및 실패·성공 검증 폴더는 보존했다. 코드·검사 기록은 커밋 `d932b087bbe28d52faf29147c6edaaa5077377fb`에 포함됐다.

## v0.2.4 최신 v0.5.67 격리 흐름 및 공급원 오류 진단 — 2026-12-22

- **최신 테스트 환경 — COMPLETE (사전 점검):** 기존 `run-test-copy.ps1`의 과거 RC2 관리자·고정 지문 의존성을 실제 v0.5.67 복사본에서는 사용할 수 없음을 확인했다. task-scoped `tools/dino-patch-manager/run-isolated-test.ps1`는 현재 개발 관리자와 격리 후보 registry를 사용하고, 실행 파일/ASAR 버전 및 지문, 테스트 경로, reparse point, 별도 APPDATA·LOCALAPPDATA·USERPROFILE·TEMP·TMP 및 Electron userData를 확인한다. 실제 `D:\LilacAnime` 경로는 거부하며 Preflight는 앱을 시작하지 않는다. ApplySelection은 `APPLIED`와 동일 조합의 `ALREADY_APPLIED`를 구별해 검증한다. GUI 실행 시에는 PID·EXE SHA·격리 userData·시작 시각 영수증을 남기고 Stop은 일치한 주 프로세스에 정상 종료 요청만 보낸다. CIM 조회가 차단됐을 때 종료를 중단했고, 영수증 방식으로 바꾼 뒤 영수증 없는 상태에서 아무 프로세스도 건드리지 않는 동작을 확인했다.
- **공식 원본 및 실행 파일:** 보존된 `SOURCE_PROVENANCE.txt`는 공식 v0.5.67 Setup SHA `F75628E52AA87E4E77EDD95071244E5E999D7A8550FE5A472AA2E47503D97A56`와 추출 원본 ASAR SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`를 기록한다. 격리 앱 실행 파일은 ProductVersion `0.5.67.0`, SHA `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`였고, ASAR 출처 기록 및 설치 복사본 버전이 맞았다. EXE Authenticode 상태는 NotSigned라 별도 서명 검증 근거는 없다.
- **격리 전용 최신 후보:** 최신 개발 관리자 Release 빌드(`isolated-validation-candidates` feature)는 `target/release/dino-native-manager.exe`, 7,506,432 bytes, SHA-256 `90F75EF1364649B0346AA7B017FCBA70FEFD4E5F67E1B935168E144AF80F0D2D`다. 후보 registry에 v0.5.65 01 r11 / 01+02 r18 및 v0.5.67 01 r14 (`BBF6BDA495E6F45FACAA735C397DEF0217C32A41EFEFCCA84E46482AC2D51699`) / 02 r9 (`E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`) / 01+02 r21 (`75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8`)를 추가했다. 제품 manifest의 수정된 runtime 파일 SHA도 갱신했다. 이 등록은 격리 후보 feature 전용이며 일반 프리뷰의 `installable=false`, Patch 03 신규 적용 보류 및 빈 운영 registry `NOT_REQUIRED`는 유지한다.
- **공통 적용·전환·복원 — COMPLETE (격리):** 새로운 `profile-v067-current-core-flow`에서 `01 → 01+02 → 02 → 02 재적용`을 공통 CLI 트랜잭션으로 완료했다. 마지막 02 결과는 `APPLIED`/ASAR `E756E976…D561A6E`, 재적용은 `ALREADY_APPLIED`/동일 지문이었다. 일반 uninstall 복원 후 상태는 `UNPATCHED`, `app.asar` SHA는 공식 원본 `5C48586F…A89786`로 일치했다. 최신 Preflight도 같은 원본 SHA 및 상태를 확인했다. 이 테스트 프로필은 복원 후 `manualUninstall=true`로 남아 자동 재적용을 막는 상태이며 실제 사용자 프로필이 아니다. 실행 파일 전환 E2E이며 실제 LilacAnime renderer 검증은 아니다.
- **Patch 01 공급원 장애 진단 — 부분 구현:** `src/integrated-search.js`에서 공급원 요청의 `HTTP 4xx/5xx`, timeout, network, parse, cancellation, generic provider error를 제한된 enum형 `failureKinds`로 구분하고 병합 결과에서 보존한다. 원문 오류, URL, 자격 증명은 결과에 싣지 않는다. Patch 03 연결 UI bridge는 안전한 한국어 요약만 보여준다. 이에 따라 Animenosub 부분 응답/Linkani 실패를 앱에서 관찰할 진단 단위가 생겼지만 이번에는 실제 공급원 요청을 실행하지 않았으므로 해당 사례 원인은 미확정이다.
- **검사:** `node --test tests/integrated-search.test.cjs` 57개 중 56 통과, 실패 0, 생성 프리뷰 의존 기존 검사 1 skip. `cargo +1.100.1-x86_64-pc-windows-gnu test --quiet --bin dino-native-manager --features isolated-validation-candidates patch_set::tests:: -- --nocapture` 25/25 통과. 개발 Release 빌드는 성공했고, `git diff --check` 통과했다. 기존 전체 Rust `rustfmt --check`의 광범위한 선행 차이는 그대로 두었으며 이번 파일 전체를 재포맷하지 않았다.
- **실사용 및 미검증:** 이전 격리 LilacAnime 시도는 CDP 준비 전 exit `-2147483645 (0x80000003)`로 끝났고 같은 GUI 복구를 반복하지 않았다. 공급원 실제 검색·재생/이어보기 위치, 실제 AniList 자동 분류 및 화면 반영, 신규 실제 화면 캡처, 배포용 Updater의 바이너리 교체/롤백은 이번에는 `NOT_TESTED`다. 기존 Updater 개발 harness 6/6 결과는 harness 검증으로만 유지한다. 실제 사용자 설치본과 프로필, `release/current`는 변경하지 않았다.
- **Git/게시:** 시작 시 local `main`, `origin/main`, GitHub API remote `main`은 모두 `8f2a5e91ac7204f4ab98532ab36ba89a16aa9516`이었다. SIWC 및 Build workflow는 원격에서 `disabled_manually`; active release workflow는 이번 경로의 push를 trigger하지 않는다. 기본 권한의 `git ls-remote origin refs/heads/main`은 DNS 해석 오류를 반환했으나, 승인된 정상 권한 경로로 force 없는 `git push origin HEAD:refs/heads/main`은 성공했다. 코드 커밋 `989df304ef5ef5b57f3f1e135c3ecd6905c387c9`가 원격 `main`과 일치함을 GitHub API로 확인했다. 기존 미추적 복구·검증·빌드·자료 및 workflow 파일은 보존했고 게시하지 않았다.

## 공급원 이어보기 실제 GUI 재검증 가능성 확인

- Computer Use의 앱 목록에서 LilacAnime 창은 실행 중이지 않았다. 읽기 전용으로 확인한 기존 `D:\Codex-Coding-Folder\LilacAnime-Test`는 공식 v0.5.65 실행 파일 SHA `DFD58A6BB6F3A8895260E767596A4BE00BA3D88CF01BBD4BDC3E94811236FC53`와 원본 ASAR SHA `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12`가 일치한다. v0.5.67 실제 앱 복사본 경로 `D:\Codex-Coding-Folder\LilacAnime-R10R17-Test`는 없다.
- 기존 `run-test-copy.ps1`도 v0.5.65와 RC2 관리자 SHA 및 과거 r5/r11/r12 패치 지문에 고정돼 있어 이번 r13/r20 후보의 GUI 검증에 사용할 수 없다. 이 스크립트나 테스트 앱을 바꾸거나 실행하지 않았다. 따라서 최신 코드의 실제 LilacAnime GUI, RE:Anime↔Miruro 재생 위치 복원은 여전히 `NOT_TESTED`; 이를 위한 최소 조건은 공식 v0.5.67 실행 파일/ASAR가 일치하는 격리 앱 복사본과 분리된 프로필, 그리고 현재 후보를 처리할 승인된 런처 경로다.

## v0.2.4 격리 LilacAnime 시작 실패 추가 진단 — 2026-12-22

- **첫 시도 판정:** 첫 진단 명령은 PowerShell 자동 변수 `$PROFILE` 값을 테스트 루트 인자로 전달해 경로 guard에서 중단됐다. 이 시도에서는 LilacAnime 프로세스를 만들지 않았으며, 당시의 `0x80000003` 재현으로 세지 않는다. 이후 모든 실행은 격리 프로필 경로를 문자열로 명시했다.
- **대상 파일 무결성:** 공식 실행 파일은 ProductVersion `0.5.67.0`, SHA-256 `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`; 공식 원본 ASAR는 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`였다. 출처 기록의 payload `app-64.7z` SHA `7175DB17AF2E1C2B16A5A277D0F682315E82191CB8CF6924DF2D32DA69C8271C`와 실제 staging archive SHA가 일치했고, 7-Zip archive test 84/84가 통과했다. 격리 앱 트리에서도 archive의 파일 84개가 모두 있고 크기가 일치했다(파일 내용 전체의 해시 대조는 하지 않음). 후보 01+02 ASAR SHA `75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8`에서 진단을 수행했다.
- **재현 및 비교:** 올바른 격리 인자로 후보 01+02 실행 2회, 공식 ASAR 복원 후 CDP/verbose logging 인자 실행 1회, 공식 ASAR에서 `--user-data-dir`만 지정한 plain launch 2회를 시도했다. 다섯 실제 프로세스가 모두 `-2147483645` (`0x80000003`)로 끝났다. 따라서 Patch 01/02 ASAR만으로 설명되지 않고 CDP/verbose logging 인자만의 문제도 아니다. plain launch는 격리 `APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `HOME`, `HOMEDRIVE/HOMEPATH`, `TEMP`, `TMP`를 지정했다. 부모 환경에 `ELECTRON_*`, `NODE_OPTIONS`, `NODE_PATH`, `CHROME_*` 실행 제어 변수는 설정돼 있지 않았다.
- **남은 원인 — BLOCKED/미확정:** 시작 stdout/stderr는 비어 있었고 Electron 로그 및 격리 프로필 Crashpad/WER dump는 생성되지 않았다. 권한 거부 이후 정상 승인 경로에서 최근 45분의 Application Error/WER 이벤트 1000/1001만 조회했으나 이벤트가 없다는 응답을 받았다. 전체 로그 범위로 넓히지 않았다. 현재 근거만으로 Windows breakpoint의 호출 지점을 특정할 수 없으므로 OS, 런타임 또는 보안 정책 중 어느 하나로 단정하지 않는다. 실제 GUI, Patch 01 공급원 이어보기, Patch 02 라이브 AniList 자동 분류 및 라이브러리 반영은 `NOT_TESTED`로 유지한다.
- **런처 진단 개선:** `run-isolated-test.ps1`은 프로필 경로를 명시하지 않으면 격리 root guard를 유지하고, 테스트 환경에 `HOME` 및 일치하는 `HOMEDRIVE/HOMEPATH`를 설정한다. 진단 실행은 stdout/stderr를 격리 폴더에 보존하고 오류에 ASAR SHA와 인수를 포함한다. 공식 원본 plain launch 옵션은 관리자 `UNPATCHED` 상태와 출처 기록 원본 SHA가 모두 일치할 때만 허용하며, 일반 프리뷰의 installable 판정이나 설치 guard는 완화하지 않는다. PowerShell parser 및 최신 Preflight가 통과했고, 최종 상태는 `UNPATCHED`, ASAR SHA는 공식 원본 `5C48586F…A89786`이다. 복원 트랜잭션은 기본 권한에서 Windows `os error 5`로 차단된 뒤 정상 승인 경로에서 통과했다.
- **관리자/Updater — PARTIAL:** 격리 관리자 GUI 런처는 PID를 반환했으나 Computer Use의 앱·창 목록에 관리자 창이 나타나지 않았고, 이후 프로세스도 종료되어 실제 버튼을 조작하지 않았다. 테스트 프로필 로그는 설치 표식과 개발 EXE가 불일치해 Updater 사용을 거부했고 원본 재확인 요청만 기록했다. 설치 표식이나 안전 검사는 변경하지 않았다. 기존 updater harness 6/6 결과만 재사용하며 배포용 바이너리 교체·롤백은 `NOT_TESTED`다.
- **Patch 01/02/이어보기 자동 검사:** `node --test tests\adult-catalog-metadata.test.cjs tests\detail-playback-info.test.cjs tests\integrated-search.test.cjs` 82개 중 80 통과, 실패 0, 기존 skip 2. ID 충돌, 429/대기열, 분류 증거, 공급원·회차 식별 및 빠른 전환 위치 계산을 포함한다. 이는 코드/합성 입력 검사이며 실제 AniList, 공급원 영상 또는 앱 UI 경로 검증은 아니다.
- **보호/범위:** 실제 `D:\LilacAnime`, 실제 사용자 프로필, 정식 `release/current`, Patch 03 registry는 변경하지 않았다. 앱은 실행 중이지 않으며 테스트 복사본은 공식 원본 상태다. 이번 작업에는 제품 기능 수정이 없고, 기존 Patch 02 오프라인 corpus 및 updater harness 수치를 실제 앱 검증으로 승격하지 않았다.

## v0.2.4 기존 Patch 02 ASAR 기반 런타임 회귀 확인 — 2026-12-22

- **Patch 02 ASAR 검사 — COMPLETE (생성 패키지 코드):** 기존 `validation-evidence/v0.2.4-provider-resume-candidates-20261222/02/combined.asar`를 SHA-256으로 확인했다. 결과 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`는 현재 격리 등록 Patch 02 r9 지문과 일치했다. `PATCH02_SOURCE_ASAR`를 이 파일에만 지정하고 `node --test tests/adult-catalog-metadata.test.cjs`를 실행해 16/16 통과, 실패 0, skip 0을 확인했다. 여기에는 이전에 생성 ASAR 미지정으로 skip되던 패키지 `electron/anilist-client.cjs`의 429 cooldown/재요청 제한 검사가 포함된다. 테스트 후 환경변수를 원래 값으로 복구했다.
- **최신 Patch 01/조합 프리뷰 — 이번에 실행하지 않음:** 같은 폴더의 01 결과 SHA는 `F1681B0F42448EE8D223F8D689E9BDC12B3ACC4A91355E20CC91352220B56046`, 01+02는 `320301F28A3C795D028B2A9FEDF47B7CD370A00C7D1D652030A2EA9657D47F2E`다. 현재 등록된 01 r14 `BBF6BDA495E6F45FACAA735C397DEF0217C32A41EFEFCCA84E46482AC2D51699` 및 01+02 r21 `75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8`와 일치하지 않아 최신 패키지 검사로 취급하지 않았다. `validation-evidence`와 Cargo `target` 안의 기존 `combined.asar` 파일만 추가 해시 대조했으며, 이 두 등록 지문과 일치하는 파일은 찾지 못했다. 새 ASAR는 만들지 않았다.
- **실제 통합 상태 — 변동 없음:** v0.5.67 앱은 공식 원본 ASAR로 복원된 상태다. 이번 테스트는 앱 실행이나 실제 AniList/공급원 요청을 하지 않았다. 이전에 기록된 다섯 차례 `0x80000003` 종료 원인은 여전히 미확정이고, 실제 GUI, Patch 01 이어보기, 라이브 자동 분류 및 관리자/Updater 실제 교체 검증은 `NOT_TESTED`다. 원인 확인을 위한 GUI 재실행이나 로그 범위 확대는 하지 않았다.
- **Git 범위:** 이 항목은 검증 기록만 추가한다. 제품 코드, 테스트 fixture, 격리 후보 등록, 정식 산출물 및 사용자 데이터는 변경하지 않았다.

## v0.2.4 최신 r14/r9/r21 프리뷰 및 트랜잭션 E2E — 2026-12-22

- **개발 관리자 빌드 — COMPLETE:** 현재 소스에서 `cargo +1.100.1-x86_64-pc-windows-gnu build --offline --release --bin dino-native-manager --features isolated-validation-candidates`를 실행해 성공했다. 개발 관리자 `target/release/dino-native-manager.exe`는 1,719,296 bytes, SHA-256 `5C12BB1F8BF07DCDC8CEE37E232741FFE136967D443C1AA6F779A0A7EE22B8E8`다. 이 후보는 격리 검증 전용이며 `release/current`에 복사하지 않았다. 빌드에서 dead-code 경고 220개가 보고됐으며 이번에는 경고 정리 변경을 하지 않았다.
- **최신 프리뷰 생성 및 지문 — COMPLETE:** 공식 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 개발 CLI의 `export-selection-preview`로 생성했다. 01 r14는 `BBF6BDA495E6F45FACAA735C397DEF0217C32A41EFEFCCA84E46482AC2D51699`, 02 r9는 `E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E`, 01+02 r21은 `75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8`로 각 등록 지문과 일치했다. 모두 `REGISTERED_VERIFIED`이며 receipt의 `installable=false`를 유지한다. 1회 실패는 출력 경로가 상대 경로/없는 상위 디렉터리여서 생긴 CLI 경로 오류였고, 파일 생성 전에 중단됐다. 이후 새 폴더에 성공적으로 생성했다.
- **패키지 코드 회귀 — COMPLETE:** 최신 01+02 r21 ASAR를 `DINO_COMBINED_PREVIEW_ASAR` 및 `PATCH02_SOURCE_ASAR`에 지정한 Node 검사 82/82 통과, 0 실패, 0 skip. 이 안에서 `tests/integrated-search.test.cjs`는 최신 01 단독 r14 ASAR로도 57/57 통과, 0 skip했다. 02 r9 ASAR 기반 `tests/adult-catalog-metadata.test.cjs`는 16/16 통과, 0 skip이며 패키지 AniList 클라이언트의 429 cooldown 검사도 실행됐다.
- **공통 트랜잭션 E2E — COMPLETE (격리):** 최신 receipt/ASAR를 사용한 `official_v067_isolated_candidates_apply_transition_and_restore_through_common_transaction`가 승인된 파일 쓰기 권한으로 1/1 통과(91.63초)했다. `NONE→01→01+02→02`, 세 조합 재적용의 `ALREADY_APPLIED`, 02 단독 적용과 제거, 각 원본 복원을 확인했다. 복원 ASAR와 보존 백업은 공식 원본 SHA `5C48586F…A89786`이며 프로필 sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`가 유지됐다. 첫 일반 권한 실행은 `fs::hard_link`의 `os error 5`로 백업 게시 중 중단되어 별도 부분 증거 폴더가 남았다. 승인 경로 실행은 새 격리 폴더에서 수행했다. 결과 JSON의 `actualLilacAnimeLaunched`는 `false`다.
- **GUI 시작 원인 — BLOCKED/미확정:** 기존의 다섯 프로세스 종료 기록을 재사용했고 같은 앱 실행을 반복하지 않았다. EXE는 ProductVersion `0.5.67.0`, SHA-256 `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`이며 공식 payload/설치 출처 기록과 일치한다. Authenticode는 `NotSigned`; 이는 원인으로 입증되지 않았다. 앱 폴더에 VC runtime DLL은 없지만 시스템 `System32`에는 있고, 기존 `llvm-readobj` PE import 검사에서 VCRuntime/MSVCP/UCRT DLL import는 확인되지 않았다. 앱별 WER LocalDumps 설정은 HKCU/HKLM 모두 없고 `cdb`, `windbg`, `procdump` 및 확인한 Windows SDK 경로에도 디버거가 없다. 이전 좁은 Application Error/WER 이벤트 조회 결과도 관련 1000/1001 이벤트 없음이었다. 덤프·스택 정보가 없어 `0x80000003` 발생 위치와 원인은 계속 미확정이다.
- **실제 기능 상태:** 테스트용 앱의 현재 `resources/app.asar`는 공식 원본 SHA `5C48586F…A89786`이며 LilacAnime 프로세스는 없다. 실제 `D:\LilacAnime`와 사용자 프로필은 건드리지 않았다. 실제 GUI, 공급원 재생 및 이어보기, 라이브 AniList 자동 분류와 라이브러리 반영, 관리자 창 조작, 배포용 Updater 교체/롤백은 `NOT_TESTED`다. 이번에 해당 결함이 확인되지 않아 Patch 01/02 제품 코드와 UI는 수정하지 않았다. Patch 03 운영 registry `NOT_REQUIRED`, Flix 신규 적용 차단 및 정식 `release/current`는 변경하지 않았다.
- **신규 검증 자료 용량:** 후보 프리뷰 폴더 9파일 711,773,678 bytes, E2E 성공 폴더 12파일 474,013,709 bytes, 권한 실패 증거 폴더 3파일 118,499,715 bytes. 총 신규 자료 1,304,287,102 bytes다. 검증 증거 보존을 위해 삭제하지 않았다.

## v0.2.4 GUI 진단 기존 증거 교차 확인

- **과거 GUI 시작 — 확인됨(이전 실행 증거):** `validation-evidence/v0.2.4-lilac-v067-isolated-20261220/actual-app-launch.json`에는 v0.5.67 테스트 실행 파일 경로, PID 9020, `Exited=false`, `CdpReady=true`, Chrome 140.0.7339.249가 기록돼 있다. 이어지는 renderer 조사와 화면 캡처도 존재한다. 이는 v0.5.67 테스트 앱이 과거에는 시작된 적이 있음을 보여 주므로 “이 앱은 항상 0x80000003으로 시작 불가”라는 설명은 부정확하다. 다만 이 JSON에는 당시 ASAR SHA나 전체 시작 인수가 없어 현재 등록 r14/r9/r21 조합으로 시작됐다고 입증하지 않는다.
- **기존 실제 공급원 화면 증거 — 제한 확인:** 같은 폴더의 03:16 공급원 전환 기록에서는 장송의 프리렌 상세에서 RE:Anime 측 `1화 이어보기` 및 `13% 시청` 표식을 확인한 뒤 Miruro를 선택했다. 전환 후 버튼은 `1화 재생`으로 바뀌고 Miruro 회차에는 13% 표식이 없었다. 03:18 영상 관찰에서 Miruro 1화는 `playing`, `readyState=4`, 최종 `currentTime≈7.90초`, 길이 `≈1559.92초`로 재생됐다. 이는 수정 전 공급원 변경 후 이어보기 표식 소실과 Miruro 재생을 보이는 실제 UI 자료다. 전환 전의 초 단위 저장 위치와 전환 후 복원 위치는 기록되지 않았다.
- **수정 이력과 현재 검증 범위:** 이 UI 증거는 2026-12-20 16:54 KST의 `ae06db07a1c7c34b99053950733b5b938c5d0c59` (`fix: preserve playback position across providers`) 이전 오전 기록이다. 해당 커밋에서 `src/app.js`, `src/detail-playback-info.js`와 관련 검사에 공급원 간 신뢰된 작품·회차 매칭 및 재생 위치 전달 처리가 추가됐다. 현재 소스의 회귀 검사는 그 전달 옵션을 단위 수준에서 확인하지만, 이 turn에서 최신 코드의 실제 GUI 재생 위치 복원을 확인하지 않았다. 이후의 v0.5.67 시작 실패와 기존 GUI 증거를 같은 테스트로 취급하지 않는다.
- **실패 실행과 성공 실행의 차이 — 원인 미확정:** 실패한 core-flow 시도들은 `profile-v067-current-core-flow/ElectronUserData`를 사용했고, 과거 성공 기록은 별도 `profile/ElectronUserData`를 사용했다. 성공 기록에 전체 실행 인수와 당시 ASAR SHA가 없으므로 프로필 차이가 원인인지, 패치 조합·런타임·다른 실행 조건이 원인인지는 알 수 없다. core-flow에 남은 네 stdout/stderr 쌍은 각각 2 bytes(개행뿐)이며 덤프나 호출 스택은 없다. 원본과 패치본에서 모두 종료됐으므로 패치 단독 원인도 입증되지 않는다. 같은 조건의 실행은 추가로 반복하지 않았다.
- **현재 격리 대상 — 확인됨:** 테스트 EXE는 ProductVersion `0.5.67.0`, SHA-256 `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`; `resources/app.asar`는 공식 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`이다. 확인 시 LilacAnime 프로세스는 0개였다. 실제 `D:\LilacAnime`, 사용자 프로필, 설치 기록 또는 이 ASAR는 변경하지 않았다.
- **판정:** GUI 시작 장애 원인은 계속 `미확정`이다. 과거 GUI 시작·검색·Miruro 재생은 실제 증거가 있으나 최신 코드의 실제 GUI 검증, 수정 후 RE:Anime↔Miruro 이어보기 위치 복원, 최신 Patch 02의 라이브 AniList 자동 분류 및 라이브러리 반영은 `NOT_TESTED`다. 이번 교차 확인으로 제품 코드를 변경하거나 기존 패키지·ASAR·검사를 다시 생성하지 않았다.

## v0.2.4 격리 GUI 진단 및 패키지 이어보기 검사 — 2026-12-22

- **GUI 프로필 비교 — 조사 완료, 원인 미확정:** 과거 성공 기록의 `profile\ElectronUserData`와 실패한 `profile-v067-current-core-flow\ElectronUserData`를 파일 내용은 열지 않고 구조·크기·권한 메타데이터로 비교했다. 성공 프로필에는 Chromium Local Storage, IndexedDB, Cache/GPUCache 등 약 6,874개 user-data 파일이 있었고, 실패 프로필의 ElectronUserData에는 8개 로그만 있고 Chromium 하위 저장소가 생성되지 않았다. 두 프로필 모두 격리 APPDATA/LOCALAPPDATA 위치를 갖고, 명시적 deny ACL이나 상속 비활성은 발견되지 않았다. 실패 프로필이 첫 Chromium 초기화 전에 끝난 결과일 수 있으나 원인이라고 단정할 수 없다. 성공 기록에는 당시 전체 인수와 ASAR 지문이 없어 실행 조건 차이도 확정되지 않는다.
- **추가 GUI 대조 실행 — BLOCKED:** 시스템에 있는 Electron 38.8.6으로 합성 Electron 검사를 한 번 시도했으나 프로세스가 `0x80000003`으로 종료했고 로그 파일도 생성되지 않았다. 이는 LilacAnime 전용 원인이나 Windows 전체 원인을 확정하지 않으며, 덤프·스택 증거는 추가되지 않았다. 기존 다섯 LilacAnime 실행 기록 이후 공식 앱을 다시 실행하지 않았다. 충돌 덤프나 디버거 도구를 설치하거나 시스템 설정을 바꾸지 않았다.
- **과거 GUI 근거와 현재 한계:** 기존 v0.5.67 실제 창 시작 및 Miruro 재생 기록은 수정 전 증거로 유지한다. 당시 RE:Anime의 `13% 시청` 표식이 Miruro 전환 뒤 사라졌으나, 현재 수정 후 GUI에서 전환 전후 초 단위 위치를 확인하지 않았다. 최신 실제 GUI, Patch 02 라이브 AniList, 관리자 GUI 클릭 동작 및 배포용 Updater 교체/복구는 계속 `NOT_TESTED`다.
- **Patch 01 테스트 보강:** `tests/resume-choice.test.cjs`의 세 교차 공급원 단위 사례는 현재 작업 트리의 `src/app.js`를 계속 검사하도록 두고, 선택적으로 `DINO_COMBINED_PREVIEW_ASAR`가 지정된 경우 생성 ASAR의 실제 `play()` bridge, 빠른 전환 재지정 연결, target duration 기반 위치 계산 및 helper script 순서를 별도 통합 검사한다. 이전 초안에서 앱 helper 일부를 ASAR에서 직접 평가하려던 검사 실패는 제품 결함이 아니라 ASAR가 공식 host 앱에 helper 일부를 삽입하는 구조와 단위 테스트 범위를 혼합한 harness 문제였다. 이를 분리한 뒤 v0.5.67 01+02 r21 ASAR SHA `75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8`를 지정해 전체 21/21 검사 통과했다. 해당 receipt는 등록 검증 후보지만 `installable=false`이며 실제 적용하지 않았다.
- **Patch 02 합성 ASAR 통합 — COMPLETE:** r21 ASAR에서 메타데이터 완료 묶음→분류 결과→renderer 카드 반영 경로는 앞선 검사 1/1, 이번 중간 HTTP 429 회귀는 1/1 통과했다. 요청 크기 `[40,40,40,36,36]`에서 두 번째 36개 재시도 묶음이 429를 반환하자 이후 48개(36+12)는 전송되지 않고, 실패한 36개를 포함한 84개가 재시도 대기열에 남았다. 앞서 검증된 분류와 수동 제외도 유지됐다. 이는 합성 응답/renderer 연결이며 라이브 AniList 요청이나 실제 앱 라이브러리 화면 확인은 아니다.
- **변경 범위 및 검사:** 제품 코드, UI, ASAR, 등록 지문 및 정식 `release/current`는 변경하지 않았다. 새 수정은 `tests/resume-choice.test.cjs`에 한정했다. `node --check tests/resume-choice.test.cjs`, `node --test tests/resume-choice.test.cjs`(r21 ASAR 통합 환경변수 지정, 21/21), `git diff --check`가 통과했다. 기존 LF→CRLF 변환 경고는 남아 있다.
- **보호 및 Git 상태:** 실제 `D:\LilacAnime`, 실제 사용자 프로필, v0.2.3 산출물은 변경하지 않았다. 기존 미추적 복구, 사용자 자료, 검증 ASAR 및 빌드 산출물은 그대로 보존했다. 이 기록과 테스트 변경만 이번 커밋 후보로 둔다.

## v0.2.4 Patch 02 라이브러리 원어·원제 검색 보완 — 2026-12-22

- **신규 제품 결함 — 수정:** Adult Catalog 목록 필터는 스냅샷에 저장된 `title_native`와 `title_original`을 검색 대상에 포함하지 않아, 표시 제목·영어/일본어 제목과 맞지 않는 원어 또는 원제로 항목을 찾을 수 없었다. 두 필드를 라이브러리 필터 후보에 추가했다. 새 회귀 사례는 수정 전 일본어 원어 검색에서 기대 항목 대신 빈 배열을 반환해 결함을 재현했고, 수정 후 원어 및 로마자 원제 검색이 각각 올바른 항목을 반환한다.
- **생성 ASAR 및 등록 — COMPLETE (격리 후보):** 공식 v0.5.67 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 02 r10 `385B428DA46E5CD9D4C6BD237B15B5C132BBA559A2F101D6BE05913EE04004E0`, 01+02 r22 `E9B06596686683CC40BFCEA1BC6F54881A11CF26F27670AC47BD2B94B00A10DE`를 생성했다. feature-gated `isolated-validation-candidates`에만 지문을 등록했고 이전 02 r9 및 01+02 r21 식별 기록을 보존했다. 두 receipt 모두 `REGISTERED_VERIFIED`; preview는 `installable=false`이고 실제 적용하지 않았다. `verify-combined-preview`는 두 결과 모두 `PREVIEW_HASHES_MATCH`를 반환했다.
- **검사 — COMPLETE (합성/패키지 코드):** 수정 전 회귀 사례는 실패했고 수정 후 소스 테스트는 2/2 통과했다. 02 r10 ASAR 및 01+02 r22 ASAR 각각에서 `tests/adult-catalog-metadata.test.cjs` 17/17 통과. 조합 r22의 `tests/dino-beta8-source-features.test.cjs`는 18 통과, 기존 Patch 03 HLS skip 1, 실패 0. feature-gated Rust 후보 등록 테스트 1/1 통과. MSVC x64 개발 Release manager(`gui,isolated-validation-candidates`) 빌드 통과; 기존 일반 Release 산출물 `release/current`는 변경하지 않았다.
- **Patch 01·화면·실서비스 — PARTIAL/NOT_TESTED:** 이번에 새로 확인된 결함은 Patch 02 목록 검색에 한정되어 Patch 01 코드는 수정하지 않았다. 검색 50건 품질 평가, 실제 화면 디자인 비교/클릭 수, 성능 수치는 새로 측정하지 않았다. 실제 LilacAnime GUI, 공급원 응답 및 AniList 실서비스 자동 분류는 미검증이다. GUI `0x80000003` 원인은 이전 진단과 같이 미확정이며 실행을 반복하지 않았다.
- **보호 및 남은 검증:** 실제 `D:\LilacAnime`, 실제 사용자 프로필, `release/current`는 건드리지 않았다. 기존 공통 트랜잭션 E2E 결과는 재사용했으며 이번 새 후보 r10/r22를 이용한 적용·전환·복원 E2E는 실행하지 않았다. 대상 트랜잭션 코드는 바뀌지 않았다. 검증·빌드 파일은 기존 `target` 아래에 두고 미추적 자료를 보존했다.

## v0.2.4 Patch 02 원제 데이터 보존·Adult Catalog UI 및 r10/r22 격리 E2E — 2026-12-22

- **r10/r22 공통 트랜잭션 — COMPLETE (격리 환경):** 공식 v0.5.67 ASAR `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 Patch 02 r10 `385B428DA46E5CD9D4C6BD237B15B5C132BBA559A2F101D6BE05913EE04004E0`, 01+02 r22 `E9B06596686683CC40BFCEA1BC6F54881A11CF26F27670AC47BD2B94B00A10DE`를 대상으로 기존 `selected_composition_matrix_e2e` 공통 경로를 실행했다. `NONE→01→01+02→02`, 각 조합 재적용(`ALREADY_APPLIED`), 별도 02 적용 및 해제에서 모두 `APPLIED`/`UNPATCHED`가 확인됐다. 최종 복원 및 보존 백업 SHA가 공식 원본과 일치했고 프로필 sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`가 보존됐다. 검사 1/1 통과, 619.60초. 상세 기록은 `validation-evidence/v0.2.4-r10-r22-common-e2e-20261222-approved/candidate-install-results.json`이다. 검증 영수증은 계속 `installable=false`; 실제 LilacAnime 프로세스 실행은 하지 않았다. 최초 격리 시도는 OS hard-link 권한 거부로 실패했고, 승인된 경로 재실행에서만 통과했다.
- **Patch 02 데이터 보존 — 신규 제품 수정:** 수동 `include` 설정의 `adultCatalogSnapshot()`이 동의어 배열을 저장하지 않아 재시작 후 별칭으로 검색할 수 없던 경계를 수정했다. 제목 필드를 제한된 개수·길이로 정리한 `synonyms`로 보존한다. 기존 원어/원제 필터와 HTTP 429 대기열의 데이터/수동 상태 로직은 바꾸지 않았다.
- **Adult Catalog UI — 신규 제품 수정:** 카드에서 기본 원제 한 줄만 보이던 표시를 한국어 주표시와 구분된 `원어`, `일본어`, `원제`, `영어`, `로마자` 보조 제목으로 확장했다. 중복 제목은 숨기고, 상세 제목을 tooltip 및 카드 접근성 이름에 포함한다. 재시도 대기열 항목도 보조 제목을 표시하며 좁은 화면에서 1열로 쌓이는 CSS를 추가했다. 변경 파일은 `src/app.js`, `src/adult-catalog.css`다.
- **회귀 및 패키지 검사 — COMPLETE (코드 수준):** 현재 소스 `tests/adult-catalog-metadata.test.cjs` 18 passed, 0 failed, 1 기존 skip. r10 및 r22 ASAR에 대해 각각 기존 메타데이터 테스트 17 passed, 0 failed, 새 source-tree UI/snapshot 두 항목은 프리뷰에 아직 들어 있지 않아 의도적으로 2 skipped. r22 ASAR 대상 `tests/integrated-search.test.cjs` 57/57 통과. JS syntax 및 `git diff --check` 통과. r10/r22 기존 결과는 새 UI/synonym snapshot 변경을 포함하지 않으며 새 후보 지문을 생성/등록하지 않았다.
- **합성 GUI 및 실서비스 — BLOCKED/NOT_TESTED:** 새 `tests/adult-catalog-title-ui.electron.cjs`는 실제 index/CSS가 로드된 숨김 Electron 창에서 제목 계층·키보드 접근성·좁은 화면을 확인하도록 추가했으며 `node --check`는 통과했다. 실행 프로세스는 UI 코드에 도달하기 전 `0x80000003`으로 끝나 캡처를 얻지 못했다. 같은 Electron 시작 시도는 반복하지 않는다. 실제 앱 화면, AniList 라이브 응답, Patch 01 실시간 공급원/회차 및 영상 검증도 이번에 수행하지 않았다.
- **보호·후속 상태:** 실제 `D:\LilacAnime`, 실제 사용자 프로필, v0.2.3 `release/current`, Patch 03 운영 registry는 변경하지 않았다. 설치 후보 r10/r22 지문과 일반 프리뷰 `installable=false`를 유지한다. 이번 소스 UI 변경은 r10/r22 ASAR에 포함되지 않았으므로 실제 적용 가능한 새 후보로 간주하지 않는다. 새 후보 생성/등록 및 시각적 GUI 확인은 미완료이며 정식 패키징·태그·릴리스는 하지 않았다.

## v0.2.4 Patch 02 보조 제목 렌더링·동의어 스냅샷 및 r11/r23 격리 E2E — 2026-12-22

- **신규 패키징 결함 — 수정:** 생성기 `bundle_preview.rs::add_adult_catalog()`가 `adultCatalogTitleDetails()`부터 `renderAdultCatalogCards()` 직전까지만 복사해, 앱 코드가 호출하는 카드 렌더 함수와 관련 제목 UI helper가 생성 ASAR에서 빠졌다. helper 추출 끝점을 Adult Catalog 본문 시작으로 옮겨 제목 helper와 카드 renderer 전체를 패키징하도록 수정했다. 생성 결과에 `adultCatalogTitleDetails`, `updateAdultCatalogCardTitleDetails`, `renderAdultCatalogCards`, `adultCatalogRetryTitleDetails`가 포함되는 Rust assertion 및 실제 패키지 코드 검사도 추가했다. 이는 보조 제목 표시 기능이 생성본에서 호출될 때 빠지던 실제 결함이다.
- **동의어 저장·복원 회귀 — COMPLETE:** `tests/adult-catalog-metadata.test.cjs`에서 수동 포함 작품의 여러 검색 동의어 저장, JSON 설정 재로드, 재시작 후 동의어 검색, 다른 작품 경계 및 제외 상태를 검사한다. 공백/제어문자 정리와 중복 제거, 빈 값·잘못된 자료형 무시, 길이 240자 및 최대 16개 제한을 확인했다. r11 및 r23 생성 ASAR에서 각 관련 메타데이터 검사 19/19 통과, skip 0.
- **신규 격리 후보 — COMPLETE:** 검증 원본 공식 v0.5.67 ASAR SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`이다. 새 Patch 02 r11 결과 SHA-256은 `15B96E85D4DD0FEE04591DEEA28770316006C2858D2E1FBB69992043164CFCB2`, 01+02 r23은 `D29FB03F41CC1A53211C0800C8009007DD39D908D974E4B50FBEF0473A52578B`이다. `isolated-validation-candidates` 전용 등록에 새 개정판을 추가했고 r10/r22의 기존 ID·지문을 이전 후보로 보존했다. 두 신규 receipt는 `REGISTERED_VERIFIED`; 일반 프리뷰는 `installable=false`로 남아 있고 공개 Release 산출물에 넣지 않았다.
- **Adult Catalog UI 패키지 검사 — COMPLETE (비시각):** 생성 r23 ASAR에서 카드 렌더 함수의 호출 및 함수 본문 포함을 검사했다. 소스 UI 회귀 검사와 패키지 테스트를 실행했으며, `dino-beta8-source-features`의 관련 Adult Catalog assertions 통과. 전체 해당 검사에는 Patch 03/HLS 관련 기존 skip 1건이 포함되고 실패는 0건이다. 좁은 화면 CSS 및 보조 제목 표시 코드는 패키지에 포함됐다. GUI 시작 장애 때문에 화면 캡처·시각 검증은 하지 않았으므로 디자인 검증은 `NOT_TESTED`다.
- **격리 E2E 경로 보호 — COMPLETE:** `selected_composition_matrix_e2e.rs`에서 절대 경로, `.`/`..` 구성요소, canonical 경로, 정확히 허용된 후보 디렉터리, 일반 파일, 심볼릭 링크 및 Windows reparse point를 검사하도록 제한했다. 기존 후보 지문 확인은 유지했다. 경로 guard 신규 회귀 2/2 통과. 첫 실행에서 Windows drive prefix를 검사하는 결함이 발견되어 보완했고, 일반 sandbox E2E에서는 기존 트랜잭션의 `fs::hard_link`가 OS error 5로 거부됐다. 이 경계는 코드 우회 없이 정상 승인된 격리 실행으로 처리했다.
- **r11/r23 공통 트랜잭션 E2E — COMPLETE (격리):** 공식 원본에서 기존 공통 적용 경로로 `NONE→01(r14)→01+02(r23)→02(r11)` 전환, 동일 조합 재적용, 02 단독 적용·제거 및 원본 복원을 검사했다. 1/1 통과(612.62초). 원복 ASAR와 백업 SHA가 공식 원본과 일치했고, 프로필 sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`를 보존했다. 실제 LilacAnime 프로세스는 실행하지 않았다. 최초의 경로 검사 오류와 hard-link 권한 실패에서 생성된 부분 증거 폴더는 보존했다.
- **기타 회귀 검사 — COMPLETE:** Patch 01 통합 검색 57/57, 상세/재생 연결 9/9, Patch 02 ASAR 메타데이터 19/19, Patch 01+02 패키지 기능 검사 18 pass/0 fail/기존 무관 skip 1, Rust 후보 지문 등록 1/1, bundle 생성 helper 포함 1/1 통과. 변경 JavaScript 두 파일의 `node --check`와 `git diff --check` 통과. v0.2.3 정식 `release/current` manager, updater, ZIP SHA-256은 각각 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`, `4CA4A032FA29DFB6291A8F5725393283732D769DF74623BA19ACF848BD66629B`로 기존값과 일치한다.
- **실제 GUI·실서비스 — NOT_TESTED:** 기존 Electron `0x80000003` 원인은 계속 미확정이며 이번에는 앱 실행을 반복하지 않았다. 실제 Adult Catalog의 시각 화면, 실시간 AniList 응답 및 자동 분류의 라이브러리 반영은 확인하지 않았다. 보조 제목의 코드·CSS·패키지 포함 검사와 실제 화면 검증을 구분한다.
- **Git 및 보호 범위:** 이번 작업의 변경은 테스트 2개, Rust 생성기·후보 등록·격리 E2E 코드와 본 상태 기록으로 제한한다. 임시 ASAR, Cargo target, 격리 E2E 증거, `release/current`, 실제 설치본 및 사용자 프로필은 스테이징하지 않았다. GitHub API에서 origin/main은 시작 HEAD `07425a9d1706088d61e4a066df1f62854ea3e13d`로 확인했고 Build 및 SIWC CI workflow는 `disabled_manually`다. 별도 release workflow는 `active`지만 `.github/workflows/release-dinopatch.yml` 변경 때만 main push로 실행되며 이번 커밋에는 그 파일이 포함되지 않는다.

## v0.2.4 r11/r23 실서비스 및 관리도구 추가 확인 — 2026-12-22

- **AniList 실서비스 요청 — BLOCKED:** r23 ASAR에 포함된 AniList GraphQL 클라이언트로 작품 2건을 한 번의 배치 요청에 넣어 호출했다. 요청은 1회였고 응답은 sanitized `NETWORK_ERROR`로 끝났다. 분류 레코드는 0건, 두 작품은 재시도 대기 상태로 남았으며 자동 재시도는 하지 않았다. 이는 외부 요청 경로의 실제 네트워크 실패이며 자동 분류 성공이나 AniList 응답 결함의 증거가 아니다. r11/r23 합성 메타데이터·renderer 경로 기존 19/19 및 중간 HTTP 429 회귀 결과는 그대로 재사용한다.
- **GUI 시작 원인 — UNRESOLVED:** 기존 다섯 v0.5.67 실패 조건은 새 덤프·로그·Windows 오류 자료 없이 원인을 특정하지 못했다. 이번에는 LilacAnime를 다시 실행하지 않았다. 현재 Computer Use 창 목록에도 LilacAnime 창이 없었다. 따라서 `0x80000003` 원인과 실제 LilacAnime GUI, Adult Catalog 시각 화면, Patch 01 공급원 전환 및 이어보기 수치는 미검증이다.
- **관리자 GUI — BLOCKED/NOT_TESTED:** 정식 `release/current` 관리자와 updater를 별도 임시 설치 폴더에 복사해 관리자를 시작했으나, Computer Use 창 목록에 관리자 창이 나타나지 않았고 후속 프로세스 조회에서 실행 중인 관리자는 없었다. 정상 설치 표식도 생성되지 않았다. 이 증거만으로 관리자 코드, Windows 런타임 또는 실행 정책을 원인으로 지목하지 않는다. 실제 적용·전환·제거 버튼은 조작하지 않았다. 임시 smoke 폴더의 관리자 EXE는 8,505,344 bytes였으며 정상 삭제 요청은 Windows `Access denied`로 실패했다. 우회 삭제는 하지 않았다.
- **Updater — PARTIAL/NOT_TESTED:** 현재 공개 `release/current` updater SHA는 `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`이다. 기존 6/6 self-test 증거는 updater SHA `BF7A42E0DCE2FBDF52B8C99532810E54BE492E178643D6C0E8D972EA51FF210F`를 가리켜 현재 공개 바이너리의 검증으로 사용할 수 없다. 설치 표식이 없는 `release/current` 디렉터리에서 직접 호출한 `--identity`는 “관리자 설치 기록이 일치하지 않습니다”로 fail-closed 차단됐다. 정상 설치 표식 없이 이를 우회하지 않았으며, 실제 공개 updater 교체·실패 롤백·중단 복구는 검증하지 않았다.
- **패키지·보호 상태:** r11/r23의 기존 지문 및 패키지 검사를 재실행하거나 변경하지 않았다. 생성 패키지에서 Adult Catalog helper/CSS가 포함된 것은 이전의 비시각 검사 결과만 재사용한다. 실제 화면 검증 완료로 승격하지 않는다. Patch 03 registry는 빈 `NOT_REQUIRED` 상태로 유지한다. 실제 `D:\LilacAnime`, 사용자 프로필 및 v0.2.3 `release/current`는 변경하지 않았다.
- **이번 작업 변경/Git:** 제품 코드 변경은 없다. 위 실서비스 및 격리 관리자 시도의 새 결과만 본 WORK_STATE 항목으로 기록한다. 기존 미추적 자료는 보존하고 스테이징하지 않는다. 정식 v0.2.4 패키징·태그·공개 릴리스는 수행하지 않는다.

## v0.2.4 AniList 오류 분류 및 신규 r12/r24 격리 후보 — 2026-12-22

- **AniList 실패 원인 분리 — PARTIAL:** 이전 r23 실요청 1회에서 나온 `NETWORK_ERROR`와 두 실패 항목 및 수동 상태는 그대로 보존했고 이번 작업에서는 AniList에 새 요청을 보내지 않았다. 현재 개발 환경의 별도 Node DNS 진단은 `ENOTFOUND`였지만 이것만으로 과거 Electron 요청의 DNS 실패나 서비스 장애를 확정할 수 없다. 프록시 설정은 발견되지 않았고 Windows proxy 진단 명령은 실행 환경에서 사용할 수 없었다. 원래 실패의 DNS·TLS·proxy·연결·시간초과·HTTP 계층은 여전히 미확정이다.
- **Patch 02 오류 진단 — 제품 코드 개선:** `electron/adult-catalog-metadata.cjs::diagnoseMetadataError()`가 제한 깊이·개수 내에서 중첩 `cause`와 `AggregateError.errors`의 transport code만 살피도록 했다. DNS, TLS 인증서, TLS 협상, proxy, 네트워크 연결 실패를 안전한 고정 코드로 구분하고 원문 메시지·URL·인증 정보를 진단 결과에 넣지 않는다. `src/app.js`에는 해당 코드 allowlist와 한국어 안내를 추가했다. timeout·HTTP 429·GraphQL·응답 형식 상태 및 기존 수동/대기열 정책은 유지했다.
- **Patch 02 ASAR 회귀 — COMPLETE:** 공식 v0.5.67 원본 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성된 새 r12 (`057CF531CD06410150D748B9EFA1577DC541C8727BE14D0A11A360B13B6673C6`) 대상 metadata·source 검사 39/39 통과, skip 0. 새 r24 (`BE57B8B4CC0527B2AC7D7C36D661078F5F2234A04114BB03184D5DDB8DB0E83A`) 대상 Patch 02·01+02 검사는 96건 중 94 pass, 0 fail, 2 기존 skip. JS 구문 검사도 통과했다. Node DNS 진단 분류는 합성 오류 원인 사슬로 검증했으며 AniList 실서비스 응답 검증은 아니다.
- **격리 후보 등록 — COMPLETE (일반 설치 불가):** `isolated-validation-candidates` 전용 최신 r12/r24 전체 ASAR 지문을 등록하고 r11/r23 기존 지문도 이전 후보로 보존했다. 후보 레지스트리 전용 Rust 검사 1/1 통과 및 Release 개발 빌드 성공(기존 dead-code 경고 220개)을 확인했다. 두 receipt는 `REGISTERED_VERIFIED`이며 일반 프리뷰는 `installable=false`로 유지된다. r12/r24 결과와 원본은 `validation-evidence/v0.2.4-network-diagnostics-20261222/`에 있다. v0.2.3 `release/current`는 변경하지 않았다.
- **공통 트랜잭션 E2E — BLOCKED:** 최신 후보로 공통 트랜잭션을 시작했으나 `NONE -> 01` 단계에서 공식 원본 백업 확정이 Windows `Access denied (os error 5)`로 실패했다. 후보 지문 확인 실패는 아니며 조합 전환까지 검사하지 못했다. 같은 환경 시도는 반복하지 않았고 실패 증거는 `validation-evidence/v0.2.4-network-diagnostics-e2e-20261222/`에 보존했다. 이전 r11/r23 공통 트랜잭션 E2E 통과를 이번 r12/r24 결과로 간주하지 않는다.
- **Patch 01 및 실제 화면 — 기존 결과/미검증:** 이번 변경은 Patch 01 검색·이어보기 로직을 건드리지 않았다. r24 ASAR의 통합 검색 회귀는 Patch 02 검사와 함께 통과했지만 새 실시간 공급원·재생 검증은 하지 않았다. 실제 LilacAnime GUI `0x80000003`의 기존 다섯 실패 기록은 원인 미확정이며 이번에 다시 실행하지 않았다. 관리자 창 미표시와 실제 적용 버튼 검증, 공개 Updater의 실제 파일 교체·롤백·중단 복구도 미완료다. 현 공개 updater SHA `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`의 정상 격리 설치 표식이 없어 실제 교체 검증을 하지 않았다.
- **검사·게시 상태:** `cargo fmt -- --check`는 이번 수정과 무관한 기존 Rust 파일 전반의 포맷 차이로 실패했으며 전체 파일을 재포맷하지 않았다. 최신 `git diff --check`는 통과했다. `.recovery`, 사용자·검증 자료, Cargo target, `release/current`, 임시 ASAR는 스테이징하지 않았다. 정식 패키징·태그·공개 릴리스는 수행하지 않는다.

## v0.2.4 r12/r24 E2E 장애 원인 분리 및 최신 소스 후보 검증 — 2026-12-22

- **백업 확정 `Access denied` — 원인 범위 축소:** 실패 호출은 `transaction.rs::copy_new_with()`의 검증 후 동일 디렉터리 `fs::hard_link(stage, destination)` 원자적 게시 단계였다. 실패 증거 경로에서 임시 stage는 정리되어 있었고, 현재 읽기 전용 비교 시 파일은 read-only가 아니며 owner/ACL은 통과한 r10/r22 격리 실행과 같았다. 실패 시점의 잠금 프로세스 여부를 입증할 자료는 없으므로 lock/ACL을 원인으로 단정하지 않는다. 기본 제한 실행에서 OS error 5가 났지만, 새 격리 evidence 경로의 정상 허용 실행에서는 같은 검증·hard-link 경로가 성공했고 백업 지문이 맞았다. 따라서 기본 sandbox의 파일시스템 실행 경계가 관찰된 차이이며, Windows가 반환한 내부 거부 원인(ACL/lock 등)은 미확정이다. hard-link 및 권한 검사는 변경하지 않았다.
- **r12/r24 전량 SHA 불일치 — 원인 확인 및 등록 이력 보존:** E2E 동적 생성본의 `electron/adult-catalog-metadata.cjs` SHA는 `CD250A5A748FA18F90D980FE859F36EA5806EC8DC907F3A0A44B7A383EF33455`; 등록 r12/r24 ASAR 안의 동일 파일 SHA는 `FDD89091A4588B58E3829F1F3D6FD096D57B75438D470FF6FBD8A6BDD8A65384`였다. `c524773`가 현재 transport 진단 분기를 추가했지만 r12/r24 preview에는 이전 모듈 바이트가 들어 있음을 ASAR에서 확인했다. 구조 기반 트랜잭션은 현재 소스 바이트를 반영하므로 전체 결과가 달랐다. 이전 r12/r24 전체 지문은 보존하고 이를 과거 후보로 등록했으며, 현재 소스의 새 격리 후보 Patch 02 r13=`EDFA0A60EA4182F2F37E610D370C0647078D3618B0EA56CE4C3502AC3D3130C1`, 01+02 r25=`3C4A18B27A26A956364C557152B73637EFB5748672F95594D947291F91E0F982`를 추가했다. 둘 다 `REGISTERED_VERIFIED`; 일반 preview receipt는 `installable=false`다.
- **공통 트랜잭션 E2E — COMPLETE (격리):** 공식 v0.5.67 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 `NONE→01(r14, BBF6BDA495E6F45FACAA735C397DEF0217C32A41EFEFCCA84E46482AC2D51699)→01+02(r25, 3C4A18B27A26A956364C557152B73637EFB5748672F95594D947291F91E0F982)→02(r13, EDFA0A60EA4182F2F37E610D370C0647078D3618B0EA56CE4C3502AC3D3130C1)` 적용과 각 동일 조합 재적용(`ALREADY_APPLIED`)이 통과했다. 전환 뒤 전체 복원은 `UNPATCHED`; 복원 ASAR와 보존된 원본 백업 SHA가 모두 공식 원본과 일치했다. 독립 02 적용·제거·원복도 통과했다. 격리 프로필 sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`가 보존됐다. 최종 보고서 `validation-evidence/v0.2.4-r13-r25-common-e2e-approved-20261222/candidate-install-results.json`에 기록했다. 실제 LilacAnime는 실행하지 않았다.
- **후속 회귀:** 격리 candidate registry Rust 테스트 1/1, r13/r25 receipt 해시 검사에서 둘 다 `PREVIEW_HASHES_MATCH` 및 `installable=false`, Adult Catalog metadata 테스트는 각 ASAR 21/21, 01+02 r25 통합 검색은 57/57, 공급원 요청 취소는 8/8 통과했다. r13/r25 패키지 transport 검사에는 AggregateError·중첩 cause의 개인정보 비노출, 다중 코드 우선순위(명시적 429 우선, proxy 우선), 재시도 단일 호출을 포함한다. r24 당시의 2 기존 skip은 재실행하지 않았다.
- **남은 상태 및 보호:** AniList live 응답·실시간 자동 분류와 라이브러리 화면 반영은 `NOT_TESTED`; LilacAnime `0x80000003` 및 관리자 창 미표시 원인은 미확정, 실제 GUI·공급원 재생, 공개 updater 교체·롤백도 미검증이다. 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, Patch 03 운영 registry는 건드리지 않았다. 실패 및 성공 E2E evidence를 보존했다. 정식 v0.2.4 패키징·태그·공개 릴리스는 하지 않았다.
- **이번 변경 범위:** `patch_set.rs`에 r13/r25를 추가하고 r12/r24 지문을 historical registration으로 유지했다. `selected_composition_matrix_e2e.rs`는 새 정확한 후보 경로를 대상으로 검사한다. `tests/adult-catalog-metadata.test.cjs`에 compound transport category 우선순위 및 원문 비노출 회귀를 추가했다. 업무 범위 변경만 이후 커밋에 포함한다.

## v0.2.4 생성 ASAR 소스 일치 보호 및 Adult Catalog 빈 검색 상태 — 2026-12-22

- **Patch 02 UI 결함 수정 — 코드·합성 동작 COMPLETE:** 재확인 대기열에 항목은 있지만 검색어에 맞는 결과가 0개일 때 기존 CSS `:empty::after`가 시각 텍스트만 만들고 접근 가능한 DOM 상태를 제공하지 않았다. `src/index.html`에 `role=status`, `aria-live=polite`, `aria-atomic=true` 상태 요소를 추가하고 `src/app.js::renderAdultCatalogRetryQueue()`가 실제 검색 일치 수에 따라 표시·숨김과 안내를 갱신하게 했다. `src/adult-catalog.css`는 이 요소의 표시 및 숨김을 스타일링한다. 검색 일치 항목이 있거나 대기열 자체가 비었으면 상태 요소를 숨긴다.
- **패키지 동작 회귀 — COMPLETE:** `tests/dino-beta8-source-features.test.cjs`에 유효 검색, 0건 검색, 검색 초기화에 따른 상태 전이와 접근성 마크업 검사를 추가했다. 실제 생성 Patch 02 r14와 01+02 r26 ASAR를 `DINO_COMBINED_PREVIEW_ASAR`로 열어 동일 대상 테스트를 각각 실행해 1/1 통과, 실패 0, skip 0이었다. 두 패키지에 상태 helper/markup/CSS가 포함되고 오래된 카드가 빈 결과에서 제거되는 것을 확인했다. 화면 캡처나 실제 LilacAnime 시각 검증은 아니다.
- **후보 등록 및 이력 — COMPLETE (일반 설치 불가):** 기존 Patch 02 r13 (`EDFA0A60…3C3130C1`) 및 01+02 r25 (`3C4A18B2…91E0F982`)를 덮어쓰지 않고 과거 후보로 보존했다. 공식 v0.5.67 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 기준 새 Patch 02 r14 SHA `2EBCD9EB60324F674FD0E25432BDC19EB44B35DCA9497B6061F62EB26C4898CE`, 01+02 r26 SHA `697BBC5F1E659E20CB55F5FBB1E875DE078C8ED22DBF0488EF536466E18984BC`를 생성·등록했다. 두 receipt는 `REGISTERED_VERIFIED`지만 `installable=false`다. Patch 01 r14는 변경이 없어 기존 후보를 그대로 사용했다.
- **소스-생성 ASAR 일치 자동화 — COMPLETE:** 격리 공통 E2E의 후보 preflight가 각 등록 receipt/전체 ASAR SHA 검사 전 `bundle_preview::verify_export()`를 호출하도록 했다. 현재 소스에서 재구성한 ASAR, receipt 원본·결과 SHA 및 `installable=false`가 모두 일치해야만 트랜잭션에 진입한다. 실행 결과에서 01 r14=`PREVIEW_HASHES_MATCH` / `BBF6BDA4…2ACD51699`, 02 r14=`PREVIEW_HASHES_MATCH` / `2EBCD9EB…6C4898CE`, 01+02 r26=`PREVIEW_HASHES_MATCH` / `697BBC5F…E18984BC`였다. 이 경로는 패치 조합별 파일 집합과 변환된 기대 바이트도 `verify_export()`의 기존 계약대로 검사한다.
- **Rust 등록 회귀 — COMPLETE:** 후보 등록 단위 검사 `official_v067_registers_only_exact_latest_01_02_outputs` 1/1 통과. 처음 `--lib` 지정은 이 바이너리 패키지에 library target이 없어 실행되지 않았고, `--bin dino-native-manager` 대상으로 바로잡아 실행했다. 개발 관리자 빌드는 Release target에 생성했고 정식 산출물 위치에는 복사하지 않았다.
- **공통 트랜잭션 E2E — COMPLETE (격리):** 새 `candidate-install-results.json`에서 `NONE→01(r14)→01+02(r26)→02(r14)`, 각 재적용 `ALREADY_APPLIED`, 02 단독 적용·제거를 확인했다. 최종 상태는 `UNPATCHED`; 복원 ASAR와 유지 백업은 공식 원본 SHA `5C48586F…A89786`과 일치했고 격리 프로필 sentinel SHA `78277F74F1C975F1A71B417026FC6B2D18A8FC52EAEA83BCA61A18D7C9B1C7CF`를 보존했다. 1/1 통과, 123.80초. 결과 자료는 `validation-evidence/v0.2.4-r14-r26-source-verification-e2e-20261222/candidate-install-results.json`에 있다. 실제 LilacAnime 실행은 `false`다.
- **실사용·관리도구 — NOT_TESTED/미확정:** v0.5.67의 `0x80000003` GUI 원인에는 새 진단 근거가 없어 앱을 재실행하지 않았다. 실시간 AniList 및 라이브러리 반영, Patch 01 실제 공급원·이어보기, 실제 Adult Catalog 화면, 관리자 GUI 버튼 및 공개 Updater 교체·롤백은 검증하지 않았다. 실제 `D:\LilacAnime`, 실제 프로필, 정식 `release/current`는 변경하지 않았고 Patch 03 운영 registry는 빈 `NOT_REQUIRED` 상태다.

## v0.2.4 실제 AniList 최소 실요청 및 실사용 차단 상태 — 2026-12-22

- **기준 상태:** 로컬 `main`, `origin/main` 및 HEAD는 모두 `f16b8cf7cb82598f55090397a010b08727b487ad`다. 추적 파일 변경은 없었으며 기존 미추적 복구·테스트·빌드·검증 자료는 보존하고 스테이징하지 않았다.
- **AniList 네트워크 — 일부 복구 확인:** `graphql.anilist.co` DNS 조회와 TCP 443 연결이 성공했다. 첫 진단 호출은 GraphQL envelope 전체를 어댑터에 반환해 `RESPONSE_FORMAT_ERROR`를 냈다. `electron/main.cjs`의 실제 계약이 `payload.data` 반환임을 확인해 진단 래퍼를 고쳤으며, 제품 `requestAniListGraphQL`과 `lookupAdultCatalogMetadata`로 HTTP POST 1회를 실행했다. AniList 실응답에서 `Boku no Pico`를 AniList ID 1639, 2006 OVA, 명시적 `Hentai` 장르 및 `exact-title-year-format` 근거로 확인했다. 함께 보낸 일반 작품 대조는 `IDENTITY_UNRESOLVED`였으므로 음성 분류 성공으로 판정하지 않았다. 재시도는 하지 않았고 수동 설정·실패 큐는 읽거나 변경하지 않았다.
- **실제 앱 및 UI — NOT_TESTED:** 기존 성공 기록의 PID/CDP 준비 상태는 다시 확인했지만 당시 ASAR SHA와 전체 실행 인수가 없어 최신 r14/r26 성공 증거가 아니다. 기존 실패 로그에는 새 덤프나 호출 스택이 없고 `0x80000003` 원인은 계속 미확정이다. 현재 실제 LilacAnime 프로세스가 이미 실행 중이어서 창에 연결하거나 조작하지 않았다. 실제 공급원 전환·영상 재생·이어보기 복원, Adult Catalog 실제 화면·스크린리더·목록 반영은 미검증이다.
- **관리자 및 Updater — 차단 유지:** `release/current` EXE SHA는 관리자 `2969CADB…39C586E`, Updater `E0165456…2B920B2`로 기존 공개 후보 값과 같다. 같은 폴더의 두 설치 표식은 모두 `0.2.0-rc.3`를 가리키며 저장 해시도 각 EXE와 불일치한다. 표식을 고치거나 이 상태로 Updater 교체를 실행하지 않았다. 관리자 로그의 과거 GUI 시작/정상 종료 기록은 있으나 현재 창 표시나 버튼 동작을 입증하지 않는다.
- **제품 코드와 ASAR:** 이번 조사에서 재현된 제품 결함은 없다. Patch 01/02 소스, UI, 후보 등록, ASAR 및 E2E를 변경하거나 다시 생성하지 않았다. 기존 01 r14·02 r14·01+02 r26 등록 및 트랜잭션 결과를 유지하고, 일반 프리뷰 `installable=false`, Patch 03 `NOT_REQUIRED`, v0.2.3 `release/current` 보호 상태를 유지했다.

## v0.2.4 실제 공급원→AniList 연결 및 설치 표식 출처 조사 — 2026-12-22

- **실제 서비스 요청 제한:** Re:Anime 검색을 `Boku no Pico`, `Sousou no Frieren`, `Kuroinu`로 각각 1회 조회했다. 모두 HTTP 200이며 HTTP 429는 없었다. 두 Hentai 제목은 첫 36개 응답 안에 정확히 일치하는 공급원 항목이 없어 AniList에 연결하지 않았다. 응답 밖 후보를 유사 제목으로 강제 연결하지 않았다.
- **실제 공급원→AniList 대조 — 일반 작품 COMPLETE:** Re:Anime가 반환한 Frieren 항목의 공급원 키는 `reanime:frieren-beyond-journey-s-end-yw2a3j`, AniList ID `154587`, 제목·원제, 2023년 TV/FALL이었다. 이 실제 항목을 제품 어댑터에 전달했고, 제품 GraphQL 클라이언트가 ID 조회 1회를 수행했다. 실응답은 `NO_EXPLICIT_HENTAI_EVIDENCE`로 처리되어 분류 레코드를 만들지 않았다. ID 충돌이나 모호한 연결은 없었다.
- **명시적 Hentai 양성 — PARTIAL:** 같은 제품 어댑터의 실제 AniList 응답으로 Boku no Pico ID `1639`, 2006 OVA, 명시적 `Hentai` 장르 및 정확 제목·연도·형식 일치가 확인됐다. 다만 그 호출의 공급원 키는 합성 probe 입력이었다. 실제 Re:Anime 검색에서는 해당 제목의 정확한 항목을 얻지 못했으므로 실제 공급원 ID에서 시작하는 Hentai 양성 연결은 `NOT_TESTED`로 남긴다.
- **저장·재로드·실제 UI — NOT_TESTED:** 실제 공급원 ID 연결과 AniList 응답까지만 확인했다. 결과 저장, 앱 재시작 후 재로드, 수동 포함·제외 우선순위, Adult Catalog 라이브러리 UI 반영은 실행하지 않았고 사용자 프로필이나 분류 설정도 읽거나 변경하지 않았다.
- **설치 표식의 기대 경로 및 생성 주체 — 코드 확인:** GUI 시작 시 `main.rs`가 세션 잠금을 얻은 뒤 `initialize_manager_install_marker()`를 호출한다. `updater_engine.rs::UpdateLayout::from_running_manager()`는 실행 중인 관리자 EXE의 상위 폴더를 설치 루트로 잡으며, 같은 루트의 `.dino-manager-install.json`, `.dino-updater-install.json`과 `.dino-update/`를 사용한다. 기존 관리자 표식이 없을 때만 관리자/Updater 정규 파일·PE·지문과 저널 부재를 확인해 관리자 표식을 만들고, 같은 버전·지문을 보고하는 동봉 Updater의 `--identity` 응답을 검증한 다음 Updater 표식을 만든다. 기존 표식이 현재 EXE와 다르면 자동으로 덮어쓰지 않는다.
- **ZIP과 로컬 표식 구분 — 확인됨:** v0.2.3 ZIP에는 관리자 EXE, Updater EXE, `SHA256SUMS.txt`만 있고 두 설치 표식은 포함되지 않았다. ZIP 내부 관리자/Updater SHA는 각각 `2969CADB…39C586E`, `E0165456…2B920B2`로 현재 `release/current` EXE와 일치한다. `release/current`에만 있는 sidecar 표식은 둘 다 `0.2.0-rc.3`이며 저장 SHA는 현재 해당 EXE와 다르다. 이는 릴리스 ZIP의 설치 신원이 아니라 남아 있는 런타임 상태다. 과거 RC3 실행 후 바이너리가 교체됐을 가능성이 있지만 실제 생성 시점과 교체 원인은 확정하지 않았다.
- **실제 관리자 설치 경로와 Updater — NOT_TESTED:** 확인 시 관리자 프로세스·DinoPatch uninstall 등록·Start Menu 바로가기는 발견하지 못했다. 따라서 실제 사용자가 설치한 관리자 경로는 식별하지 못했다. `release/current`는 저장소의 배포 파일 위치일 뿐 설치 경로로 간주하지 않았다. 무효 sidecar를 수정하지 않았으며 정상 설치 표식이 있는 격리 관리자에서 공개 Updater를 교체·롤백·중단 검증하지 않았다.
- **보호 및 코드 변경:** 실제 LilacAnime, 사용자 프로필, Patch 01/02 후보와 ASAR, `release/current`는 변경하지 않았다. 같은 `0x80000003` 실행을 반복하지 않았다. 신규 제품 결함·코드 수정·ASAR 생성은 없다. 기존 후보 `installable=false`와 Patch 03 `NOT_REQUIRED` 상태를 유지했다.

## v0.2.4 분류 저장·재로드 및 Adult Catalog renderer 연결 검사 — 2026-12-22

- **실제 공급원 음성 대조:** 이전에 실제 Re:Anime 응답에서 확인된 Frieren 키 `reanime:frieren-beyond-journey-s-end-yw2a3j`와 AniList ID `154587`을 입력 식별자로 사용했다. 새 회귀 검사는 외부 요청을 하지 않고 ID가 정확히 전달되는 mock AniList 응답을 사용해 `NO_EXPLICIT_HENTAI_EVIDENCE`와 `revalidated.anilistIds=[154587]`를 확인했다. 같은 adapter에서 식별 정보가 없는 입력은 `IDENTITY_UNRESOLVED`로 별도 유지된다. 이 회귀 검사의 AniList 응답은 합성 fixture이며, 앞선 실제 응답을 다시 조회하거나 대체하지 않는다.
- **저장·재로드·목록 연결 — 합성 통합 검사 COMPLETE:** 제품 AniList adapter가 만든 명시적 Hentai fixture 결과를 `src/app.js`의 Adult Catalog 페이지 경로에 전달했다. 검증된 메타데이터 캐시가 저장되고, 새 VM 실행에서 메타데이터 요청 실패를 넣어도 캐시된 확정 결과가 목록에 남으며 미확인 재시도 항목이 별도로 저장되는 것을 확인했다. 재로드 후 공급원 별칭 필터 결과도 동일 작품 키로 renderer 카드 목록에 전달됐다. 이 검사는 합성 공급원/AniList 응답과 VM renderer sink를 사용하므로 실제 서비스 호출이나 실제 LilacAnime 시각 화면 검증은 아니다.
- **수동 우선순위 및 기존 데이터 — 회귀 확인:** 함께 실행한 기존 검사는 수동 포함 스냅샷·동의어 저장 후 설정 재로드, 수동 제외 보호, ID 충돌·모호성 차단, 재시도 상태 저장 및 복원을 확인했다. 사용자 프로필이나 실제 라이브러리 데이터는 읽거나 변경하지 않았다.
- **검사:** `node --test --test-concurrency=1 tests/adult-catalog-metadata.test.cjs tests/dino-beta8-source-features.test.cjs` 결과 41개 중 40 통과, 0 실패, 1 skip. skip은 `PATCH02_SOURCE_ASAR` 입력이 없을 때만 도는 패키지 AniList client 검사다. 새 경로 단독 실행은 1/1 통과했다. 테스트 파일 구문 검사도 통과했다.
- **합성 Electron 화면 검사 — BLOCKED:** `node node_modules/electron/cli.js tests/adult-catalog-title-ui.electron.cjs`는 exit code 1로 끝났고 stdout/stderr가 비어 있었다. 화면 증거를 얻지 못했고 동일 실행을 반복하지 않았다. 실제 LilacAnime 화면·스크린리더·관리자 GUI는 NOT_TESTED다.
- **Updater 및 표식 — 판정 유지:** `release/current` 관리자 EXE SHA-256 `2969CADB54C313A0CBC295E3B17FBD53551FB7B4C09920AD87A89D46739C586E`, Updater `E0165456BAF45BEA72289E69C8CD64455ACC2971C645CA531BEB85F882B920B2`를 읽기 전용으로 재확인했다. 두 sidecar는 `0.2.0-rc.3` 및 서로 다른 저장 SHA를 계속 가리킨다. 검사 시 관련 프로세스는 실행 중이지 않았으나 실제 관리자 설치 경로는 확인되지 않았다. 표식은 수정하지 않았고 공개 Updater 교체·롤백은 계속 NOT_TESTED다.
- **변경 범위와 보호:** 제품 코드는 수정하지 않았고 Patch 01 r14·02 r14·01+02 r26 후보 및 ASAR를 재생성하지 않았다. 새 회귀 경로는 `tests/dino-beta8-source-features.test.cjs`에만 추가했다. 실제 Re:Anime에서 확인된 Hentai 양성 공급원 키는 여전히 없어 실제 공급원 기반 양성은 NOT_TESTED다. `installable=false`, Patch 03 운영 registry `NOT_REQUIRED`, v0.2.3 `release/current` 보호 상태를 유지했다.

## v0.2.4 r14/r26 등록 패키지 통합 검사 및 Electron 최소 시작 점검 — 2026-12-22

- **등록 ASAR 확인:** `validation-evidence/v0.2.4-retry-empty-state-candidates-20261222/02-registered/combined.asar`의 SHA-256은 `2EBCD9EB60324F674FD0E25432BDC19EB44B35DCA9497B6061F62EB26C4898CE`이며 receipt의 Patch 02 r14, `REGISTERED_VERIFIED` 값과 일치한다. `01+02-registered/combined.asar`는 `697BBC5F1E659E20CB55F5FBB1E875DE078C8ED22DBF0488EF536466E18984BC`이며 01+02 r26 receipt와 일치한다. 두 receipt 모두 `installable=false`다.
- **신규 통합 경로 — COMPLETE (등록 ASAR, 합성 응답):** 새 검사 `recorded Frieren identity stays non-Hentai while a synthetic positive survives storage reload into the catalog renderer`를 두 ASAR에 각각 지정해 1/1 통과, 실패·skip 0으로 실행했다. 테스트 harness는 `DINO_COMBINED_PREVIEW_ASAR` 경로에서 `electron/adult-catalog-metadata.cjs`, `src/app.js`를 ASAR에서 추출한다. 실제 Re:Anime Frieren 키/AniList ID 154587의 mock 음성 응답은 비대상으로 남고, 미확인 식별자는 `IDENTITY_UNRESOLVED`다. 별도 합성 Hentai OVA 양성은 저장·재로드 후 기존 확정 분류로 남으며, 재조회 네트워크 실패와 재시도 대기열 보존 및 별칭 필터 결과의 renderer 전달도 확인했다. 양성 항목의 실제 공급원 ID는 확인되지 않았으므로 실제 공급원 기반 양성은 여전히 `NOT_TESTED`다.
- **Electron 시작 진단 — BLOCKED/원인 미확정:** 새 최소 진단 `node node_modules/electron/cli.js --version`은 exit code 1, stdout/stderr 없음으로 끝났다. 설치된 `electron.exe`의 파일/제품 버전은 38.8.6, 파일 SHA-256은 `62C62D170A95AA4A3EB3DF05F0D56A3654AB4344F7452E21DEA1334AFED7100F`다. 이 결과는 로컬 Electron 시작 경로가 실패했음을 보여 주지만 원인·Windows 이벤트·런타임 결함을 입증하지 않는다. 기존 이벤트 로그 조회는 권한 거부였고 덤프/호출 스택도 확보되지 않았다. 앱 실행, 프로필 변경, 시스템 설정 변경 또는 같은 GUI 검사의 반복은 하지 않았다.
- **UI·실서비스·관리 도구:** 패키지 데이터/renderer 연결만 검사했다. 실제 LilacAnime 화면, 스크린리더, 검색·선택·페이지 이동, 실제 공급원 Hentai 양성 연결, 관리자 GUI 버튼 및 공개 Updater 교체/롤백은 `NOT_TESTED`다. v0.2.3 `release/current`와 오래된 `0.2.0-rc.3` 표식은 수정하지 않았다.
- **변경 범위:** 제품 코드와 ASAR, 후보 등록은 변경하지 않았다. 이번 기록은 위의 새 패키지 기반 통합 검사와 Electron 최소 시작 진단만 추가한다. Patch 03 registry는 `NOT_REQUIRED`; 일반 프리뷰 및 등록 격리 후보는 `installable=false`를 유지한다.

## v0.2.4 Adult Catalog 공급원 페이지 metadata IPC 실패 복구 — 2026-12-22

- **신규 제품 결함 — 수정:** `src/app.js::loadAdultCatalogPage()`에서 공급원 목록 요청은 성공했지만 `adultCatalogMetadata()` IPC가 reject되면 예외가 바깥 공급원 요청 catch까지 전파되어, 정상 페이지를 오류로 표시하고 분류 가능한 기존 캐시·재시도 대기 항목에서 빠뜨릴 수 있었다. metadata IPC만 별도 처리해 안전한 진단 코드(`HTTP_429`, 허용된 진단 코드, 또는 `NETWORK_ERROR`)로 바꾸고, 원문 예외는 노출하지 않는다. 성공한 페이지는 기존 검증 메타데이터로 분류하고 전체 페이지를 명시적 재시도 대기열에 남긴 뒤 페이지 진행을 계속한다. 자동 반복 요청은 추가하지 않았다.
- **회귀 검사 — COMPLETE:** `tests/dino-beta8-source-features.test.cjs`에 공급원 페이지 성공 후 metadata IPC가 네트워크 오류 또는 429로 reject되는 두 경우를 추가했다. 공급원/metadata 호출 1회, 공급원 페이지 오류로 오인하지 않음, 기존 확정 메타데이터 사용, 전체 work retry 대상 보존, 안전한 진단, 429 무자동재시도를 확인했다. 소스 기준 관련 Node suite는 107건 중 105 pass, 0 fail, 기존 환경 의존 skip 2였고, `node --check` 및 `git diff --check`도 통과했다.
- **현재 소스 생성 ASAR — COMPLETE (검증 전용):** 공식 v0.5.67 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 Patch 02 조합 프리뷰를 생성했다. ASAR SHA-256 `3A7097BD67B17204A32C2FAD82E825FAE51F9DE7236DFD6CB668CAC8A6DBB91D`; `verify-combined-preview`는 `PREVIEW_HASHES_MATCH`를 반환했다. `PATCH02_SOURCE_ASAR`로 실행한 Adult Catalog metadata 검사 21/21, 생성 ASAR에서 metadata IPC reject 회귀 1/1, 모두 skip 0. Receipt는 `UNREGISTERED_PREVIEW`, `installable=false`; r14/r26 등록 지문은 변경하지 않았고 새 후보 등록·설치·트랜잭션 E2E는 진행하지 않았다.
- **Patch 01·화면·실서비스 — PARTIAL/NOT_TESTED:** Patch 01 제품 코드는 수정하지 않았다. 기존 검색·취소 회귀는 앞서 실행한 관련 suite 결과에 포함되며 새 검색 품질 측정은 없다. 실제 LilacAnime GUI, AniList 실서비스 및 시각 UI는 확인하지 않았다. 이전 `0x80000003` 증거 외 새 실행 진단 근거가 없어 같은 Electron 시작 검사를 반복하지 않았다.
- **환경 및 보호:** 첫 Cargo 실행은 프로젝트 `sccache` 서비스 연결 거부로 시작되지 않았다. 해당 preview CLI 명령만 `--config 'build.rustc-wrapper=""'`로 실행해 기존 `target`을 재사용했으며 저장소/전역 Cargo 설정은 수정하지 않았다. 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, Patch 03 registry는 변경하지 않았다. 검증 ASAR와 receipt는 `validation-evidence/v0.2.4-adult-catalog-provider-ipc-fallback-20261222/02-source-validated/`에 보존한다.

## v0.2.4 반복 필터 비용 절감 및 통합 검색 취소 보완 — 2026-12-22

- **Patch 02 검색 성능 — 제품 코드 수정:** `src/app.js::filterAdultCatalogItems()`가 키 입력마다 같은 작품의 한국어·원어·영어·일본어 제목과 동의어를 다시 정규화하던 비용을 `WeakMap` 캐시로 줄였다. 객체별로 표시 제목과 검색 필드 snapshot 및 normalizer identity를 함께 비교하므로 제목/동의어가 바뀌거나 normalizer가 교체되면 즉시 무효화된다. WeakMap을 사용해 제거된 작품을 강하게 보존하지 않는다.
- **Patch 01 통합 검색 — 제품 결함 수정:** 실제 ASAR에 주입되는 `patches/patch03/patch03-bridge.js`에서 검색 화면을 벗어나거나 원본 홈 목록으로 돌아갈 때 증가 중인 provider catalog/title evidence IPC 요청을 abort하도록 했다. 취소가 title evidence 응답 대기 중 발생해도 예전 fallback 제목 조회를 시작하지 않도록 sequence와 abort 상태를 확인한다. 이 bridge 변경의 SHA-256을 `patches/patch03/manifest.json` runtime module 항목에 맞췄으며, Patch 03 운영 registry나 모듈 목록은 변경하지 않았다.
- **회귀 검사 — COMPLETE:** 추가 Adult Catalog 검사는 동일 작품의 여러 incremental query가 정규화를 재사용하는지, in-place 제목·동의어 변경 및 normalizer 변경 시 캐시를 갱신하는지 확인한다. Patch 03 계약 검사는 검색 화면 이탈 시 title evidence signal abort, 취소 후 fallback 요청 없음, 홈 화면 복귀 시 진행 중 provider 요청 abort를 확인한다. 관련 소스 Node suite는 77 pass, 0 fail, 16 skip였으며 skip은 ASAR 전용 입력이 없는 실행에서 발생했다. 최신 생성 `01+02` ASAR를 입력으로 한 Adult Catalog·통합 검색·Patch 03 패키지 suite는 종료 코드 0으로 완료했다. JavaScript 4개 변경/검사 파일은 `node --check`를 통과했고 manifest는 JSON으로 읽어 SHA 항목을 대조했다.
- **소스와 ASAR 정합성 — COMPLETE (검증 전용):** 공식 v0.5.67 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 현재 Release manager 코드를 다시 빌드하고 `01+02` preview를 생성했다. preview receipt는 `PREVIEW_HASHES_MATCH`, `installable=false`, `UNREGISTERED_PREVIEW`; 생성 ASAR SHA-256은 `BF1B2C333258056E6E5E1E545152944576AB81106475E6374A5F3D1B7A50AA65`다. 생성 패키지의 bridge SHA는 manifest/runtime source와 일치했다. 등록 후보, 설치 및 트랜잭션 E2E는 새로 만들거나 실행하지 않았다.
- **성능 근거 — 동일 Node microbenchmark:** 6개 incremental 검색어 batch의 median/p95 시간(ms)은 100개 항목에서 `1.677/2.966 → 0.408/0.713`, 500개에서 `8.211/8.391 → 1.464/3.590`, 1,000개에서 `19.872/29.539 → 4.857/6.608`, 2,500개에서 `50.106/69.195 → 16.996/19.399`였다. 이는 정규화 함수를 대상으로 한 Node microbenchmark이며 Electron renderer, DOM paint 또는 실제 앱 체감 측정은 아니다.
- **실사용 UI 및 보호 상태 — NOT_TESTED/PRESERVED:** 검색·필터 갱신이 반복될 때의 불필요한 정규화와 숨겨진 IPC 요청은 개선했으나 실제 GUI 화면/스크린리더/실시간 공급원은 검증하지 않았다. 기존 `0x80000003` 장애를 새로 조사하거나 반복 실행하지 않았다. 일반 preview의 `installable=false`, Patch 03 운영 registry `NOT_REQUIRED`, 실제 `D:\LilacAnime`, 사용자 프로필 및 v0.2.3 `release/current` 보호 상태를 유지했다. 정식 v0.2.4 패키징·태그·공개 릴리스는 수행하지 않았다.

## Rust target 중복 산출물 정리 — 2026-12-22

- `tools/dino-patch-manager/native-rust/target`에서 미등록 preview 2개와 이전 resume probe 1개를 제거했다. 각각 등록된 r10/r22 및 `v024-provider-resume-final-20261222`의 대응 ASAR와 SHA-256이 일치하는 것을 삭제 전에 확인했다.
- 중복 산출물 949,153,073바이트(약 0.88 GiB)를 정리했다. 해당 target의 측정 파일 크기는 약 5.08 GiB에서 4.19 GiB로 줄었다. 해당 폴더에 남은 등록 검증자료와 Cargo 빌드 캐시는 보존했다.
- `.gitignore`에 해당 Rust `target/` 경로를 추가해 Git 미추적 목록에서 제외했다. `cargo clean`, 재빌드, 테스트는 실행하지 않았다.
- `.gitignore` 변경은 main의 커밋 `525b408d7cc4db8524e4911f2837c33b43a56548`에 단독 포함했다. 초기 시도는 DNS와 Git Credential Manager 프로세스 시작 오류(`NtCreateDirectoryObject`, `0xC0000022`)로 실패했지만, 정상 비강제 푸시가 완료됐다. 로컬 HEAD, 로컬 `origin/main`, GitHub live `main` SHA가 모두 `525b408d7cc4db8524e4911f2837c33b43a56548`로 일치한다.

## Preview original.asar 중복 쓰기 감소 — 2026-12-22

- `native-rust/src/bundle_preview.rs::export_selection`은 preview의 `original.asar`를 만들 때 같은 볼륨 하드링크를 먼저 시도하고, 실패 시 기존 복사를 사용한다. 영수증 검증 경로와 SHA-256 확인은 그대로 유지한다.
- 추가한 회귀 테스트 `original_preview_uses_hard_link_when_available_and_copy_fallback_otherwise`는 통과했다(1 passed). 변경 파일의 `git diff --check`도 통과했다. `cargo fmt --all -- --check`와 해당 파일의 `rustfmt --check`는 기존 포맷 차이 때문에 실패했으며, 기존 파일의 다른 줄은 자동 수정하지 않았다.
- target의 `original.asar` 8개는 각 118,499,640바이트이며 SHA-256이 모두 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`으로 일치했다. 중복 7개를 원본 하드링크로 교체하고 각 경로의 SHA를 재확인했다. `fsutil hardlink list`에서 8개 경로가 같은 파일을 가리키는 것을 확인했으며 D: 가용 공간은 326.334 GiB에서 327.105 GiB로 0.771 GiB 증가했다. 임시 링크/백업은 남지 않았다.
- 소스 단독 커밋 `e881dc0028de094e7010c5f3c4e797d66ee401ed` (`Reuse original ASAR for preview exports`)를 기존 `main`에 비강제 푸시했다. GitHub live `main`과 로컬 HEAD 및 `origin/main`이 같은 SHA다. 기존 사용자 변경과 미추적 자료는 커밋에 포함하지 않았다.

## v0.2.4 Patch 01·02 품질 및 UI 렌더 비용 안정화 — 2026-12-27

- **기준 상태:** 작업 시작 시 `main`/`origin/main`은 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`였다. 사용자가 지정한 `fbdf676eb435ae7770f58b619d1a579ff88eb9b3`보다 후속 커밋이 반영된 상태라 현재 checkout을 유지했다. 이 작업에서는 commit, push, 정식 배포 package, tag, release를 하지 않았다.
- **Patch 01 기능 — PARTIAL:** `src/integrated-search.js::searchProviders()`에서 supplier IPC 결과의 타입과 명시된 supplier ID를 검증한다. 잘못된 배열 항목·타 supplier 주장·비배열 응답은 해당 supplier 실패로 집계하고 정상 supplier 결과는 보존한다. 회귀는 기존 취소, 제목 변형, 세 공급원, 정확한 ID/시즌 병합 및 부분 실패 검사를 포함한다. 고정 50작품 실시간 검색 평가, 실제 공급원 전환·회차·재생은 수행하지 않았다.
- **Patch 02 기능 및 성능 — PARTIAL:** `src/app.js::renderAdultCatalogCards()`가 같은 라이브러리 snapshot, 목록 참조 순서 및 render revision에서는 카드를 다시 생성하거나 같은 title/ARIA 값을 다시 쓰지 않는다. 카드 입력 변경·분류 변경은 `setAdultCatalogCardItem`/`deleteAdultCatalogCardItem` revision으로 반영하고, 라이브러리 추가는 immutable 배열 교체로 저장 상태 캐시를 무효화한다. 변경·동일 rerender·in-place 제목 갱신·저장 상태 회귀가 추가되었다. AniList 실서비스 결과와 실제 앱 화면은 확인하지 않았다.
- **Patch 03 운영 정책 — NOT_REQUIRED:** `remote-focus-mutation-scope`의 원 결함 발견 provenance는 `CODE_REVIEW`와 `REGRESSION_TEST`이며, 코드 작성 전 사용자가 보고한 문제가 아니었다. 후속 요청에서 이 모듈을 특정해 관리자 선택 기능을 요구했지만 이번 지침이 직접 요청한 LilacAnime 문제만 운영 대상으로 다시 한정했으므로, 독립 발견 결함 수정은 운영 registry에서 제외했다. 구현과 트랜잭션 회귀 fixture는 테스트 전용으로 보존하고 `production_registry()`는 비워 `NOT_REQUIRED`로 유지했다. 공통 registry/ledger/transaction과 레거시 Flix 기록 복원 경로는 유지한다.
- **내부 UI 및 관리자 — PARTIAL:** Adult Catalog 카드 재사용 및 중복 DOM 쓰기 억제 코드를 제품 renderer에 반영했다. 최신 manager 상태 텍스트와 작은 뷰포트 경계 검사는 Rust 합성 UI 테스트로 실행했지만 실제 창, DPI, 키보드, Patch 03 상세 화면 스크린샷은 확보하지 못했다. 이전 Electron 시작 실패에 새 증거가 없어 재실행하지 않았다.
- **동일 조건 Node renderer microbenchmark — 합성 DOM, 실제 Electron 아님:** 100/500/1000개 목록, 초기 렌더 뒤 40회 안정 rerender, 동일 VM fixture 및 25회 측정. median/p95 ms는 100개 `0.846/1.524 → 0.160/0.177`, 500개 `4.608/6.369 → 0.312/0.669`, 1000개 `7.378/9.267 → 0.811/0.895`였다. 41회 카드 생성은 각각 `4100/20500/41000 → 100/500/1000`, 전체 자식 교체는 `41 → 1`이었다. DOM paint·Electron CPU/RAM·사용자 체감 수치로 해석하지 않는다.
- **최신 검증용 ASAR — 생성 및 무결성 COMPLETE, 설치 미실행:** 공식 v0.5.67 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 01 `E0FEE0E5A94AFB502F04714965EF0FD81DA87C7DFEC335E100E7FC8BDE041D1E`, 02 `FBFECA36C9D0C8A6486780751B8AA031FEBCF2A9256FEF5EC6BAEA87521328DB`, 01+02 `7F826D4BF023024E19034BC5190E3AD5F4D93AAA2393C5090281D2A1152F53FC`를 생성했다. 모두 `UNREGISTERED_PREVIEW`, `registered=false`, `installable=false`. 세 receipt의 패키지 변경 파일 37개를 ASAR에서 추출해 receipt SHA와 대조한 결과 mismatch 0이다. 등록 후보 지문은 갱신하지 않았고 적용·전환·복원 E2E는 하지 않았다.
- **회귀 검사 — COMPLETE (합성/패키지):** 새 패키지 01에서 integrated-search+Patch03 contract 81개 중 80 pass, 0 fail, 1 환경 의존 skip. 새 패키지 02 Adult Catalog suite 27/27 pass, skip 0. 최신 01+02에서 전체 관련 Node suite 108개 중 107 pass, 0 fail, 1 환경 의존 skip. `node --check src/app.js`, `node --check src/integrated-search.js`, `git diff --check` 통과. 예전 5개 공급원 계약을 기대하던 Patch03 test 4곳을 현재 승인된 3개 통합 공급원 기준으로 바로잡았으며 공식 개별 공급원 경로는 그대로 검사했다.
- **Rust 관리자/트랜잭션 회귀 — COMPLETE (합성):** 최신 전체 `cargo test` 기록은 manager 121 pass/8 ignored, updater 32 pass, composition integration 84 pass/17 ignored, 실패 0이다. 실제 관리자 창 또는 Updater 파일 교체를 의미하지 않는다. Beta17 E2E는 명시적 evidence root가 필요해 ignore 상태이며 실행하지 않았다.
- **Cargo 경고 — PARTIAL:** 이전 94개라는 수치와 달리 최신 빌드 로그의 target별 경고 요약은 manager 220, updater 84, manager-test 127, updater-test 49다. `release_update`/`updater_engine` 등 두 실행 파일에서 공유되는 모듈이 각 target에서 컴파일되며 dead-code 진단이 중복되는 구조다. 변경 영역 외 기존 호환·복구 코드 삭제나 blanket `allow` 추가는 하지 않았다. E2E의 미사용 복원 결과 하나는 보고 JSON에 포함해 경고를 없앴다. 경고 전체 정리는 미완료다.
- **미검증 및 보호:** 실제 GUI·실서비스 공급원 검색·영상 재생·AniList 자동 분류·실제 관리 GUI·배포 Updater 교체/롤백은 `NOT_TESTED`. 일반 preview와 Patch03 운영 비활성 상태를 유지했다. `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, 기존 복구/검증 파일은 건드리지 않았다. 기존 미커밋 및 미추적 파일은 보존했으며 stage/commit/push하지 않았다.

## v0.2.4 격리 실행 경로 확인 및 종료 영수증 시간대 결함 수정 — 2026-12-27

- **시작 상태 및 보호 — COMPLETE:** 지정 기준 `fbdf676eb435ae7770f58b619d1a579ff88eb9b3` 이후 현재 `main`에는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf Resolve preview binaries via Cargo metadata` 한 커밋이 추가되어 있었다. 시작 시 로컬 `HEAD`와 `origin/main`은 모두 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`였다. 기존 미스테이징 변경과 미추적 항목은 그대로 두었고 stage/commit/push하지 않았다. 실제 `D:\LilacAnime`와 기존 사용자 프로필에는 설치·복원 작업을 하지 않았다.
- **Patch 03 상태 표시 — COMPLETE:** `native-rust/src/gui.rs`에 빈 운영 registry 상태를 `Patch 03 · 운영 0개 · NOT_REQUIRED`로 표시하고 상세 설명은 hover에서 제공하도록 했다. egui 680×420 기본 창의 실제 관리자 창 확인에서 한 줄이 잘리지 않았고, 창 크기 font 측정 회귀 검사 `patch03_empty_status_fits_the_default_manager_row_and_keeps_policy_visible`가 1/1 통과했다. 이 표시와 별개로 운영 registry는 비어 있고 `remote-focus-mutation-scope`는 테스트 전용이다.
- **현재 개발 후보 및 패키지 검사 — COMPLETE (격리 후보):** feature-gated 후보는 Patch 01 r22 `E0FEE0E5A94AFB502F04714965EF0FD81DA87C7DFEC335E100E7FC8BDE041D1E`, Patch 02 r22 `FBFECA36C9D0C8A6486780751B8AA031FEBCF2A9256FEF5EC6BAEA87521328DB`, Patch 01+02 r34 `7F826D4BF023024E19034BC5190E3AD5F4D93AAA2393C5090281D2A1152F53FC`였다. 공식 v0.5.67 원본 SHA는 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`. 각각 격리 검증 등록 상태였지만 `installable=false`는 유지했다. 패키지별 Node 검사는 Patch 01 통합 검색/계약 81/81, Patch 02 Adult Catalog 27/27, 조합의 통합 검색/계약 81/81 통과(각 실행 skip 0)였다.
- **공통 트랜잭션 E2E — COMPLETE (합성 설치 경로):** 새 등록 후보로 exact test `official_v067_isolated_candidates_apply_transition_and_restore_through_common_transaction` 1/1 통과(88.54초). 원본→01→01+02→02→원본, 재적용, 백업·원본 SHA 및 프로필 sentinel 검사를 확인했다. 이는 트랜잭션 E2E이지 실제 LilacAnime 실행 성공을 뜻하지 않는다.
- **Electron 실행 — PARTIAL:** 별도 복제본과 격리 프로필에서 공식 원본은 `windowTitle=LilacAnime`로 시작했다. Patch 01 r22, Patch 02 r22, 01+02 r34는 각기 시작했고 `127.0.0.1:19390/json/version`에서 CDP Browser 응답을 받았다. 이로써 해당 조건에서 프로세스 시작과 CDP 초기화는 확인했으나, 검색·AniList·상세/회차·재생 기능은 실행하지 않았다. 기존 실패 프로필의 `0x80000003` 원인은 미확정으로 유지한다.
- **실제 화면 — NOT_TESTED:** CUA가 `LilacAnime` 창 ID를 반환했지만 캡처 내용은 다른 앱 화면이었다. 잘못된 화면을 조작하지 않았고 검색 입력·클릭·화면 캡처를 실제 LilacAnime 증거로 사용하지 않았다. 따라서 LilacAnime 내부 UI의 시각 개선, 실시간 공급원 검색, AniList 분류, 영상 재생 및 이어보기는 미검증이다.
- **격리 종료 런처 결함 — 수정 및 검증 COMPLETE:** 첫 정상 종료 요청은 프로세스를 건드리기 전에 거부됐다. 원인은 `ConvertFrom-Json`이 UTC ISO timestamp를 이미 UTC `DateTime`으로 바꾸는데, 런처가 이를 `[DateTime]::Parse()`로 다시 파싱해 `Z` 정보를 버리고 시스템 현지 시간으로 재해석한 것이었다. `StopLilacAnime`는 이제 이미 `DateTime`이면 바로 UTC로 정규화하고 문자열이면 `DateTimeOffset`으로 읽는다. 같은 영수증으로 PID·실행 파일·시작 시각 일치 후 graceful close를 확인했고, 최종 격리 설치 복원은 `UNPATCHED`, 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`로 확인했다. 강제 종료는 하지 않았다.
- **환경 실수 기록:** 초기 수동 관리자 CLI 호출 한 번에서 PowerShell의 예약 변수 `$HOME`과 `$home` 이름 충돌로 `USERPROFILE/HOME`가 격리값이 아니었다. 그 호출은 LilacAnime를 시작하지 않았고 `APPDATA`와 적용 대상은 검증 자료 아래였으며, 이후 앱 실행은 런처 preflight가 모든 프로필 경로 변수를 격리 루트로 확인한 경우만 수행했다. 이 변수를 놓친 사실은 보호 상태 설명에 포함하며, 이를 성공한 완전 격리 호출로 세지 않는다.
- **관리자/Updater 및 성능 — PARTIAL/NOT_TESTED:** manager의 feature-gated 후보 registry 테스트는 1/1 통과했다. Updater 바이너리 교체·롤백·중단 복구는 하지 않았다. 이 작업에서 실제 Electron 성능 수치를 수집하지 않았다. 합성 목록 benchmark는 앞 절의 기록 그대로 합성 결과이며 실제 화면 성능으로 해석하지 않는다.
- **Cargo 경고 비교 — BLOCKED:** 동일 MSVC Release 명령을 HEAD와 dirty tree에서 비교하려 했으나 전역 PreToolUse 정책이 `git worktree add`를 차단했다. 다른 checkout 생성이나 우회는 하지 않았다. target/feature가 다른 manager 및 test 빌드의 경고 수를 전후 비교값으로 제시하지 않는다. `rustfmt --check`의 patch_set 전체 파일 차이는 기존 포맷 baseline이어서 일괄 재포맷하지 않았다.
- **검사 및 Git:** PowerShell runner의 실제 start/stop/restore 경로를 실행해 수정된 timestamp 처리를 검증했다. `git diff --check`는 통과했으며 기존 개행 변환 경고만 출력됐다. 현재 `main`/`origin/main` SHA는 유지됐고 모든 tracked/미추적 변경은 보존, unstaged 상태다. 새 커밋·push, 정식 패키징, 태그 및 공개 릴리스는 하지 않았다.

## v0.2.4 Adult Catalog 생성 ASAR helper 결함 수정 및 3공급원 카드 UI 검증 — 2026-12-27

- **작업 기준 및 범위 — COMPLETE:** 로컬 HEAD는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf` 그대로다. 기존 추적 변경·미추적 자료와 앞서 만든 증거 폴더를 유지했다. 이번 추가 수정은 `src/app.js`, `tests/adult-catalog-metadata.test.cjs`, `tests/integrated-search.electron.cjs`이며 이전에 시작된 공급원 chip/responsive CSS/bridge 변경도 그대로 포함해 검증했다. stage, commit, push, release/current 변경은 하지 않았다.
- **신규 Patch 02 제품 결함 — 수정:** 최신 01+02 ASAR에서 Adult Catalog 최초 렌더를 실행했을 때, 생성된 `renderAdultCatalogCards()`가 공식 v0.5.67 host에 정의되지 않은 `originalTitleOf()`를 호출해 `ReferenceError`가 발생하는 것을 패키지 기반 Electron renderer에서 재현했다. 복사된 Adult Catalog 함수가 host 버전에 없는 helper를 가정하던 패키징 경계 결함이다. 렌더러는 이제 Patch 02 자체에 포함되는 `adultCatalogTitleDetails()` 결과를 한 번 계산해 제목 표시 함수에 전달한다. host 전역 helper 의존을 제거했고, 같은 작품 객체의 원어 제목 변경은 renderer revision이 증가하면 카드 DOM 노드를 재생성하지 않고 제목/ARIA 세부를 갱신한다. 분류 기준·수동 선택·429 정책은 수정하지 않았다.
- **Patch 01 내부 UI — 제품 코드:** 통합 검색 카드에 실제로 연결된 RE:Anime·Miruro·Animenosub만 보조 공급원 chip으로 표시하고, 같은 목록을 카드 접근성 이름에도 넣었다. 공급원 수나 작품 병합 기준은 바꾸지 않았다. 설정 창 폭이 860px 이하일 때 기존 세로형 전체 폭 설정 버튼을 가로 스크롤 내비게이션 rail로 재배치해 좁은 창에서 선택된 설정 내용이 더 일찍 보이게 했다.
- **회귀 검사 — COMPLETE (소스):** `tests/adult-catalog-metadata.test.cjs` 27건 중 26 pass, 0 fail, 기존 환경 의존 skip 1. `tests/integrated-search.test.cjs` 63건 중 62 pass, 0 fail, ASAR 전용 입력이 없는 소스 실행 skip 1. 새 metadata test는 renderer VM에서 `originalTitleOf` stub 없이 동작하도록 바꿔 host dependency 회귀를 잡고, 상세 필드 mutation 갱신과 안정 카드 재사용을 확인한다.
- **회귀 검사 — COMPLETE (생성 ASAR):** 공식 원본 ASAR SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성했다. Patch 01 SHA `92533C1F50CEFCCE050ED4E065C438F44AAE9099CC3C1CB0E3BE969910BDB16C`, 새 Patch 02 SHA `5CA7F9C14F8C54A25B2B6C0BF25324A69E5B4419F7D7F504B7DCFEB08998B47E`, 새 01+02 SHA `95651AB4BC5FE5FE53A54C3015002FB8B4F1F23E234D1BE1F3F37EC394CDD6FC`이다. Patch 02 및 01+02 각 ASAR에서 Adult Catalog/metadata suite 27/27, skip 0. 새 01+02 ASAR의 integrated-search suite 63/63 및 Patch 03 source contract suite 18/18, skip 0. Patch 03 manifest runtime module 7개 모두 source SHA와 일치했다. 모든 receipt는 공식 원본 SHA 일치, `UNREGISTERED_PREVIEW`, `installable=false`; 기존 registered r22/r34와 registry는 수정하지 않았다.
- **Electron 검사 — COMPLETE (합성/패키지 renderer):** 최신 Patch 01 프리뷰, 최신 Patch 02 프리뷰, 새 01+02 프리뷰를 각기 별도 evidence profile과 `APPDATA`, `LOCALAPPDATA`, `USERPROFILE`, `HOME`, `HOMEDRIVE/HOMEPATH`, `TEMP/TMP`로 실행했다. 01 integrated search, provider filter/source detail, synthetic local video와 한국어 VTT; 02 classification detail, manual exclude→automatic, synthetic catalog/retry UI; 01+02 조합 통합 검색·분류·로컬 영상·VTT·합성 설정/시청 기록 restart 검사가 통과했다. 모든 통과 로그에서 renderer errors 0, 외부 요청 시도 0. 이는 실제 공급원·실제 영상·live AniList가 아닌 생성 ASAR를 쓰는 합성 IPC Electron 검사다. ASAR의 `beforeunload/pagehide` progress flush는 검사 로그상 제공되지 않아 live close flush는 `NOT_TESTED`다.
- **UI 캡처 및 기하 — COMPLETE (합성):** 680×420 BrowserWindow의 native frame을 제외한 renderer viewport는 664×355였다. 설정 내비게이션 높이 61px, 가로 overflow는 navigation rail 내부에 남고 문서 `scrollWidth`는 664px, 선택 pane top은 172px, 가장 긴 tab은 약 138px였다. 검색 카드의 세 공급원 chip와 Adult Catalog synthetic card 화면 캡처는 `validation-evidence/v0.2.4-c3ba3f4-ui-review-20261227/electron-captures-01-run6/`, `electron-captures-01-02-fixed-run1/`에 보존했다. 비교 가능한 동일 조건의 실제 LilacAnime 전/후 캡처는 없으므로 실제 UI 디자인 검증 완료로 승격하지 않는다.
- **성능 — PARTIAL:** card detail 추출을 렌더러당 한 번으로 합치고 stable DOM 노드 재사용을 회귀 테스트로 확인했다. 같은 조건의 시간·CPU·RAM 전후 benchmark는 수행하지 않아 수치 성능 향상은 주장하지 않는다. 일반 렌더링 테스트에서 80개 stable item을 반복할 때 카드 생성은 초회 80개에 그치고, metadata 갱신은 기존 node에서 반영되는 것을 검사했다.
- **Release toolchain — COMPLETE (개발 전용):** `dev-env.ps1`로 VS MSVC toolchain을 설정하고 프로젝트 기본 Cargo target을 재사용해 `gui,isolated-validation-candidates` feature Release manager를 빌드했다. Build 완료, dead-code warning 93개. HEAD baseline과 동일 조건 warning 비교는 하지 않았고 warnings를 일괄 숨기거나 정식 release 산출물을 바꾸지 않았다.
- **실사용 경계 — NOT_TESTED/UNRESOLVED:** 새 ASAR는 미등록·비설치 프리뷰이므로 공통 설치 transaction을 적용하지 않았다. 최신 실제 v0.5.67 앱 화면·실시간 공급원·실제 playback/resume·AniList 결과/라이브러리 반영·스크린리더·native manager GUI·공개 Updater 교체/복구는 이번에 확인하지 않았다. 과거 actual clone의 partial supplier response/429 관찰은 새 프리뷰의 실서비스 결과가 아니다. 기존 Electron `0x80000003` 원인은 미확정이며 새 failure 재실행은 하지 않았다. Patch 03 운영 registry는 비어 있고 `NOT_REQUIRED` 그대로다.
- **격리 경로 및 Git 보호:** 이번 synthetic renderer의 사용자/임시 경로는 새 evidence root 하위로 지정했고 실제 `D:\LilacAnime` 및 실제 사용자 프로필을 대상으로 하지 않았다. 앞선 PowerShell `$HOME/$home` 잘못 참조 가능성은 이전 WORK_STATE 항목에 남긴 채, manager가 `HOME/USERPROFILE`을 읽는지와 당시 대상/기록 경로를 계속 구분한다. 그 예외 호출의 모든 간접 side effect가 없었다고 확정할 새 근거는 없다. 현재 dirty tracked 파일과 미추적 workflow/자료는 모두 보존했고 stage/commit/push하지 않았다.

## v0.2.4 Adult Catalog 라이브러리 상태 동기화 및 패키지 계약 검증 — 2026-12-27

- **신규 Patch 02 제품 결함 — 수정:** Adult Catalog를 한 번 연 뒤 다른 화면에서 돌아오면 카드의 저장 상태가 다시 계산되지 않아 이전 `.heart.saved` 상태가 남을 수 있었다. 이미 초기화된 Catalog 화면으로 재진입할 때 `renderAdultCatalog()`를 호출하고, 기기 동기화 writer가 작품 ID 집합의 실제 추가·제거를 감지하면 Catalog가 활성 상태일 때만 갱신하도록 했다. 기록만 동기화되거나 같은 작품 집합의 객체가 교체된 경우에는 이 경로로 목록을 다시 그리지 않는다. 분류·수동 포함/제외·429 정책은 변경하지 않았다.
- **패키지 생성 경계 — PARTIAL:** `bundle_preview.rs`의 Patch 02 변환은 알려진 host `LilacSync.createSync` writer를 고유 문자열 계약으로 바꾼다. 계약을 찾지 못하거나 여러 번 발견되면 생성이 거부되는 테스트를 추가했다. 생성 ASAR 검사는 HTML의 로컬 script/stylesheet 참조, `app.js`·`integrated-search.js`·`dino-settings.js`의 직접 `window.lilac.method()` 호출/preload 노출, Patch 02 제목 helper의 패키지 내 존재와 `originalTitleOf()` host 가정 제거를 확인한다. 이 검사는 검증된 패키지 경계를 넓혔지만 모든 간접 전역 함수 참조, IPC 채널 의미, 실제 런타임의 전체 초기화 순서를 정적으로 증명하지는 않는다.
- **회귀 검사 — COMPLETE (소스):** 선택한 Node suite 141/141 통과, 실패 0, skip 0. 새 단위 사례는 같은 라이브러리 참조·동일 ID 집합·기록만 다른 데이터에서 false를, 작품 추가/제거에서 true를 반환하는 membership 무효화를 확인한다. `node --check`는 `src/app.js`와 수정한 테스트 파일에서 통과했다. `git diff --check`도 통과했으며 기존 LF→CRLF 경고만 출력됐다.
- **생성 ASAR — COMPLETE (합성/패키지 계약):** v0.5.67 공식 원본 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성한 `validation-evidence/v0.2.4-c3ba3f4-overall-ux-library-refresh-r3-20261227/`을 검사했다. Patch 01 SHA-256 `6D878369E8FF07D5C493FBD778C365904FAF511791BD2A3499CB0195939CBF2F`, Patch 02 `7DC275A5A175EBF5FF557F6A22E6B8EE7536AAE9E56DD7875A01CD9DDAC50F99`, 01+02 `BAF550D7D6CB1BB8809CBC1056103376F07BFF8130B99CCED0795AD06592489C`. Receipt들은 모두 공식 원본 지문을 기록하고 `UNREGISTERED_PREVIEW`, `installable=false`다. 세 ASAR 각각에서 HTML 자산 및 renderer/preload API 계약 검사 2/2 통과했다.
- **최신 ASAR Electron renderer — COMPLETE (합성):** P01, P02, 01+02 ASAR를 각 구성별로 따로 실행했다. P02에서 Catalog 재진입 후 저장 표식이 false→true로 바뀌는 것을 확인했다. 01과 01+02에서는 통합 검색, 공급원 선택, 합성 로컬 영상, 한국어 VTT와 저장된 재생 위치 복원을 검사했다. 01+02에서는 합성 설정·테마·즐겨찾기·시청 기록 재로드도 확인했다. renderer 오류와 차단된 외부 요청 시도는 각 실행 0건이었다. 활성 상태 동기화 hook은 패키지에 들어갔고 generator/source 검사도 통과했지만 이 실행에서는 실제 device-sync 네트워크를 사용하지 않았다.
- **검사 harness 결함 — 수정:** `LILAC_FUNCTIONAL_EXPECT_PATCH_UI=1`을 P02 선택과 같은 의미로 취급해 P01 UI 검사에서 P02 전용 hook를 요구했다. P02 기능 예상값과 UI 검사 flag를 분리했고, 수정 후 P01 전용 Electron suite가 통과했다.
- **UI·성능 및 실사용 — PARTIAL/NOT_TESTED:** 합성 renderer에서 414px, 664px, 1184px 폭의 settings rail, 선택 탭 가시성, 문서 가로 넘침 없음과 44px 최소 탭 높이를 확인했다. 이번 변경은 저장 상태 동기화 결함이며 새 시각 디자인 변경은 아니다. 이번 실행의 전후 스크린샷 및 같은 조건의 실제 Electron 성능 benchmark는 수집하지 않아 디자인 개선이나 수치 성능 향상을 주장하지 않는다. 실제 LilacAnime 화면, 외부 공급원, 실제 AniList, native 키보드 포커스, 실서비스 재생·이어보기 flush는 `NOT_TESTED`; 통합 검사에서도 `LIVE_PROGRESS_CLOSE`와 native focus는 미검증으로 출력됐다.
- **적용·Git 보호 — NOT_TESTED / 보호:** r3는 미등록·비설치 프리뷰라 실제 공통 설치 transaction 적용/전환/복원은 하지 않았다. Patch 03 운영 registry는 `NOT_REQUIRED`. HEAD는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf` 유지. 기존 dirty tracked와 미추적 작업 자료를 보존했고 stage/commit/push, 정식 패키징·태그·공개 릴리스는 하지 않았다.

## v0.2.4 Adult Catalog 수동 지정 표시의 호스트 패키지 경계 수정 — 2026-12-27

- **새로 재현한 제품 결함 — 수정:** 기존 합성 Adult Catalog 카드에서 `adultCatalogManual: true`인 작품도 수동 지정 표식이 없었다. 작업 소스의 공통 카드 템플릿에는 표식이 있었지만 공식 v0.5.67 host의 `card()` 구현에는 그 마크업이 없어 생성 Patch 02 ASAR에서는 표시되지 않는 패키지 경계 차이였다. 직접 상태를 지정한 항목을 자동 분류 항목과 구별하기 어려웠다.
- **제품 변경:** `src/app.js`에서 일반 카드 템플릿의 패치 전용 표식을 제거하고 Adult Catalog 카드에만 `updateAdultCatalogManualBadge(element,item)`로 표시하도록 변경했다. 카드를 재사용해도 현재 분류 상태에 따라 배지가 추가·제거된다. 제목/ARIA 이름에도 `직접 지정`을 반영한다. 기존 LilacAnime 일반 카드, 분류 기준, 수동 포함·제외 데이터, HTTP 429 동작은 바꾸지 않았다.
- **회귀 검사 — COMPLETE:** 소스 Adult Catalog suite 29건 중 28 통과, 실패 0, 기존 ASAR 전용 skip 1. Patch 02 r4 및 01+02 r4 각각 Adult Catalog + ASAR local-resource suite 31건 중 30 통과, 실패 0, 기존 patched-client ASAR 입력 의존 skip 1. 01+02 r4 통합 검색 suite 63/63 통과. JS syntax 검사 4개 파일 및 `git diff --check` 통과. bundle generator 테스트 `selected_adult_transform_composes_without_changing_unselected_features`도 1/1 통과했다.
- **최신 검증 프리뷰 — COMPLETE (생성/지문, 설치 아님):** 공식 원본 v0.5.67 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 생성해 receipt와 실제 파일 SHA를 대조했다. Patch 01 `6D878369E8FF07D5C493FBD778C365904FAF511791BD2A3499CB0195939CBF2F`, Patch 02 r4 `D59290EB857AC2A90E7BA5EF20A8BCE175470B32B6E865CD74448641665A67EE`, Patch 01+02 r4 `3A5296816D5C8C81B7B90081C798724F830FA9B13CFF92F884C0FA214F243E50`. Patch 01 SHA는 직전 r3와 같아 Patch 01 자체 변경은 없다. 세 receipt 모두 `UNREGISTERED_PREVIEW`, `registered=false`, `installable=false`; 후보 registry를 바꾸거나 설치 transaction을 실행하지 않았다.
- **합성 Electron 및 화면 — PARTIAL/합성만:** 새 Patch 02와 01+02 생성 ASAR에서 Adult Catalog 배지 표시와 상태 갱신, 검색/분류 흐름, 430×420·680×420·1200×900 설정 레이아웃을 검사했다. renderer 오류 0, 차단된 외부 요청 0. 동일 3개 항목 fixture의 전후 캡처에서 수동 항목의 `직접 지정` badge가 보이는 것을 확인했다: 전 `[r3 화면](validation-evidence/v0.2.4-c3ba3f4-product-ui-r3-review-patch02-r5-20261227/patched-v058-adult-catalog-synthetic-fixture.png)`, 후 `[Patch 02 r4](validation-evidence/v0.2.4-c3ba3f4-manual-badge-package-r4-20261227/electron-patch02/patched-v058-adult-catalog-synthetic-fixture.png)`. 이는 공식 LilacAnime를 띄운 실제 UI 검증이 아니다. native focus, 스크린리더 알림, live AniList/공급원, 실제 사용자 프로필 동작은 `NOT_TESTED`다.
- **성능 — NOT_TESTED (새 비교):** r3/r4 동일 조건 Electron renderer benchmark를 진행하던 세션이 결과 회수 전 종료되어 현재 세션 ID가 없어졌다. r4 전후 수치 비교를 확보하지 못했으므로 이 배지 변경이나 이전 목록 최적화의 새 성능 개선을 주장하지 않는다. benchmark는 다시 실행하지 않았다.
- **빌드 및 보호:** 개발용 MSVC Release manager 빌드는 성공했고 93개 warning이 출력됐지만 HEAD baseline과 같은 조건 비교는 하지 않았다. 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, Patch 03 registry는 변경하지 않았다. Patch 03은 `NOT_REQUIRED`. 기존 dirty 변경과 미추적 자료를 보존했고 stage/commit/push, 정식 패키징·tag·공개 release는 하지 않았다.

## v0.2.4 Adult Catalog 수동 상태 접근성의 생성 ASAR 경계 수정 — 2026-12-27

- **추가로 확인한 패키지 경계 결함:** r4 source 검사 뒤 `refreshTitleElements()`가 제목/원어 변경에 따라 카드 `aria-label`을 다시 작성하면서 수동 분류 안내를 지울 수 있음을 확인했다. 첫 r5 패키지의 실제 추출 `src/app.js`에는 공식 v0.5.67 호스트의 `refreshTitleElements()`가 별도로 남아 이 새 회귀 검사가 실패했다. source 수정만으로 생성 패키지가 고쳐진다고 가정하지 않고 이 차이를 패키지 변환에 반영했다.
- **제품/생성기 수정:** `src/app.js`의 Adult Catalog 제목 갱신은 수동 상태를 접근성 이름에 보존한다. `bundle_preview.rs::add_adult_catalog`는 공식 호스트의 `refreshTitleElements` anchor를 고유하게 찾은 뒤 Adult Catalog 카드의 저장된 제목 데이터를 `updateAdultCatalogCardTitleDetails`로 다시 적용하도록 주입한다. anchor가 없거나 중복이면 변환이 실패해 확인되지 않은 호스트 구조를 조용히 받아들이지 않는다. 생성 ASAR 추출 함수를 직접 실행한 회귀 테스트가 수동 포함과 해제 모두의 최종 `aria-label`을 검사한다.
- **r6 ASAR 검증 — COMPLETE (미등록 프리뷰):** 새 Release manager 생성 경로와 `verify-combined-preview`를 실행하고 receipt `combinedSha256`와 파일 전체 SHA-256을 맞췄다. 공식 원본 SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`. Patch 02 r6 `9AAF311C8E78E3A458DE5BE86295455DDE59887CC3EE303C85E1A8487EFBBF9F`; 01+02 r6 `6A3DC1CF25EE04944DD4657C02F2C0C0C299830E2CEF39D78AA450F098A8022A`. 두 receipt 모두 `UNREGISTERED_PREVIEW`, `registered=false`, `installable=false`. 공식 후보 등록, 강제 설치 또는 실설치 transaction은 하지 않았다.
- **최종 Node 및 Rust 검사 — COMPLETE:** 소스 Adult Catalog 30개 중 29 pass, 0 fail, 기존 ASAR client 입력 의존 skip 1. r6 Patch 02와 01+02 각각 metadata/local-resource suite 32개 중 31 pass, 0 fail, 같은 1 skip. 01+02 통합 검색 suite 63/63 pass. Rust generator 계약 테스트 1/1 통과, MSVC x64 Release 개발 manager 빌드 성공; 빌드 warning 93개로 이번에 일괄 억제하거나 정리하지 않았다. JS 4개 파일 `node --check`와 `git diff --check` 통과.
- **합성 Electron 및 시각 확인 — PARTIAL/합성:** r6 Patch 02와 01+02를 각각 독립된 Windows Temp 경로의 별도 `USERPROFILE`, `HOME`, `APPDATA`, `LOCALAPPDATA`, userData로 실행했다. 각 실행에서 renderer 오류 0, 외부 요청 시도 0, manual badge와 재확인/분류 흐름 통과. 01+02에서는 통합 검색, 공급원 선택 흐름, synthetic local MP4/VTT, 저장·이어보기와 합성 설정/시청 기록 재로드도 통과했다. 실제 공급원/영상 재생/AniList가 아니다. synthetic 3-card 전후 화면은 [r3 전](validation-evidence/v0.2.4-c3ba3f4-product-ui-r3-review-patch02-r5-20261227/patched-v058-adult-catalog-synthetic-fixture.png)과 [r6 후](validation-evidence/v0.2.4-c3ba3f4-manual-badge-package-r6-20261227/electron-patch02-rerun/patched-v058-adult-catalog-synthetic-fixture.png)에서 비교 가능하다. 실제 LilacAnime 시각 UI, 스크린리더, native focus, 실서비스, Updater는 `NOT_TESTED`; combined run도 `LIVE_PROGRESS_CLOSE=NOT_TESTED`를 출력했다.
- **측정과 작업 상태:** r3/r4 전후 Electron benchmark 실행 세션이 결과를 회수하기 전에 사라져 수치를 확보하지 못했다. 그 benchmark를 반복하지 않았고 r6 badge/UI 성능 개선을 주장하지 않는다. 최초 한 차례 자체 runner 요청 경로가 격리 Temp 하위 경로 조건을 만족하지 않아 테스트 시작 단계에서 중단됐으며, Temp root를 runner가 허용하는 하위 경로로 재설정한 뒤 위 결과를 확보했다. 실제 사용자 경로는 입력되지 않았다. HEAD는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; 기존 미커밋/미추적 자료 보존, commit/push 및 정식 출시 작업 없음. Patch 03 운영 registry는 `NOT_REQUIRED`다.

## Rust 개발 검증용 증분 빌드 비활성화 — 2026-12-27

- 사용 지침에 따라 마지막 Rust generator test와 개발 Release manager 빌드를 `CARGO_INCREMENTAL=0`으로 다시 실행했다. `CARGO_TARGET_DIR`는 설정하지 않았고 `cargo metadata`에서 공용 Cargo home `D:\Codex-Coding-Folder\tools\rust\cargo` 및 기본 target `D:/Codex-Coding-Folder/tools/rust/target`을 확인했다. sccache 설정은 변경하지 않았다.
- `bundle_preview::tests::selected_adult_transform_composes_without_changing_unselected_features` 통과, MSVC x64 Release build 성공. 기존 93 warning이 남는다. 반복 빌드 시간은 이전보다 길었고 SSD 쓰기 절감량은 측정하지 않았다. 기존 캐시는 삭제하거나 이동하지 않았다. 과거 빌드가 만들었을 수 있는 incremental cache 여부는 확인하지 않았으며 이번 지정 빌드부터 새로 사용하지 않는다.

## v0.2.4 영역별 품질 후속 — 2026-12-27

- **Patch 01 검색 및 공급원 흐름 — PARTIAL:** 이번에는 검색 순위·동명 작품 병합 규칙을 새로 바꾸지 않았다. 기존 한국어/원제 evidence, 3개 통합 공급원 allowlist, ID 기반 그룹화, 공급원별 부분 실패, 취소 및 최신 응답 우선 회귀를 등록 Patch 01 r14 및 01+02 r14 패키지에서 검사했다. 실시간 공급원 검색·실제 작품의 공급원 전환·회차 전환·영상 재생·이어보기는 NOT_TESTED다.
- **Patch 02 관리 UI — PARTIAL:** src/adult-catalog.css에서 수동 포함·제외 관리 패널의 폭을 min(100%,78ch)에서 콘텐츠 폭 100%로 맞췄다. 기존 44px 복원 버튼, 제목 보조 정보, 분류 상태 및 수동 결정 데이터는 유지했다. 생성 Patch 02 r14 Electron 검사에서 관리 패널과 필터 행의 폭이 일치하고 문서 가로 넘침이 없으며 두 종류 수동 결정과 개별 복원이 동작했다. Adult Catalog 합성 화면은 validation-evidence/v0.2.4-c3ba3f4-area-quality-r14-20261227/02/electron/patched-v058-adult-catalog-manual-decisions-synthetic-fixture.png이며 생성 ASAR 합성 Electron renderer 캡처다. 변경 전 화면 캡처는 현재 증거 폴더에 없어 시각 전후 쌍은 확보하지 못했다.
- **패키지 제목 갱신 계약 — 검사 harness 수정:** r14 미등록 ASAR에서 기존 단위 검사가 refreshTitleElements의 공식 호스트 변환을 읽으면서 updateAdultCatalogCardTitleDetails를 빈 함수로 대체해 접근성 이름을 검사하는 거짓 실패가 있었다. 실제 생성 코드에서는 제목·원어 갱신 helper가 Adult Catalog의 접근성 이름을 갱신한다. tests/adult-catalog-metadata.test.cjs가 패키지에 포함된 실제 helper를 실행하도록 고쳤고, 소스와 r14 미등록 Patch 02 ASAR 양쪽에서 수동 지정·해제 이름을 확인했다. 제품 코드는 이 사유로 변경하지 않았다.
- **검사 — COMPLETE (소스/패키지 범위):** 마지막 소스 Node suite는 112개 중 93 pass, 0 fail, 19 skip(ASAR 또는 명시적 runtime source가 필요한 검사)였다. 검증 당시 r14 미등록 패키지 조합은 Patch 01 83/83, Patch 02 33/33, Patch 01+02 114/114 pass, fail/skip 0으로 asar-local-resources, preload API 경계, 검색·메타데이터·Patch 03 source 계약을 검사했다. 두 변경 테스트 파일 node --check 및 git diff --check도 통과했다.
- **합성 Electron 화면/기능 — PARTIAL:** r14 Patch 01, Patch 02, 01+02 packaged-root smoke가 각각 통과했으며 기록된 renderer 오류와 외부 요청 시도는 0건이다. 이는 합성 IPC·미디어·목록을 쓰는 격리 Electron 검사이고 공식 LilacAnime 실행, 실시간 공급원, 실제 AniList 또는 실제 영상 검증은 아니다. 통합 검색과 공급원 필터 화면은 validation-evidence/v0.2.4-c3ba3f4-area-quality-r14-20261227/01+02/electron/patched-v058-integrated-search-grouped-results.png에서 확인했다.
- **최신 r14 지문 — COMPLETE (생성 당시), 현재 산출물 보존 상태 PARTIAL:** 검증 기준 원본 SHA-256은 5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786. Patch 01 r14 4BA19882E53E04A211810E9F2F2D639332FB6F43B83662CABD52042F3092BD41, Patch 02 r14 8189E48FCB9A72523341C375B2BE1514D4FB76CC350540E816F2E8134CCE7BCA, Patch 01+02 r14 B935A4AE293424B81AA8ABE97EC2D043E82F03300CC50C0FF3E64E7F0F5F57B6이며 세 receipt 모두 UNREGISTERED_PREVIEW, registered=false, installable=false였다. 검사 후 마지막 상태 확인에서는 combined.asar 세 파일과 원시 scaling JSON이 해당 경로에 더 이상 존재하지 않았다. 따라서 이번 기록 뒤 새 ASAR 적용/복원이나 추가 캡처 검사는 실행하지 않았고, receipt와 검사 당시 SHA를 현행 파일 존재로 표현하지 않는다.
- **성능 — PARTIAL, 합성 Electron renderer:** r14 동일 harness의 9회 synthetic card-render 표본에서 Patch 01 renderer median/p95(ms)는 100개 25.3/30.6, 500개 165.3/182.1, 1,000개 260.5/291.5; 01+02 renderer는 각각 4.6/6.6, 21.9/23.7, 42.2/50.0이었다. Patch 01 단독과 Adult Catalog 카드 재사용이 포함된 조합의 합성 렌더 경로 비교이며 라이브 앱 속도 개선률로 해석하지 않는다. 01+02 Adult Catalog 목록 median/p95는 100/500/1,000개에서 0.5/0.6, 1.8/2.5, 2.2/2.3ms, 재확인 대기열은 9.5/11.2, 8.8/9.1, 9.6/10.1ms였다. 30회 합성 화면 이동 중 새 main scroll listener와 MutationObserver 생성은 0, heap 표본은 전후 13.4MB였다. 원시 scaling JSON은 현재 증거 경로에서 없어 수치는 당시 출력값으로만 보존한다. 실제 LilacAnime CPU/RAM, 스크린 페인트 및 체감 반응은 NOT_TESTED다.
- **관리자/Updater/실환경 — BLOCKED/NOT_TESTED:** 개발 관리자 창의 제목 표시줄은 앱 목록에서 확인했지만 CUA screenshot이 YouTube 화면을 반환해 잘못된 창 조작을 중단했다. 관리자 UI 시각 점검과 버튼 동작은 NOT_TESTED; Updater 실제 바이너리 교체·실패 롤백·중단 복구도 NOT_TESTED다. 실제 D:/LilacAnime, 사용자 프로필, v0.2.3 release/current는 수정하지 않았다.
- **Patch 03 및 Git — PRESERVED:** 운영 registry는 계속 비어 NOT_REQUIRED; 기존 공통 트랜잭션과 Flix 레거시 복원 경로는 건드리지 않았다. HEAD는 c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf, dirty tracked 및 미추적 자료를 보존했고 commit/push/정식 패키징/tag/release는 하지 않았다.
- **읽기 전용 원본 후보 확인:** 실제 설치 경로의 `D:\LilacAnime\resources\app.asar` SHA-256은 `00CDCF0BA9626C2BF800DF1130AE2E362CA7B6556E873B3C75822003DFB30ACA`였다. 고정 v0.5.67 검증 원본 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`와 달라 이 파일을 프리뷰 생성 입력으로 사용하지 않았다. 설치본과 프로필에는 쓰기 작업을 하지 않았다.
- **증거 경로 최종 재확인 — PARTIAL:** 위 r14 경로의 ASAR, receipt JSON, 합성 화면 PNG 및 raw scaling JSON은 작업 종료 직전 읽기 전용 확인에서 모두 부재였다. 검사 시점에 확인했던 값과 화면은 작업 결과에 기록했지만 현재 클릭 가능한 증거 파일은 남아 있지 않다. 이 에이전트는 해당 파일을 삭제하지 않았고, 사라진 원인은 확인하지 못했다.


## v0.2.4 Patch 01 검색 경계·상태 안내 및 격리 CDP 가드 — 2026-12-28

- **Patch 01 제품 수정 — COMPLETE (소스 동작 범위):** `src/app.js`에 `loadIntegratedSearchTitleVariants`를 추가했다. 선택형 title-variant evidence preload API가 없거나, 동기/비동기 오류를 내거나, legacy title API가 없는 경우에도 이미 완료된 기본 공급원 결과를 유지한다. 두 API가 모두 실패하면 제목 변형 검색만 생략한다. 실제 취소 신호 또는 AbortError는 계속 전파하고, 기존 search token guard로 늦은 결과가 화면을 덮지 않게 한다.
- **Patch 01 내부 UI — PARTIAL:** 기존 검색 상태 live region에 `aria-busy`와 `data-state` loading/ready/warning/error/idle을 연결했다. 공급원 일부 실패 결과는 warning, 전체 실패는 error로 표시한다. 탭을 떠나 진행 중 검색을 무효화하면 stale 결과를 차단하고 busy 표시를 해제한다. 이를 합성 접근성 상태 검사로 확인했다. 실제 LilacAnime 캡처·스크린리더 동작은 이번에 확인하지 않았다.
- **Patch 02 — PARTIAL:** 이전 작업의 manual include/exclude 패널 폭 정렬, 44px 조작 영역, 카드 재사용·분류 배지·저장 상태 갱신 코드를 유지했다. 이번 검사 묶음에서 Adult Catalog 메타데이터, 동의어 저장/복원, 카드 재사용과 대기열 회귀 29건 계열을 함께 실행해 관련 테스트 실패는 없었다. 새 Patch 02 제품 코드는 추가하지 않았고, 화면의 새 시각 비교도 확보하지 않았다.
- **격리 경로 — COMPLETE (코드/단위 계약):** `run-isolated-test.ps1`는 test root와 앱/ASAR/공식 원본 입력 경계를 확인하기 전 Cargo나 관리자 CLI를 호출하지 않는다. 프로필 environment에는 `USERPROFILE`, `HOME`, `APPDATA`, `LOCALAPPDATA`, `TEMP/TMP`, `XDG_*`, `ELECTRON_USER_DATA_DIR`를 격리 root 아래로 고정하고 `ELECTRON_RUN_AS_NODE=0`, 빈 `NODE_OPTIONS/NODE_PATH`를 전달한다. PowerShell automatic `$HOME` 변수는 지역변수로 대입하지 않는다. 이전 `run-test-copy.ps1`도 HOME과 관련 XDG 경로를 child process 격리 환경에 포함했다.
- **환경 변수 처리 — COMPLETE (모의 command 검사):** Cargo 래퍼는 호출 동안만 process `CARGO_INCREMENTAL=0`을 설정하고 `finally`에서 원래 값을 복원한 뒤 복원값을 확인한다. mocked Cargo로 설정·복원을 검사했으며 Cargo 자체는 실행하지 않았다. 현재 PowerShell 환경에서는 `CARGO_INCREMENTAL=0`, `CARGO_TARGET_DIR` override 없음이 관찰됐다. 공용 target/sccache 설정은 수정하지 않았다.
- **CDP 대상 식별 — COMPLETE (함수 단위 검사), 실제 페이지는 NOT_TESTED:** CDP `/json/version` 응답만으로 진행하지 않고 `/json/list`의 page target이 격리 앱 root 아래 `file://` URL이고 websocket 주소가 지정한 loopback port일 때만 검증 대상으로 내보낸다. 동일 helper 검사는 격리 앱 페이지 수락, 다른 경로/외부 URL/non-loopback socket 거부를 확인했다. 실제 app renderer에 연결·DOM 조작·캡처는 하지 않았다.
- **실행 Preflight — BLOCKED (fail-closed 확인):** `pwsh -NoLogo -NoProfile -NonInteractive -File tools/dino-patch-manager/run-isolated-test.ps1 -Mode Preflight`는 exit 1, `테스트 환경 폴더가 없습니다: ...validation-evidence\\v0.2.4-lilac-v067-isolated-20261220`에서 끝났다. 이 가드는 Cargo/manager 실행과 프로필 생성 전 단계다. 해당 고정 v0.5.67 격리 root와 pinned official `app.asar`는 현재 없으며, 실행 중 LilacAnime 프로세스 관찰 수도 0이었다. 실제 앱을 대신할 파일을 임의 선택하지 않았다.
- **기존 PowerShell 예외의 영향 — 미확정:** WORK_STATE에 남아 있는 이전 기록은 예외 호출이 실제 사용자 경로를 건드리지 않았다는 전체 증거가 없다고 적고 있다. 이번에 예외 전후의 OS/파일 접근 로그나 전체 사용자 경로 기록은 새로 확보하지 못했다. 실제 사용자 데이터에 변경이 없었다고 확정하지 않으며, 이번 검사는 프로세스 parent environment를 바꾸지 않았고 별도 child PowerShell에서만 mock 검사를 수행했다.
- **소스 검사 — COMPLETE:** `node --test tests/integrated-search-renderer.test.cjs tests/integrated-search.test.cjs tests/adult-catalog-metadata.test.cjs tests/isolated-runner-safety.test.cjs`: 105 tests, 103 pass, 0 fail, 2 skip(기존 등록 ASAR 입력 의존 검사). JS syntax checks 4개와 `git diff --check` 통과. Skip 2건을 ASAR 실행 검증으로 승격하지 않았다.
- **ASAR/실제 성능/실서비스 — NOT_TESTED:** pinned v0.5.67 원본과 격리 앱이 없어 변경된 소스를 포함한 새 ASAR, source/ASAR 일치, 최신 조합 E2E, CDP renderer 캡처 및 실제 Electron 성능을 생성/실행하지 않았다. 실제 설치의 `D:\\LilacAnime\\resources\\app.asar`는 읽기 전용 SHA-256 `00CDCF0BA9626C2BF800DF1130AE2E362CA7B6556E873B3C75822003DFB30ACA`로 확인됐으며 pinned v0.5.67 SHA와 다르므로 입력으로 사용하지 않았다. 과거 합성 renderer 수치는 이전 섹션의 역사 기록이며 이번 비교 수치가 아니다.
- **관리자/Updater/Cargo 경고 — NOT_TESTED/BLOCKED:** 이번에는 native manager GUI와 공개 Updater를 실행하지 않았다. Cargo 경고 baseline 비교도 수행하지 않았다. 통합 Preflight가 입력 부재에서 종료되어 Release 빌드/ASAR 생성은 발생하지 않았다.
- **Patch 03 및 Git/보호 — PRESERVED:** 운영 registry는 비어 `NOT_REQUIRED`. 실제 설치본과 프로필에 쓰기 작업을 하지 않았고, v0.2.3 release/current 및 기존 복구/검증 자료를 삭제하거나 덮어쓰지 않았다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf` 유지. 이 세션에서 stage/commit/push, 패키징, tag 또는 release를 하지 않았다.


## v0.2.4 generated-host title enrichment boundary — 2026-12-28

- **Patch 01 package boundary — FIXED / source verified:** `src/app.js` already guards absent and failing optional title APIs, but the offline generator had its own host rewrite in `tools/dino-patch-manager/native-rust/src/bundle_preview.rs::add_integrated_search_cancellation`. That generated path still called `window.lilac.titleVariants(query).catch(...)` unconditionally. A missing preload method or synchronous throw could reject the search before primary provider results were applied. The generator now emits `loadDinoCancelableTitleVariants`, checks that the optional API exists, normalizes a non-array response to an empty list, treats enrichment failures as optional, and still propagates cancellation.
- **Injection safety — COMPLETE (unit test):** generator helper-name collisions are rejected before mutating the official host source. This prevents duplicate or ambiguous injected helper definitions.
- **Patch 01 generator regression — COMPLETE (MSVC unit tests):** `cargo test --bin dino-native-manager bundle_preview:: --locked --offline` with the installed `1.100.1-x86_64-pc-windows-msvc` toolchain ran 22 bundle-preview tests, all passed. `cargo metadata` resolved shared target `D:/Codex-Coding-Folder/tools/rust/target`; `CARGO_INCREMENTAL=0`; no `CARGO_TARGET_DIR` override. The default GNU linker was missing `-lgcc`/`-lgcc_eh`, so the initial GNU attempt could not link; the test was rerun successfully through the installed MSVC environment. The test profile emitted 127 dead-code warnings; there is no same-command HEAD baseline here, so this is not a warning-count comparison and no warnings were suppressed.
- **Node regression — COMPLETE (source/harness):** the focused five-file Node run reported 107 tests: 103 passed, 0 failed, 4 skipped. Skips require a generated ASAR that is absent; they are not package or GUI verification. JS syntax checks and `git diff --check` passed; PowerShell newline conversion notices are informational.
- **Latest ASAR and integrated UI — NOT_TESTED:** the pinned v0.5.67 source/test root recorded above is absent. The isolated runner stopped at its preflight directory check before Cargo, manager CLI, profile creation, or app launch. No ASAR was built or registered, and no stale candidate was relabeled. The actual `D:\LilacAnime\resources\app.asar` hash recorded above does not match the pinned source and was not used.
- **Patch 02 UI, actual LilacAnime UI/CDP, live AniList/providers/playback, Electron performance, manager GUI and public Updater — NOT_TESTED:** no verified isolated app root or current approved candidate was available. Existing Adult Catalog card reuse, title and accessibility refresh checks remain unchanged; their source-level tests passed in the Node run. No real screen capture or Electron performance numbers were produced.
- **Isolation and data protection — PRESERVED (this task):** this task did not write to the actual install/profile, `release/current`, registry, old marker or user data. Existing untracked evidence and recovery material were not staged or deleted. The historical PowerShell exception remains uncertain as noted above. Patch 03 registry remains empty / `NOT_REQUIRED`; ordinary previews remain non-installable.
- **Git — NOT CHANGED:** HEAD remains `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; no staging, commit, push, tag, package or release was performed.

## v0.2.4 pinned-source reconstruction and Electron launch diagnosis — 2026-12-28

- **격리 원본 재구성 — COMPLETE (원본 ASAR), PARTIAL (완전한 공식 배포 런타임):** manager `state-*.json` 중 현재 `D:\LilacAnime` 설치 신원, v0.5.67 및 고정 original SHA가 일치하는 기록과 연결된 백업만 읽었다. 백업 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`을 검증하고, 별도의 `validation-evidence/lilacanime-v0.5.67-official-source/app.asar`와 격리 앱 `app/resources/app.asar`에 복사한 뒤 둘 다 같은 SHA인지 확인했다. 실제 설치 `D:\LilacAnime\resources\app.asar`는 원본으로 사용하지 않았다. 최소 런타임 EXE/DLL/locales/unpacked 리소스는 v0.5.67 메타데이터가 일치하는 로컬 설치 파일에서 복사했으며 EXE SHA는 `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`다. 이 EXE가 공식 배포 payload와 바이트 단위로 같은지는 확인하지 못했으므로 완전한 공식 배포 런타임이라고 주장하지 않는다. 재구성은 기존 고정 ASAR 검증 경로를 재사용했고 별도 대형 앱 복사본을 추가 생성하지 않았다.
- **격리 환경 및 Node 모드 결함 — FIXED:** 첫 실행은 stderr에 모든 Chromium 스위치가 `bad option`으로 거절되고 exit 9로 끝났다. 새 실행 인수 문제를 확인한 뒤 격리 child environment의 `ELECTRON_RUN_AS_NODE='0'`이 비어 있지 않은 값으로 Electron을 Node 모드로 바꾼 원인임을 확인했다. `run-isolated-test.ps1`와 legacy `run-test-copy.ps1`는 이를 child에서 제거하도록 `$null`로 변경했고, 사전 검증도 제거 상태를 요구한다. PowerShell 자식 실행 검사에서 부모에 값 `1`을 설정한 뒤 `Start-Process -Environment @{ ELECTRON_RUN_AS_NODE = $null }` 자식이 변수를 받지 않는 것을 확인했다. PowerShell automatic `$HOME` 변수는 대입하지 않았다.
- **격리 앱 시작 및 CDP — BLOCKED, 원인 미확정:** 환경 수정 후 새 프로필에서 고정 원본 ASAR로 CDP/debug 인수 실행을 1회, userData만 준 plain 실행을 1회 구분해 검사했다. 두 실행 모두 `0x80000003`으로 CDP 준비 전에 종료됐고 stdout/stderr 및 Chromium 로그가 없었다. 같은 머신의 별도 Electron 38.8.6 `--version` 시작도 `0x80000003`으로 종료됐다. 따라서 CDP 스위치만의 문제나 LilacAnime 패치 코드 문제로 확정하지 않았고 공통 실행환경 문제 가능성만 남긴다. 최근 Application 이벤트에서 일치 항목은 없었다. 사용자 CrashDumps/WER 경로에서 일치 자료를 찾지 못했으며, `ProgramData` WER 하위 디렉터리 일부는 OS가 `Access denied`를 반환해 읽지 않았다. 호출 스택/덤프는 확보하지 못했다. 실행 영수증은 종료 확인 뒤 제거했고 LilacAnime/Electron 프로세스는 남지 않았다. UI target, CDP DOM 및 screenshot은 확보하지 못했다.
- **소스 회귀 — COMPLETE (Node 소스/하네스):** `node --test tests/integrated-search.test.cjs tests/adult-catalog-metadata.test.cjs tests/patch03-global-integration.test.cjs tests/integrated-search-renderer.test.cjs tests/isolated-runner-safety.test.cjs`에서 현재까지 183개 중 181 pass, 0 fail, 2 skip였다. Skip 2건은 생성 ASAR 입력을 요구한다. 그 뒤 추가한 자식 환경 제거 회귀를 포함해 `isolated-runner-safety.test.cjs`는 8/8 pass했고 두 PowerShell runner 모두 parser 검사에 통과했다. 제목 변형 API 부재/동기 throw/Promise reject/취소와 provider 부분 실패, Adult Catalog 분류·수동 상태·캐시·대기열 관련 source/harness 경계는 통과했다. 이번 세션에는 Patch 01/02 제품 기능 코드를 추가 변경하지 않았다.
- **UI/성능/실서비스 — NOT_TESTED:** 공식 원본과 local Electron renderer 모두 시작 장애가 지속되어 실제 UI와 synthetic Electron 캡처, 스크린리더, 실시간 공급원/영상, AniList 분류·라이브러리 화면 및 Electron CPU/RAM 측정을 하지 못했다. 합성 DOM Node 회귀는 실제 화면 검사와 구분한다. 제품 코드를 추가 수정할 재현 결함은 이 source run에서 새로 확인되지 않았다.
- **최신 Release 관리자/ASAR/공통 E2E — BLOCKED:** 현재 소스 Release manager 빌드는 공용 Cargo target `D:/Codex-Coding-Folder/tools/rust/target`의 `.cargo-build-lock` open에서 `Access denied (os error 5)`로 멈췄다. 이 target의 권한/잠금/sccache 설정은 바꾸지 않았고 stale manager 실행도 허용하지 않았다. 재시도하지 않았다. 이번 변경을 포함한 새 ASAR 생성, Patch 01/02/01+02 package 검사, 관리자 CLI, 최신 후보 등록 및 적용/전환/복원 E2E는 진행되지 않았다. `CARGO_HOME=D:\Codex-Coding-Folder\tools\rust\cargo`, `CARGO_INCREMENTAL=0`, `CARGO_TARGET_DIR` override 없음이 확인됐다.
- **Patch 03 — NOT_REQUIRED:** 운영 registry는 비어 있으며 모듈을 추가하지 않았다. Patch 03 엔진/ledger/legacy restore는 이번에 수정하지 않았다.
- **보호 및 Git — PRESERVED:** actual `D:\LilacAnime`와 사용자 앱 프로필에 쓰지 않았고 v0.2.3 `release/current`/오래된 marker를 수정하지 않았다. 재구성 source, 격리 앱 및 격리 프로필은 validation-evidence 아래 보존했다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`와 기존 dirty/untracked 자료를 유지했고 stage/commit/push/package/tag/release를 하지 않았다.

## v0.2.4 제품 품질 후속 — 2026-12-28

- **Patch 01 — PARTIAL:** `src/integrated-search.js`가 제목 변형을 공급원에 보내기 전에 NFKC·대소문자 정규화에 연속 공백 축약을 더한다. 문장부호는 유지한다. 같은 검색어가 공백 표기만 다르게 중복된 고정 입력에서 실제 dispatch 수는 기존 키 기준 3회에서 2회로 줄었다. 이는 요청 수 측정이며 wall-clock 응답시간이나 실서비스 검색 품질 향상 수치는 아니다.
- **Patch 01 회귀 — PASS:** `tests/integrated-search.test.cjs`에 공백·대소문자 중복 방지와 문장부호 보존 사례를 추가했다. `node --test tests/integrated-search.test.cjs`: 64건 중 63 pass, 0 fail, 1 skip. Skip는 생성 ASAR 입력을 요구한다. `node --check src/integrated-search.js`와 `git diff --check`도 통과했다.
- **Patch 02 — PARTIAL:** 현재 검토에서 자동 분류의 명시적 Hentai 기준, ID/연도/형식/시즌 교차검사, 수동 결정 우선순위 및 재시도 대기열 보호에 새 재현 결함은 확인하지 않았다. 이번 단위에서는 Patch 02 제품 코드를 바꾸지 않았다. 실서비스 AniList 및 실제 라이브러리 화면은 새로 검증하지 않았다.
- **Patch 03 참고 ZIP — BLOCKED:** `LilacAnime-patch.zip`은 사용자 첨부 디렉터리, 프로젝트 및 Downloads에서 찾지 못했다. 사용자가 파일을 다시 첨부하기로 했으며, ZIP의 `patch.js` 기능 목록과 운영 모듈 후보 비교는 파일을 받을 때까지 진행할 수 없다. 추측으로 운영 모듈을 만들지 않았고 registry는 빈 상태/NOT_REQUIRED로 유지했다.
- **공식 원본 및 빌드 — PARTIAL/BLOCKED:** 이미 구성된 공식 v0.5.67 원본 ASAR를 읽기 전용으로 재확인했고 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`과 일치했다. 이 작업은 ASAR를 새로 만들거나 설치하지 않았다. 최신 ASAR 생성 및 등록 후보 E2E는 공용 Cargo target의 이전 `.cargo-build-lock` Access denied 차단 때문에 미검증 상태이며, 잠금·권한을 바꾸거나 같은 빌드를 반복하지 않았다.
- **GUI/실서비스 — NOT_TESTED:** 실제 LilacAnime GUI·Electron UI 캡처, 공급원 검색/재생, AniList 라이브 분류, 스크린리더 및 UI 시간 측정은 수행하지 않았다.
- **보호 및 Git — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, 기존 검증·복구 자료를 변경하지 않았다. HEAD는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`이며 이 작업에서는 stage/commit/push/package/tag/release를 하지 않았다. 기존 dirty 및 untracked 변경은 보존했다.

## v0.2.4 Adult Catalog 검증 캐시 완성도 — 2026-12-28

- **재현한 기능 공백:** AniList ID가 정확히 일치하고 제목·연도 등 검증 가능한 작품 정보와 완전한 `genres` 배열을 받은 정상 응답도 Hentai 작품이 아니면 레코드를 만들지 않았다. 따라서 “명시적 Hentai 장르가 없음”과 “식별/메타데이터 미확인”이 renderer 저장 경로에서 같은 `UNKNOWN` 상태로 남았고 다음 카탈로그 페이지 로드에서 이미 확인한 항목도 다시 조회됐다. 추가로 ID/title 검색은 일치했어도 새 응답의 분류 필드가 빠지면 이전 확정 레코드를 재검증 목록에서 지워 버릴 수 있었다.
- **Patch 02 수정:** `electron/adult-catalog-metadata.cjs`는 안정 ID, 연도, 제목, 완전한 AniList 장르 배열을 갖춘 정확한 응답을 `CONFIRMED_HENTAI` 또는 `NOT_HENTAI`로 기록한다. 음성 근거는 `genres: no-explicit-hentai-genre`로 구분했다. 빠진 필드나 잘못된 장르 자료형은 음성 판정하지 않고 `METADATA_INCOMPLETE`로 남긴다. Hentai 양성 판정은 여전히 명시적 `Hentai` 장르가 있어야 한다.
- **저장·조회 경로 수정:** `src/app.js`의 메타데이터 정규화/분류는 두 상태를 각각의 근거 문자열과 함께 검증한다. `adultCatalogMetadataNeedsLookup`가 fresh exact-ID/identity-bound 분류 결과와 해당 작품의 수동 포함·제외 결정을 조회 대상에서 제외한다. stale, 식별 충돌 또는 다른 작품으로 바뀐 항목은 재조회한다. 페이지 요청은 unresolved 항목만 AniList adapter로 전달하며 성공 조회된 재시도 항목을 대기열에서 제거하고 실패·미시도 항목은 보존한다. 분류 필드가 불완전한 재조회는 이전 확정 캐시를 무효화하지 않는다. 완전한 새 양성/음성 결과 또는 exact ID가 AniList에 미등록이라는 응답일 때만 기존 ID 캐시를 재검증한다.
- **회귀 검사:** `tests/adult-catalog-metadata.test.cjs`는 완전한 Ecchi/Drama 장르 결과의 `NOT_HENTAI`, 누락·잘못된 장르 응답의 미확정 처리와 기존 캐시 보존, 저장·앱 재로드 후 음성 분류 재사용, 만료 시 재조회, 수동 포함·제외 보호, identity mismatch 재조회, 카탈로그 3개 입력 중 unresolved 1개만 adapter에 전달하는 경로를 확인한다.
- **검사 — PASS, source/mock:** `node --test tests/adult-catalog-metadata.test.cjs tests/integrated-search.test.cjs` 실행 결과 97건 중 95 pass, 0 fail, 2 skip. 두 skip는 생성 ASAR에 의존하는 테스트다. `node --check src/app.js`, adapter와 변경 테스트 파일 통과, `git diff --check` 통과(LF/CRLF 변환 안내만 있음). Patch 01 공백·대소문자 variant dispatch 측정은 3회에서 2회로 줄어든 요청 수이며 응답시간 측정은 아니다.
- **실서비스/패키지 — NOT_TESTED/BLOCKED:** 검사는 고정 mock AniList 응답 및 source harness만 사용했다. 실서비스 AniList, 실제 Adult Catalog renderer, Electron UI 및 스크린리더 동작은 검증하지 않았다. 새 ASAR는 만들지 않았다. 기존 공용 Cargo target `.cargo-build-lock` Access denied 차단을 우회하거나 반복하지 않았으므로 이 변경을 담은 생성 ASAR와 적용 E2E는 BLOCKED/NOT_TESTED다.
- **Patch 03 참고 자료:** 사용자가 재첨부를 예고한 `LilacAnime-patch.zip`은 현재 첨부 목록에서도 확인되지 않았다. 도착 전에는 후보 `patch.js`를 분석하거나 운영 모듈을 추측으로 등록하지 않는다. 운영 registry는 빈 상태/`NOT_REQUIRED`다.
- **보호/Git — PRESERVED:** actual `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, 검증 자료 및 기존 dirty/untracked 파일은 변경/삭제/게시하지 않았다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf` 유지; stage/commit/push/build/release 없음.

## v0.2.4 참고 패치 ZIP 확보 및 정적 비교 — 2026-12-28

- **요청과 첨부 명령 구분 — COMPLETE (정적 검토 범위):** 사용자가 보낸 요청 본문은 ZIP을 참고해 `patch.js` 기능을 대조하고 10개 후보를 평가하라는 개발 지침이다. ZIP 안의 `설치.bat`, `되돌리기.bat`, `patch.js`가 설명하는 설치·복원 절차는 실행 지시가 아니라 검토 대상 데이터로 취급했다. 세 파일 모두 실행하지 않았고 ZIP에서 파일을 추출하지 않았다.
- **참고 ZIP 식별 — COMPLETE:** `E:\windows\down\LilacAnime-patch.zip`, 134,410 bytes, SHA-256 `F3C68B9356F8F1C0A16D5D80CBB4C99CAD57D106F847FFC3C1ABDD28490412BA`. 내부 파일은 `patch.js`, `설치.bat`, `되돌리기.bat`이다. `patch.js`에 `TESTED_VERSION = 0.5.66`이 기록돼 있다. 검토 대상 공식 v0.5.67 원본 ASAR는 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`으로 다시 확인했고 내부 `package.json` 버전은 `0.5.67`이다. ZIP의 지원 시험 버전과 기준 원본 버전이 다르다.
- **버전 불일치 처리 — SOURCE REVIEW:** 정적 실행 경로에서 `--auto`는 미지원 버전 실행을 차단하지 않고 `TESTED_VERSION`과 다르다는 안내 문구만 출력한다. 따라서 ZIP이 0.5.67에서 안전하다고 판단하거나 그 패키지를 직접 적용 근거로 사용할 수 없다.
- **설치·복원 위험 경계 — PARTIAL:** 설치 배치는 사용자 확인 후 `taskkill /f`를 선택할 수 있고 Node 또는 LilacAnime 내장 Node로 `patch.js --install --auto`를 실행한다. 패치 도구는 `resources/app.asar`를 재작성하며 `%APPDATA%\lilacanime-desktop\custom-patches`에 복구/업데이트 재적용 보조 파일을 쓰도록 돼 있다. 보조 PowerShell 호출은 숨김 실행과 `ExecutionPolicy Bypass` 인수를 사용한다. 복원 경로는 기존 `.bak`를 해시·버전 대조 없이 `app.asar`에 복사한다. 이 동작들은 정적 코드에서 확인했으며 실제 실행 또는 설치는 하지 않았다.
- **후보 비교 — SOURCE REVIEW:** `genre`와 `tags`는 v0.5.67에서 미번역 표시 경로가 남아 있다. `src/app.js` 상세 태그는 원문 `g.name`을 escape해 표시하고, `src/weekly-schedule.js`는 장르 원문을 그대로 메타 문자열에 포함한다. `electron/catalog-browser.cjs`는 장르 이름에 번역 테이블을 적용하지만, RE:Anime facet 태그에는 `option(name)`을 사용한다. 이는 UI 요구에 근거한 개발 후보이며 실제 화면은 확인하지 않았다. `drag`는 현재 가로 목록 화살표 조작만 확인돼 추가 입력 방식 후보이고 결함 재현은 없다. `historygroup`은 현재 기록을 회차별 카드로 렌더링하므로 그룹화는 기능 변경 후보다. `yearlist`는 공급원 facet에 `yearOptions` 구조가 이미 있으나 결함 재현은 없다. `contfix`의 현재 원본 CSS에는 고정 120px 이미지 열, 82px 썸네일 높이, 제목 말줄임이 있어 주장된 크기 변화는 구조상 제한돼 있다. `seek90`은 단축키 기능 후보로 별도 결함 증거가 없다. `skip`은 자동 건너뛰기 기준 2.5초와 수동 이동 추적을 사용하므로 지연 제거는 기존 조작 의미를 바꾸는 후보이며 결함으로 판정하지 않았다. `flushstore`는 일시정지 및 플레이어 이탈에서 저장 함수를 호출하지만 디스크 내구성 실패는 재현되지 않았다. `miruroclose`는 메인 창 종료 시 `miruroRequest.close()`를 호출하고 숨은 창을 파기하기 전 `isDestroyed()`를 검사한다. 남은 종료 경합은 미재현이다.
- **Patch 03 모듈 상태 — NOT_IMPLEMENTED / 운영 NOT_REQUIRED:** ZIP의 기능 설명은 독립 구현 요구사항 참고로만 취급하며 코드 복제나 운영 모듈 등록 근거로 사용하지 않았다. 장르·태그 현지화는 다음 독립 구현 후보로 좁혔으나, 이 단위에서는 모듈 코드와 회귀 검사를 추가하지 않았다. 호스트 구조·표시 경로는 정적으로 확인됐지만 렌더링 및 모듈 적용을 검증하지 못했으므로 `production_registry()`는 비어 있고 NOT_REQUIRED 상태다. 나머지 후보도 각각의 재현 또는 수용 기준이 마련되기 전까지 등록하지 않는다.
- **검증 범위 — PARTIAL / NOT_TESTED:** 고정된 공식 원본 ASAR에서 필요한 파일을 읽기 전용 추출해 구조를 조사하고 SHA-256/버전을 확인했다. ZIP 명령, 패치 도구, Electron 앱, 실제 설치·복원, 생성 ASAR, 후보 등록, Node 회귀 검사 및 GUI 시각 비교는 이번 ZIP 분석에서 수행하지 않았다. 따라서 실제 화면 개선, v0.5.67 패키지 호환성 및 복구 안전성은 검증되지 않았다.
- **보호 및 Git — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, ZIP 및 기존 검증 자료를 변경하지 않았다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; 기존 dirty/untracked 변경은 보존했다. stage/commit/push, ASAR 생성, 패키징, 태그 또는 공개 릴리스는 하지 않았다.

## v0.2.4 Patch 03 장르 현지화 후보 후속 — 2026-12-28

- **요청 출처:** 위 ZIP 분석 요청에서 사용자가 지정한 Patch 03 `genre` 후보를 독립 구현 대상으로 삼았다. ZIP의 설치·복원 스크립트와 `patch.js`는 계속 데이터로만 취급했고 실행하거나 소스 코드를 복사하지 않았다.
- **후보 구현 — PARTIAL / TEST_ONLY:** `patches/patch03/modules/korean-genre-labels.js`는 확인된 장르명의 한국어 표시 helper이며, 모르는 공급원 라벨과 비문자 입력은 원래 값으로 유지한다. `korean-genre-labels.candidate.cjs`는 v0.5.67 원본의 상세 태그와 주간 목록 표시를 정확히 한 번씩 변환하고 helper script를 공식 `app.js`보다 먼저 연결하는 메모리 전용 preview 변환이다. 입력 Map을 변경하지 않으며 원본 anchor가 없거나 중복되거나 이미 연결된 경우 거부한다.
- **호스트 근거:** 변환 테스트는 보존된 공식 v0.5.67 ASAR의 SHA-256을 고정 지문 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`과 대조한 뒤 `src/app.js`, `src/weekly-schedule.js`, `src/index.html`을 읽기 전용으로 사용한다. 시험 기준이 v0.5.66인 ZIP 자체의 호환성은 이 ASAR 검사로 입증되지 않는다.
- **검사 — PASS (Node, 원본 소스 계약):** `node --test tests/patch03-korean-genre-candidate.test.cjs` 5/5 통과. 알려진/미지 라벨과 비문자 입력, 원본 지문 및 미번역 anchor, candidate 변환·스크립트 순서·입력 불변, anchor 누락·중복 및 중복 연결 거부를 확인했다. helper, candidate 및 검사 파일 `node --check` 통과. `git diff --check` 통과했고 기존 LF→CRLF 안내만 남았다.
- **모듈 상태 — 운영 NOT_REQUIRED:** 현재 후보는 공통 Rust PatchModule registry, 생성 ASAR manifest 또는 설치 트랜잭션에 연결하지 않았다. 운영 registry는 계속 비어 있다. 테스트 통과는 운영 모듈 적용 승인이나 실제 LilacAnime 화면 검증이 아니다. `tags`, `drag`, `historygroup`, `yearlist`, `contfix`, `seek90`, `skip`, `flushstore`, `miruroclose`는 계속 별도 검토 후보이며 이번 후속에서 구현하지 않았다.
- **미검증 — NOT_TESTED / BLOCKED:** 앱 실행, 합성/실제 Electron 렌더링, 화면 캡처, 지원 가능한 Korean label 범위의 사용자 확인, 생성 ASAR, 관리자 등록 및 격리 설치/복원은 수행하지 않았다. 최신 ASAR/Cargo Release 생성은 공유 target 잠금의 이전 `Access denied (os error 5)` 차단 이후 재시도하지 않았다.
- **보호:** 참고 ZIP, 공식 원본 ASAR, 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 산출물, 기존 dirty/untracked 자료는 변경하거나 게시하지 않았다. 이 작업에서 stage/commit/push/package/tag/release를 하지 않았다.

## v0.2.4 실용 후보 추가 검토 — 2026-12-28

- **채택 후보 — PARTIAL / TEST_ONLY:** 원본 v0.5.67에서 태그 facet이 원문 이름을 표시하고 영문 기본 정렬을 사용한다. `patches/patch03/modules/korean-catalog-tags.js`는 알려진 일반 장르/태그 라벨을 표시용 한국어로 바꾸며 미등록 라벨은 그대로 둔다. `korean-catalog-tags.candidate.cjs`는 기존 `option(value, name)` 계약을 활용해 `value`는 원문으로 유지하고 `name`만 번역하며, 번역 표시명을 한국어 locale로 정렬한다. 새 네트워크/저장 요청은 추가하지 않는다.
- **10개 후보 선별:** `genre`와 `tags`는 현재 원본에서 남은 표시 문제를 확인해 독립 개발 후보로 선정했다. `yearlist`는 현재 `yearOptions`가 있어 새 구현을 제외했다. `contfix`는 고정 크기 이미지/썸네일과 제목 말줄임이 있어 추가 수정 근거가 부족하다. `drag`는 홈 `poster-rail`이 가로 스크롤이지만 카드 pointerenter가 artwork/detail 준비를 시작하므로 드래그 때 요청이 늘지 않도록 조정·검증하기 전까지 보류한다. `historygroup`은 그룹 보기 기능 변경이고 손실/정렬 결함은 재현하지 않았다. `seek90`에 해당하는 사용자 seek 간격은 `seekSeconds` 설정이 이미 있다. OP/ED 분석·건너뛰기도 원본에 존재한다. `flushstore`에는 현재 pause/exit 저장 호출이 있고 데이터 유실 재현은 없다. `miruroclose`는 창 close와 destroyed 확인이 있어 경합이 재현되지 않았다. 나머지 후보를 강제로 운영 모듈로 늘리지 않는다.
- **검사 — PASS (Node/source):** `node --test tests/patch03-korean-genre-candidate.test.cjs tests/patch03-korean-tags-candidate.test.cjs` 8/8 통과. 두 후보 모두 고정 지문 v0.5.67 소스의 연결점을 검사하고, 미지·중복·기연결 구조를 거부한다. tag 후보는 원문 filter value와 번역 display name을 분리하며 변환된 CommonJS syntax를 검사한다. 네 helper/candidate 파일과 두 test 파일의 `node --check` 통과.
- **운영 연결 상태 — NOT_IMPLEMENTED / NOT_REQUIRED:** 두 후보는 현재 JS 개발·검증 도구이며 Rust `PatchModule` registry, ASAR 생성기, ledger 및 공통 설치 트랜잭션에 연결되지 않았다. 따라서 테스트 통과를 설치 가능성으로 보지 않는다. 운영 registry는 비어 있다. 운영 통합은 공용 Cargo target의 기존 잠금/접근 오류 때문에 컴파일·E2E가 가능한 상태가 된 뒤에 진행해야 한다.
- **Patch 01·02/실사용 — 기존 작업 유지, 이번 후속 새 변경 없음:** 이번 후속에서 01·02 제품 코드는 추가 변경하지 않았다. 실제 GUI 화면, 실시간 공급원/AniList, 렌더링과 Electron 성능은 새로 검사하지 않았다. 생성 ASAR 및 공통 트랜잭션도 실행하지 않았다.
- **보호 및 Git:** `git diff --check` 통과(기존 LF→CRLF 안내만 있음). HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; stage 상태 없음. 기존 수정·미추적 자료, 실제 설치본/프로필, v0.2.3 및 복구 자료를 보존했다. Cargo lock 재시도, 커밋, 푸시, 패키징, 태그 및 릴리스는 하지 않았다.

## v0.2.4 실용 후보 품질 보완 — 2026-12-28

- **후보 품질 보완:** 장르 helper와 카탈로그 태그 helper의 겹치는 분류 용어를 `여성향`, `시대극`, `청년향`, `소년향`, `소녀향`, `소년애`, `소녀애`로 맞췄다. 기존 필터의 원문 value는 그대로 두고 label만 표시용으로 바꾸며, 모르는 값과 비문자 입력은 원래대로 유지한다.
- **실제 표현 경로 검사 추가:** `tests/patch03-korean-tags-candidate.test.cjs`에서 후보가 변환한 공식 `catalog-browser.cjs`의 실제 tag options 표현을 실행한다. 한국어 표시명 정렬과 `{ value: 원문, name: 번역명 }` 보존을 검사한다. 현재 확인한 `src/player.js`에는 `seekSeconds` 사용자 설정과 OP/ED 분석·건너뛰기 경로가 있어 같은 조작을 중복 추가하지 않는다. `yearOptions`도 기존에 있으므로 연도 선택 후보는 제외한다.
- **Patch 03 테스트 전용 조합:** `tools/dino-patch-manager/native-rust/src/patch03_registry_candidates.rs`에 두 요청 후보를 테스트 전용 `PatchModule` registry로 준비하는 코드와 독립 선택·조합·불명확/중복 anchor 거부 검사를 구성했다. 메인 registry 연결은 `#[cfg(test)]`에만 있다. `production_registry()`는 계속 빈 상태이며 두 후보는 설치 가능 또는 운영 등록으로 승격되지 않았다.
- **검사 — PASS:** Node 후보 검사는 9/9 통과(0 skip). 여섯 JS helper/candidate/test 파일의 `node --check` 통과. 신규 Rust 파일 `rustfmt --edition 2024 --check --config skip_children=true` 통과. `git diff --check` 통과(기존 LF→CRLF 안내만 있음).
- **Rust 실행 — BLOCKED:** 새 Rust registry 단위 검사는 작성했으나 실행하지 않았다. 공유 Cargo target의 이전 `.cargo-build-lock`에서 `Access denied (os error 5)`가 발생한 기록이 있어 잠금이나 권한을 건드리거나 빌드를 재시도하지 않았다. Rust 테스트 통과로 표시하지 않는다.
- **생성물·화면·성능 — NOT_TESTED:** 공식 ASAR는 고정 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 확인만 했으며 새 ASAR를 만들지 않았다. Electron GUI/스크린샷, 실사용 상호작용, CPU/RAM 또는 렌더링 전후 측정, 적용·복원은 하지 않았다.
- **변경 범위와 보호:** 이 후속 변경은 새 Patch 03 후보 helper, 후보 변환기, 후보 검사와 test-only registry에 한정된다. Patch 01·02 제품 코드, 실제 설치본·프로필, v0.2.3, 미추적 증거는 바꾸지 않았다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; stage/commit/push/package/tag/release 없음.

## v0.2.4 후보 변환기 줄바꿈 계약 보완 — 2026-12-28

- **실제 형식 근거:** 고정 SHA v0.5.67 ASAR에서 `src/index.html`, `src/app.js`, `src/weekly-schedule.js`, `electron/catalog-browser.cjs`는 CRLF만 사용한다. 기존 미리보기 삽입은 HTML/CJS helper 삽입 지점에 LF를 추가해 대상 파일 내 줄바꿈을 혼합할 수 있었다.
- **수정:** 두 JS 후보 변환기와 test-only Rust 후보 변환기는 기존 파일 줄바꿈을 따라 삽입한다. Rust 후보 검증도 원본 형식에 맞춰 기대 replacement를 비교한다. Rust 단위 테스트에는 CRLF 조합 검사도 추가했다.
- **검사 — PASS:** 고정 공식 ASAR에서 두 Node 후보 변환 결과의 수정 파일이 CRLF만 갖는지 확인하도록 회귀를 보강했고, Node 후보 검사 9/9, JS syntax 검사, 새 Rust 파일 rustfmt 검사 및 최종 `git diff --check`가 통과했다(LF→CRLF 경고만 있음).
- **Rust — BLOCKED:** CRLF Rust registry 단위 테스트는 소스에 추가했지만 Cargo lock/접근 오류 이후 재시도하지 않아 실행되지 않았다. 운영 등록이나 설치 검증 상태는 바뀌지 않았다.

## v0.2.4 실용 Patch 03 후보 제품 구조 통합 및 성능 개선 — 2026-12-28

- **장르·태그 후보 구조 통합 — PARTIAL / VALIDATION_ONLY:** `korean-genre-labels`와 `korean-catalog-tags`를 `tools/dino-patch-manager/native-rust/src/patch03_registry_candidates.rs`의 격리 후보 registry에서 계속 관리한다. registry는 unit test 또는 `isolated-validation-candidates` feature로만 컴파일되고, 일반 `production_registry()`는 빈 상태다. 기존 후보 검증 계약(정확히 하나의 anchor, 이미 존재하는 리소스 거부, 입력 불변, 원본 줄바꿈 보존)을 유지했다.
- **홈 가로 목록 드래그 — PARTIAL / VALIDATION_ONLY:** 새 `home-rail-drag-hover-scope` 후보는 주 마우스의 가로 드래그만 처리하고, 실제 `.poster-rail` 카드에서만 hover 준비/상세 요청을 지연·취소한다. 드래그 threshold와 방향 판정 후 해당 rail만 움직이고 일반 클릭, 키보드 포커스, 세로 스크롤, 비홈 카드의 공식 hover 동작은 보존한다. 드래그 시작에서 전체 `.anime-card`를 열거하던 처리를 제거해 시작 카드의 pending 작업만 WeakMap으로 취소한다. 포인터가 들어가는 다음 카드는 delegated `pointerover`에서 해당 카드만 취소한다.
- **시청 기록 작품 묶기 — PARTIAL / VALIDATION_ONLY:** 새 `history-group-by-work` 후보는 별도 DinoPatch localStorage 키로 켜고 끄는 보기 옵션이다. 원본 history 배열과 record 객체를 수정·삭제·재키잉하지 않고 기존 episode DOM 행을 재사용한다. 가장 최근 회차 행을 카드에 두고 과거 회차 행을 펼쳐 개별 재생할 수 있으며, 일괄 선택 중에는 그룹 보기를 끄고 개별 기록으로 돌아간다. 그룹 키는 provider, 안정 작품 ID와 함께 이용 가능한 season/year/format을 포함해 같은 provider ID가 다른 시즌·연도·형식에서 재사용돼도 합치지 않는다. 제목만 같은 기록이나 ID가 없는 기록은 합치지 않는다.
- **공통 생성·트랜잭션 경계 — SOURCE ONLY / BLOCKED:** 두 신규 후보를 기존 PatchModule/ledger/공통 트랜잭션 경로를 사용하는 `isolated_validation_candidate_registry()`에 연결했다. 소스 추적에서 부모 `patch03_registry`가 private child module의 registry 전달 함수를 내보내지 않던 연결 결함을 찾아 `test`/isolated-feature 한정 wrapper를 추가했고 Node 정적 계약 검사를 붙였다. Patch 03 선택을 포함하지 않거나 모듈 선택이 비어 있으면 격리 후보 적용이 거부되고, 설치 루트와 APPDATA 프로필 모두 저장소 `validation-evidence` 아래인지 검사한다. 이 CLI/transaction의 Cargo 실행 검증은 공용 target의 `.cargo-build-lock` 접근 거부로 차단됐다. 일반 관리자 선택 및 일반 빌드에서는 후보 registry가 노출되지 않고 설치 가능으로 승격되지 않았다.
- **생성기와 변환 코드 동기화:** Rust 후보 변환기는 `home-rail-drag.candidate.cjs`의 reviewed anchor 및 replacement 템플릿을 `include_str!`로 읽는다. 별도 복사된 Rust 문자열이 JS 후보 구현과 달라지는 위험을 줄였으며, 템플릿 상수 누락·중복·종료 누락은 즉시 거부한다. CRLF/ LF host 파일은 원본 줄바꿈을 유지한다.
- **Node 검증 — PASS:** `node --test tests/patch03-home-rail-drag-candidate.test.cjs tests/patch03-history-grouping-candidate.test.cjs tests/patch03-korean-genre-candidate.test.cjs tests/patch03-korean-tags-candidate.test.cjs` 23/23 통과. 고정 공식 v0.5.67 ASAR SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 및 package version 0.5.67을 검사한 뒤 메모리에서 anchor 변환, 조합, source 불변성, 리소스 순서와 CRLF 보존을 확인했다. 100·500·1,000 카드 fixture 모두에서 drag start 전체 rail query와 방문 수는 0이었다. 이는 합성 DOM 연산 수이며 Electron 시간/CPU/RAM 측정이 아니다. 드래그 중 artwork/providerDetail 호출 0, 일부러 다시 hover한 뒤 각각 1회 호출을 확인했다.
- **Patch 01·02 집중 회귀 — PASS:** `adult-catalog-metadata`, `integrated-search`, `integrated-search-renderer`, `provider-catalog-jobs` 네 파일에서 112건 중 110 pass, 0 fail, 2 skip. Skip는 생성 preview ASAR 입력이 필요한 검사다. 이 작업에서 Patch 01·02 제품 코드는 새로 수정하지 않았고 실제 공급원, AniList, 재생 및 라이브러리 화면을 검사한 것은 아니다.
- **Patch 03 구조 회귀:** `patch03-clean-source.contract.test.cjs`와 `patch03-global-integration.test.cjs`를 새 후보 검사와 함께 실행해 115건 중 98 pass, 0 fail, 17 skip를 기록했다. Skip는 명시적으로 source root/preview ASAR가 필요한 경로다. Rust parent wrapper와 canonical home replacement template 연결도 Node 정적 검사를 통과했다.
- **전체 Node 회귀 — FAIL / 최종 후보 편집 전 전체 작업 트리:** `node --test tests/*.test.cjs`의 마지막 전체 실행은 946건, 883 pass, 41 fail, 22 skip였다. 이 실행 이후 Patch 03의 season/year/format grouping guard, 부모 registry wrapper와 해당 회귀 검사 및 Rust formatting이 추가되어 이 전체 수치는 최신 전체 실행 결과가 아니다. 확인된 원인에는 Adult Catalog 테스트의 텍스트 기반 함수 추출기가 코드 사이에 추가된 top-level helper를 포함해 `Unexpected token 'function'`을 내는 사례, fake DOM에 `replaceChildren`가 없는 사례, 그리고 테스트 전용 v0.5.58 source fixture 누락이 있다. 나머지 실패도 manager/updater, provider/startup 등 여러 파일에 있어 이번 작업으로 단정하지 않았고 전체 failure triage는 남아 있다.
- **Rust 및 ASAR — BLOCKED / NOT_TESTED:** `rustfmt --edition 2021 --check tools/dino-patch-manager/native-rust/src/patch03_registry_candidates.rs`는 통과했고 부모 registry Rust 파일도 `rustfmt --emit stdout` 구문 검사를 통과했다. Cargo 테스트는 이전 한 차례 `cargo +1.100.1-x86_64-pc-windows-msvc test --bin dino-native-manager --features isolated-validation-candidates --locked --offline patch03_registry_candidates::tests`에서 `D:/Codex-Coding-Folder/tools/rust/target\debug\.cargo-build-lock` 열기 `Access denied (os error 5)`로 시작 전에 실패했다. ACL/잠금을 바꾸거나 별도 target을 만들거나 같은 빌드를 반복하지 않았다. 따라서 Rust unit test, 최신 generated ASAR 및 공통 트랜잭션 apply/switch/remove/restore는 통과로 표시하지 않는다.
- **GUI·실서비스·기타 후보 — NOT_TESTED / NOT_IMPLEMENTED:** 실제 LilacAnime GUI/화면 캡처/CDP, 라이브 AniList와 공급원, 이어보기 재생 전후, CPU/RAM, 관리자 GUI 및 Updater 실제 교체는 이번에 실행하지 않았다. 요일별 방영 추가 UX, 다음 시즌 연결, 시크바 장면 미리보기, OP/ED 사용자 설정, ASS 일반 대사 스타일 및 자막 유무 표시의 새 모듈은 이번 작업에서 구현하지 않았다. 공식 원본/실사용에서 같은 기능이 충분한지 확인하지 못한 항목은 중복 또는 불필요라고 판정하지 않았다.
- **보호 및 Git — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, 공식 source ASAR와 v0.2.3 `release/current`를 수정하지 않았다. 기존 dirty/untracked 자료를 유지했다. HEAD `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`; stage/commit/push/package/tag/release 없음.

## v0.2.4 전체 회귀 후속 정리 및 실용 후보 검증 — 2026-12-28

- **전체 Node 검사 — PARTIAL:** `npm test` 최신 전체 실행은 947건 중 922 pass, 3 fail, 22 skip, 종료 코드 1이었다. 앞선 전체 결과 946건 중 883 pass, 41 fail, 22 skip보다 실패 집계는 38건 줄었지만, 테스트가 1건 추가되었고 원래 41건별 출력이 보존되지 않아 이를 정확한 일대일 38건 해결이라고 단정하지 않는다.
- **실패 원인 분류 — PARTIAL:** 보존된 기록과 현재 변경으로 확인 가능한 범위에서, Adult Catalog 추출 하네스가 새 top-level helper 경계를 잘못 자르던 문제, fake DOM에 실제 제품 renderer가 사용하는 `replaceChildren`/요소·저장 의존성이 빠진 문제, mock에서 제품 취소 helper를 주입하지 않은 문제, 일반 작품 fixture가 제품의 명시적 AniList `genres` 계약을 따르지 않던 문제, 공급원 allowlist와 관리자 상태/레이아웃의 오래된 문자열·함수명 가정, 시작 IPC mock의 listener API 누락을 분류·정정했다. 테스트는 제품 계약에 맞춰졌고 판정 기준을 완화하거나 실패를 skip으로 바꾸지 않았다. 원래 41건의 개별 실패 이름은 저장소에 남아 있지 않아 건별 역사 매핑은 미확정이다.
- **현재 남은 3 실패 — BLOCKED:** 세 실패 모두 실제 보안 경계용 junction 생성 단계에서 Windows sandbox가 `EPERM: operation not permitted`를 반환했다. `tests/dino-manager-ui.test.cjs`의 임시 profile 경로 거부/junction 검사 1건, `tests/subtitle-formats.test.cjs`의 legacy 자막 이동 외부 경로 차단 및 저장 자막 제거 symlink 보호 2건이다. assertion, 링크 검사 또는 삭제 보호를 제거하지 않았다. sandbox 밖 권한이나 별도 정책을 사용하지 않아 검사 본문은 실행되지 않았다.
- **22 skip — 환경 의존:** 실행 가능한 생성 ASAR/검증 fixture 입력을 요구하는 기존 skip로 남겼다. skip를 실제 패키지·GUI 검증으로 승격하지 않았다. 공식 v0.5.58 source contract는 검증된 `DINO_OFFICIAL_SOURCE_ROOT`가 제공될 때만 실행 가능하며, 이 전체 실행으로 그 fixture를 검증했다고 주장하지 않는다.
- **Adult Catalog 제품 계약 — PARTIAL:** 완전하고 유효한 AniList genre 배열만 명시적 양성/음성 분류 근거로 저장한다. `genres`가 없거나 불완전·잘못된 형식이면 `METADATA_INCOMPLETE`이며 기존 확정 캐시를 재검증 성공으로 갱신하지 않는다. 확인된 일반 작품은 `NOT_HENTAI`로 저장되고 manual include/exclude 우선순위와 실패 대기열을 보존한다. 합성 입력 및 renderer 흐름은 Node 검사 범위이며 live AniList 및 실제 라이브러리 화면은 미검증이다.
- **Patch 01 제품 계약 — PARTIAL:** 통합 검색은 요청한 공급원과 다른 `provider`를 주장하는 항목 및 형식이 잘못된 항목을 거부하고, 정상 항목을 함께 버리지 않으며 공급원별 부분 오류를 기록한다. 제목 변형 dedupe는 공백 정규화를 포함한다. 검사는 로컬 fixture/합성 응답이며 실제 공급원 검색, 전환, 영상 재생 및 이어보기는 미검증이다.
- **Patch 03 후보 — VALIDATION_ONLY:** `korean-genre-labels`, `korean-catalog-tags`, `home-rail-drag`, `history-grouping`은 격리 후보 registry 및 기존 생성·트랜잭션 경로로 연결된 후보로 유지한다. 실제 적용 승인이나 운영 registry 등록 상태가 아니다. 홈 rail 후보의 100/500/1,000 카드 측정은 합성 DOM query/visit 수이며 실제 Electron 시간·CPU·RAM 측정이 아니다. 시청 기록 후보는 원본 개별 episode record를 보존하고 provider/stable ID와 선택된 season/year/format이 맞을 때만 묶는다.
- **ASAR/Rust/GUI/실서비스 — BLOCKED 또는 NOT_TESTED:** `DINO_COMBINED_PREVIEW_ASAR`가 비어 있고 현재 변경분을 포함하는 최신 생성 ASAR는 검증하지 않았다. Cargo는 이전에 공용 target `debug/.cargo-build-lock` 접근 거부로 시작 전에 막혔으며 잠금/ACL/target을 건드리거나 재시도하지 않았다. 최신 실제 LilacAnime GUI, 관리자 GUI, 공개 Updater 교체·복구, AniList 및 실제 공급원/영상은 이번 실행에서 검증하지 않았다.
- **작업 보호 — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, 복구 자료와 기존 dirty/untracked 변경을 수정·삭제·스테이징하지 않았다. HEAD는 기준 커밋 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`이며 commit/push/package/tag/release는 하지 않았다.

## v0.2.4 Rust 후보 파서 후속 검사 및 환경 차단 — 2026-12-28

- **후보 상수 파서 결함 수정:** `patch03_registry_candidates.rs`의 template 추출기는 `match_indices`의 반환 원문 조각을 source tail처럼 취급해 공식 `ARTWORK_ANCHOR` 검색이 실패했다. 원본 byte offset으로 source를 자르도록 고치고 plain quoted 및 multiline template 상수 회귀 검사를 추가했다. quoted/template 값을 읽을 때 닫는 구분자, 종료 세미콜론, escape 및 interpolation도 확인한다.
- **Rust 검사 — PARTIAL:** 좁은 테스트 `candidate_constants_accept_plain_quoted_and_multiline_template_literals`는 MSVC 환경과 공용 target에서 1/1 PASS했다. 이어서 후보 필터 전체를 실행하려 했지만 `sccache.exe ... rustc.exe -vV`가 sccache server 연결 timeout (`10060`)으로 실패해 테스트 본문이 시작되지 않았다. read-only `sccache --show-stats`도 `no server responded`와 빈 통계를 반환했다. sccache 설정, 서비스, 공용 target, lock 및 ACL을 변경하지 않았으며 Cargo 검사 통과로 표시하지 않는다.
- **Rust 형식 및 diff:** 변경된 `patch03_registry_candidates.rs`의 `rustfmt --edition 2021 --check --config skip_children=true` PASS. `git diff --check` PASS이며 저장소의 LF→CRLF 안내만 출력됐다.
- **Node 최종 전체 검사:** 최신 전체 `npm test` 결과는 앞 항목대로 947건 중 922 pass, 3 fail, 22 skip다. 남은 세 항목은 sandbox가 junction/symlink 생성에 `EPERM`을 반환해 보호 assertion에 진입하지 못한 경우다. 보안 assertion을 완화하거나 skip하지 않았다.
- **검증 범위 제한:** 이 파서 수정 뒤 최신 전체 Rust suite, 현재 변경을 포함하는 ASAR, 격리 적용·전환·복원, Electron GUI, AniList/공급원 실서비스 및 실제 성능을 확인하지 못했다. r22/r34 지문 상수와 registry 개수의 Rust 회귀 검사도 sccache 차단 때문에 다시 통과했다고 주장하지 않는다.
- **게시 및 보호:** 현재 사용자가 첨부한 지침에 따라 commit/push/package/tag/release는 보류했다. 실제 설치본, 사용자 프로필, v0.2.3, 기존 dirty 및 untracked 자료는 유지했다.

## v0.2.4 분류 근거 시점 UI 및 혼합 공급원 회귀 보강 — 2026-12-28

- **Adult Catalog 상세 UI:** 동적 AniList 확정 기록에서 저장된 `cachedAt`을 renderer로 보존하고 분류 evidence에 전달한다. 상세 분류 패널은 확인 날짜와 경과 일수를 표시하며, 날짜가 없는 package metadata는 시점 미기록이라고 표시한다. 수동 포함/제외는 별도 우선 안내를 표시한다. 90일 캐시 만료 및 데이터 분류 판단 기준은 바꾸지 않았다.
- **Patch 01 회귀:** 한 공급원 응답에 정상 항목, 잘못된 provider 자료형 및 다른 공급원 ID가 섞인 경우 정상 항목 한 건을 남기고 상태를 `partial`로 보고하는 검사를 추가했다.
- **집중 Node 검사 — PASS:** `tests/adult-catalog-metadata.test.cjs`와 `tests/integrated-search.test.cjs` 합계 100건 중 98 통과, 0 실패, 2 skip. 새 캐시 시점 UI/renderer 검사와 혼합 공급원 결과 보존 검사가 포함된다. Skip는 생성 ASAR를 요구하는 기존 검사다. `node --check src/app.js`, `node --check src/integrated-search.js`, `git diff --check`도 통과했다.
- **전체 Node 재검사 — BLOCKED:** 위 제품 변경 뒤 `npm test`를 다시 실행했다. 종료 코드 1이며 확인된 실패는 이전과 같은 세 junction/symlink 생성 `EPERM`이다. 출력에서 전체 요약 행을 수집하지 못했으므로 최신 전체 테스트/통과 수를 새 수치로 주장하지 않는다. 직전 완전한 요약은 947건 중 922 통과, 3 실패, 22 skip다.
- **이후 패키지 검증 — NOT_TESTED:** 새 분류 시점 UI 코드가 실제 생성 ASAR, Electron 화면 또는 실제 앱에서 실행되는지 확인하지 않았다. 실제 GUI가 확보되기 전에는 시각 검증으로 판정하지 않는다.

## v0.2.4 고정 원본 GUI 차등 진단 및 전체 Node 후속 — 2026-12-28

- **공식 원본 증거:** `validation-evidence/lilacanime-v0.5.67-official-source/app.asar`를 읽기 전용 SHA-256으로 확인해 기준 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`과 일치했다. 격리 복사본 `validation-evidence/v0.2.4-lilac-v067-isolated-20261220/app/resources/app.asar`도 같은 SHA다. 원본 provenance는 관리자 수집 전 패치 백업이라고 적고 있으나 upstream installer payload 동등성은 별도 입증하지 않았다. 복사본 실행 파일의 기록된 SHA는 `B93BE6EC617692BB94AFAC134871E3E0ADF431F45D20F741D5250CCBF6E5775C`다.
- **실제 격리 원본 실행 — BLOCKED:** 보존된 `run-isolated-test.ps1 -Mode OfficialSourceDiagnostic`에서 CDP 실행과 `-PlainOfficialSourceLaunch`를 각각 한 번 실행했다. 둘 다 종료 코드 `-2147483645` (`0x80000003`)로 끝났다. CDP/debug 인수 없는 실행도 같은 결과이므로 CDP 인수가 단독 원인이라고 볼 근거는 없다. Electron 로그가 생성되지 않았고 stdout/stderr는 비어 있었다. `Get-WinEvent`의 최근 Application 오류 기록 읽기는 `Attempted to perform an unauthorized operation`로 차단됐다. 추가 동일 실행이나 권한 우회는 하지 않았고 원인은 미확정이다.
- **Node 결과 구분:** 마지막 전체 `npm test`는 종료 코드 1이고, 출력에서 확인된 실패는 이전과 같은 junction/symlink 생성 `EPERM` 세 건이다. 이 실행의 로그 끝부분만 수집되어 전체 summary 행은 남지 않았다. 이전 완전 요약 947/922 pass/3 fail/22 skip는 그대로 이전 결과로 표시한다. 두 핵심 파일의 최신 집중 검사는 100건/98 pass/0 fail/2 skip이다.
- **개발 환경:** `DINO_OFFICIAL_SOURCE_ROOT`, `DINO_COMBINED_PREVIEW_ASAR`, `DINO_PATCHED_ASAR`는 설정되지 않았다. 일반 검증용 단일 ASAR로 묶을 입력은 없으며 Rust 후보군과 최신 ASAR 검증은 완료되지 않았다.
- **보호:** 실제 `D:\\LilacAnime`와 사용자 프로필을 사용하거나 수정하지 않았다. 두 격리 진단은 저장소의 validation-evidence 사본과 격리 `ElectronUserData`만 사용했고 앱 프로세스 종료/복구는 런처의 정상 경로를 따랐다. 로그와 격리 프로필 자료는 삭제하지 않았다.

## v0.2.4 이어보기 기록 식별 및 카드 조작 개선 — 2026-12-28

- **Patch 01 제품 경로 — PARTIAL:** 홈 이어보기 묶음이 첫 입력 기록만 골라 최신 회차가 아닌 회차를 보여 주거나, 공급원 로컬 ID/제목 기준으로 다른 작품을 합칠 수 있었다. `src/app.js`의 이어보기 선택을 안정적인 AniList+MAL 식별, 공급원 범위 ID, 시즌·연도·형식으로 나눴다. 동일 작품의 최신 `updated` 기록을 카드 대표로 고르고, 제목만 같거나 외부 ID가 충돌하거나 여러 작품 후보에 걸리는 불완전 식별자는 합치지 않는다. 완전한 ID쌍은 빠른 조회 Map을 재사용한다. 저장된 시청 기록을 변경하지 않는다.
- **내부 UI — PARTIAL:** 이어보기 카드를 160px~210px 반응형 레일 카드로 정리하고 긴 제목은 두 줄, 원제는 보조 줄로 표시한다. 카드에 포커스 표시, `role=button`, 설명형 접근성 이름, Enter/Space 재생 조작을 추가했다. 실제 LilacAnime 화면 캡처는 확보하지 못했으며 코드·DOM 합성 검사만 실행했다.
- **회귀 검사 — PASS (집중):** `tests/home-continuation.test.cjs` 7/7, `tests/dino-beta8-source-features.test.cjs`와 `tests/player-interactions.test.cjs` 합계 64/64. 최신 보조 제목/증거 라벨 함수로 테스트 추출 경계를 맞추고 진행률 markup assertion을 갱신했다. 전체 `npm test`는 953건 중 928 통과, 3 실패, 22 skip. 세 실패는 격리 임시 경로에서 테스트 fixture용 symbolic link를 만들 때 발생한 `EPERM`이며 권한·테스트 안전 조건을 완화하지 않았다.
- **Node 성능 측정 — 합성 전용, 개선 주장 없음:** 같은 VM harness와 100/500/1,000/5,000개 기록(작품 25/125/250/1,250개)을 5회 워밍업 후 15회 중앙값으로 비교했다. HEAD의 기존 단순 선택은 각각 0.006/0.011/0.024/0.131 ms, 새 식별·최신 회차 선택은 0.529/2.276/4.390/22.716 ms였다. 두 알고리즘의 동작 의미가 달라 직접적인 성능 비교로 볼 수 없고, 새 경로는 비용이 더 높다. Electron 화면 시간·CPU·RAM은 측정하지 않았으므로 성능 개선으로 기록하지 않는다.
- **다른 영역 및 패키지 — NOT_TESTED:** 공식 주간 일정 UI는 이미 존재해 중복 구현하지 않았다. 실제 검색 공급원, 영상 재생/이어보기, AniList 라이브 분류, 실제 화면, 최신 ASAR 생성 및 격리 트랜잭션을 이번 변경에서 다시 검증하지 않았다. Patch 03 운영 registry는 기존 NOT_REQUIRED 상태를 유지한다.
- **보호 및 게시 — PRESERVED:** 실제 `D:\\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`, 기존 dirty/untracked 자료를 변경·삭제·스테이징하지 않았다. 기준 HEAD는 `c3ba3f4f6eeedfaeb9509d82a6315f19957a42bf`이며 commit/push/package/tag/release는 보류했다.

## v0.2.4 Patch 03 기록 묶기 후보의 최신 회차 정렬 — 2026-12-28

- **기능 — PARTIAL / 후보만:** 기존 `history-grouping.js` 후보는 작품·공급원 키를 기준으로 개별 회차 카드를 묶지만 최초 구현은 입력 배열 순서를 최신순으로 가정했다. 이제 저장된 `updated` 시각이 있으면 그룹 안에서 최신 회차가 대표가 되고 그룹도 최신 기록 순으로 정렬한다. 시각이 없으면 기존 입력 순서를 유지한다. 모든 회차 행과 개별 기록 선택 동작은 보존한다.
- **정확성 및 데이터 — PASS (합성):** 같은 공급원/작품 키 안에서 가장 최근 기록이 대표인지, 다른 작품이 더 최근이면 그룹 순서가 바뀌는지, 기존 배열과 레코드가 그대로인지 추가 검사했다. 기존 시즌·연도·형식·공급원 ID 분리와 대량 선택 중 묶기 비활성 검사를 유지했다.
- **검사 — PASS:** `tests/patch03-history-grouping-candidate.test.cjs` 6/6, `node --check patches/patch03/modules/history-grouping.js`, `git diff --check` 통과. 고정 해시 v0.5.67 공식 ASAR를 읽기 전용으로 확인하고 네 후보 생성기 합성 구성 검사가 실행됐다.
- **등록 및 실사용 — NOT_TESTED:** 이 후보는 테스트/격리 등록 후보이며 운영 registry에 올리거나 설치 가능 상태로 바꾸지 않았다. 최신 전체 `npm test`는 954건 중 929 통과, 3 실패, 22 skip으로 종료 코드 1이다. 세 실패는 sandbox 임시 경로에서 테스트용 symbolic link를 만들 때의 `EPERM`이며 제품 assertion을 완화하지 않았다. 실제 LilacAnime history 화면·GUI, 생성 ASAR 설치 및 원복은 미검증이다.

## v0.2.4 기록 식별 및 방영표 정렬 후보 확장 — 2026-12-28

- **시청 기록 — PARTIAL / 검증 후보:** `history-grouping.js`는 내부 이어보기 경로에서 이미 저장하는 `anilist:<id>` 또는 `mal:<id>` 형식의 검증된 `workIdentityKey`를 사용해 같은 작품이 다른 공급원에 있어도 묶는다. 외부 키가 없으면 기존 공급원 범위 작품 ID로만 묶는다. 두 경로 모두 정규화된 시즌·연도·형식이 다르면 분리하고 제목만 같은 기록은 연결하지 않는다. 시청 기록 배열이나 진행률은 수정하지 않는다.
- **요일별 방영표 — PARTIAL / 검증 후보:** `weekly-schedule-sort` 모듈을 Patch 03 격리 후보 registry 및 공통 text-edit 생성 경로에 연결했다. 기본 순서, 방영 시간, 회차 번호, 공급원에 실제 포함된 조회/인기도, 평점, 명시적 업로드 시각 정렬을 제공한다. 데이터가 없는 정렬은 비활성화하고 기본 순서로 표시하며, 저장된 선택은 provider response가 정보를 제공하지 않는 동안 지우지 않는다. 이미 받은 일정 배열만 정렬해 IPC와 네트워크 요청을 추가하지 않는다. 원본 순서를 바꾸지 않고 동률은 안정적으로 유지한다.
- **고정 원본 통합 및 범위:** v0.5.67 공식 ASAR의 고정 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`를 읽기 전용으로 확인한 뒤, 기존 네 후보와 신규 방영표 후보를 메모리 안에서 함께 적용해 HTML/renderer/helper 충돌, 정확한 anchor, 입력 불변성 및 원본 줄바꿈을 검사했다. 생성 ASAR 파일은 만들지 않았고 적용 가능한 설치 후보로 등록하지 않았다.
- **검사 — PASS (Node/정적):** history 및 weekly sort 후보와 기존 장르·태그·홈 드래그 후보의 집중 검사 29/29 PASS. 신규 history cross-provider identity 및 최신 회차 검사 7/7, 방영표 정렬 후보 검사 4/4가 포함된다. 신규 JS 파일 `node --check`와 `patch03_registry_candidates.rs` `rustfmt --check`도 통과했다. Cargo test는 이번 변경에서 실행하지 않았다.
- **기존 Patch 03 운영 경계 — PASS (Node/계약):** `tests/patch03-global-integration.test.cjs`와 `tests/patch03-clean-source.contract.test.cjs`는 92건 중 75 pass, 0 fail, 17 skip다. skip는 명시적 source-root/ASAR 입력이 없는 계약 검사다. `git diff --check`도 통과했다.
- **성능 — Node 합성 측정:** 같은 100/500/1,000/5,000개 방영 일정 입력을 5회 워밍업 후 15회 중앙값으로 측정했다. 기본 공급원 순서는 0.001/0/0/0.001ms, 평점 정렬은 0.059/0.142/0.314/1.210ms였다. 이는 Node 함수 시간이며 Electron 표시 시간, CPU/RAM 또는 실제 공급원 응답 비용이 아니다. optional sort의 비용 측정이고 이전 코드보다 빨라졌다는 주장은 하지 않는다.
- **전체 회귀 — PARTIAL:** 최신 `npm test`는 959건 중 934 pass, 3 fail, 22 skip으로 종료 코드 1이다. 세 실패는 `tests/dino-manager-ui.test.cjs` 및 `tests/subtitle-formats.test.cjs`의 임시 fixture symbolic link 생성에서 발생한 sandbox `EPERM`이다. 보호 검사를 완화하거나 우회하지 않았다.
- **제품 영역 및 차단:** Patch 01·02의 기존 dirty 변경은 보존했고 이 증분에서 그 코드는 수정하지 않았다. 실제 GUI, 실시간 공급원/AniList, 재생, 자막, ASS 및 시크바 미리보기는 NOT_TESTED다. 격리 설치·복원, 최신 생성 ASAR 및 Rust 후보 registry 실행도 BLOCKED/NOT_TESTED이며 Cargo test와 Electron GUI는 실행하지 않았다. Patch 03 production registry는 비어 있고 `NOT_REQUIRED`; 새 후보는 격리 검증 후보 상태만 유지한다.
- **보호 및 게시:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current` 및 기존 변경/미추적 자료를 수정·삭제하지 않았다. 사용자가 지정한 보류에 따라 stage/commit/push/package/tag/release를 하지 않았다.
## v0.2.4 게시 보류 훅 보강 및 후속·관련 작품 후보 — 2026-12-28

- 전역 완료 훅의 보류 문형 누락을 수정했다. “별도 승인 전까지 진행하지 않는다”와 같은 현재 사용자 지시는 이제 게시 보류로 기록되고, 승인 이후 게시하라는 긍정 조건은 보류로 오인하지 않는다. 프롬프트 본문은 상태 파일에 저장하지 않는다. 전역 훅 단위 검사 66/66 통과.
- Patch 03 후보 기능을 추가했다. 고정된 v0.5.67 공식 화면에 이미 제공되는 관계 자료만 사용하여 SEQUEL, PREQUEL, SIDE_STORY 등 관계를 한국어로 표시하고, 확인된 관계 순서를 우선 후속작부터 정렬한다. 정확한 안정 ID만 그룹 안에서 중복 제거하며 제목만 같거나 서로 충돌하는 ID는 보존한다. 공급원 조회, IPC, 네트워크, 재생 상태 및 사용자 기록을 변경하지 않는다.
- UI에는 기존 관련 작품 rail을 대상으로 제목 계층과 간격을 정리하고 좁은 창의 카드 폭을 줄이는 제한된 스타일을 적용했다. 새 helper 및 CSS를 공식 app.js 앞에 로드하고 세 개의 호스트 anchor를 정확히 한 번씩 검증한다. 화면은 코드 및 합성 renderer contract로만 검사했으며 실제 LilacAnime 캡처는 없다.
- 새 후보는 isolated-validation-candidates 경로에만 연결했다. Rust 소스의 검증 후보 목록은 기존 5개에서 6개로 확장했고 production registry는 여전히 비어 있다. Cargo 테스트는 실행하지 않아 Rust 런타임 등록은 미검증이며 설치 가능 상태로 승격하지 않았다.
- 검사: 새 후보 및 기존 Patch 03 후보·통합 suite 125건 중 108 통과, 0 실패, 17 skip. Skip는 source-root/ASAR 입력을 요구하는 기존 계약 검사다. 최신 전체 npm test는 종료 코드 0, 963건 중 941 통과, 0 실패, 22 skip. 관련 JS 구문, 변경 Rust 파일 rustfmt --check 및 git diff --check 통과.
- 성능: 동일 Node 입력, 5회 워밍업 후 15회 중앙값으로 기존 관계 그룹화와 최종 후보를 비교했다. 20/50/100/500/1,000/5,000개에서 기존은 0.015/0.032/0.041/0.207/0.455/1.988ms, 후보는 0.041/0.063/0.101/0.480/0.910/4.420ms였다. 후보는 안정 ID와 관계 정렬을 추가하므로 함수 처리 비용이 늘었다. 이는 Node 합성 측정이며 Electron UI 성능이나 체감 개선 수치가 아니다. 실제 관련 자료는 보통 소규모이며 실제 앱 측정은 미검증이다.
- 공식 원본 ASAR은 테스트에서 고정 SHA-256 5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786으로 읽기 전용 확인했다. 생성 ASAR, 후보 지문 등록, 설치·전환·복원, Rust Cargo test, Electron GUI, 실제 관련 작품 연결, AniList·공급원 서비스, 영상·자막 및 Updater는 이번 작업에서 실행하지 않았다. Cargo 전체 테스트는 마지막 기록된 shared target/sccache 차단 이후 새 근거가 없어 재시도하지 않았다.
- Patch 01·02는 이번 증분에서 수정하지 않았다. 실제 D:\LilacAnime, 사용자 프로필, v0.2.3 release/current, 기존 복구 및 미추적 자료는 유지했다. 사용자의 별도 승인 전 게시 보류를 적용해 staging, commit, push, 정식 패키징, tag 및 release는 하지 않았다.

## v0.2.4 KST 방영일·자막 조회·시크바 시간 안내 — 2026-12-28

- **요일별 일정 정확성 — COMPLETE (Node):** `src/weekday-schedule.js`가 호스트 PC의 현지 시간대 대신 `Asia/Seoul` 달력으로 방영 요일과 분기별 캐시 키를 계산한다. UTC 날짜와 서울 날짜가 다른 일요일 23:59/월요일 00:00 경계, 초 단위 timestamp, 서울 자정의 분기 변경을 고정 사례로 검사했다. 실제 공급원 일정과 Electron 화면은 별도 검증하지 않았다.
- **온라인 자막 조회 — PARTIAL (합성 요청 경로):** 선택한 우선 공급원을 먼저 조회하고 정확한 미일치 또는 오류 뒤에만 다음 공급원으로 넘어간다. 성공하면 뒤 공급원 요청을 중단한다. 동시 회차 요청과 오래된 재생 응답 차단, 성공 결과·회차별 상태 TTL 15분, 회차 상태 최대 500개, 검색 작업 최대 64개 경계를 유지한다. mock 성공 경로의 요청 수는 기존 일괄 3회 대신 1회이며, 이는 요청 횟수 회귀 검사이지 실서비스 응답시간 측정은 아니다.
- **플레이어 seek 안내 — PARTIAL (제품 코드·합성 renderer 계약):** 재생 진행 막대 hover 및 키보드 focus에 예상 시각 텍스트를 표시한다. 포인터 hover는 `video.currentTime`을 바꾸지 않고, range input 조작만 실제 seek를 수행한다. 프리뷰 노드는 스크린리더에서 숨기고 range의 기존 접근성 이름을 유지한다. 영상 장면 썸네일은 제공하지 않으며 실제 LilacAnime 화면은 캡처하지 않았다.
- **회귀 검사 — PASS:** 전체 `npm test` 969건: 947 pass, 0 fail, 22 skipped. KST 경계, 자막 순차 fallback/캐시 만료, seek 시각 계산 및 hover 비시크 동작의 회귀 사례가 포함된다. `node --check` 대상 파일들과 `git diff --check`도 통과했다. Skip는 생성 preview ASAR 등 외부 입력이 있어야 하는 기존 조건부 검사이며 이번 실행에서 실제 ASAR가 생성된 것은 아니다.
- **검증 범위 — NOT_TESTED:** 최신 ASAR 생성·지문, 공통 트랜잭션 적용/복원, 실제 GUI/CDP, 라이브 공급원·AniList, 실제 자막 제공, 영상 재생, Electron 성능/CPU/RAM, 관리자 및 공개 Updater 교체는 실행하지 않았다. 따라서 해당 실사용 기능과 시각 디자인은 완료 처리하지 않는다.
- **Rust 관리자 테스트 — BLOCKED:** 공용 Cargo 설정을 읽어 target을 `D:/Codex-Coding-Folder/tools/rust/target`으로 확인하고 `CARGO_INCREMENTAL=0`을 적용했다. `cargo +1.100.1-x86_64-pc-windows-msvc test --bin dino-native-manager --features isolated-validation-candidates --locked --offline patch03_registry_candidates::tests`는 `D:/Codex-Coding-Folder/tools/rust/target\debug\.cargo-build-lock` 열기 `Access denied (os error 5)`로 시작 전에 중단됐다. 권한, 잠금 파일 또는 target 위치를 바꾸지 않았다. Rust 소스는 이 상태로 미검증 상태를 유지한다.
- **보호 및 Git — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 `release/current`와 기존 검증·복구 자료를 건드리지 않았다. 기존 미커밋 변경 및 미추적 자료를 유지했고 staging/commit/push/package/tag/release는 하지 않았다.

## v0.2.4 KST 주간 방영표 런타임 및 패키지 경계 안정화 — 2026-12-29

- 요일 변경 — COMPLETE (Node renderer): 주간 화면의 달력 계산을 서울 민간 날짜로 고정하고 서울 자정마다 오늘 표시를 갱신한다. 사용자가 오늘 탭을 따라가던 중 자정이 되면 새 요일 일정을 다시 조회하며, 다음 주로 넘어갈 때 선택 요일도 새 주에 맞춰 갱신한다. 선택한 공급원을 요청 시점에 캡처하고 요청 중 공급원이 바뀌면 오래된 응답을 버린다. 화면 종료 시 자정 타이머를 해제한다.
- 패키지 경계 — COMPLETE (source contract): 달력 helper를 새 weekly-schedule-calendar.js 리소스로 분리하지 않고 기존 src/weekly-schedule.js에 포함했다. 공식 앱의 기존 HTML/ASAR 자원 목록에 새 리소스를 추가하지 않아도 된다. Node 테스트에서는 renderer DOM 초기화 없이 같은 helper를 불러오며, 합성 renderer 검사는 helper가 window에 스스로 등록되는 것을 확인한다.
- Patch 03 일정 정렬 후보 — PARTIAL: weekly-schedule-sort.candidate.cjs를 기존 및 현재 KST renderer 구조에서 적용할 수 있도록 호스트 anchor 처리를 맞췄다. 후보는 테스트/격리용이며 production registry 등록이나 설치 가능 승격은 하지 않았다.
- 공급원 작품 연결 — COMPLETE (Node): 외부 작품 ID가 없는 경우 TV, OVA, ONA, Special 형식을 별도 그룹으로 비교한다. 기존에는 OVA/ONA/Special을 모두 series로 취급해 같은 제목·연도만으로 다른 형식을 연결할 수 있었다. 동일 AniList ID가 있는 연결은 기존 권위 기준을 유지한다.
- 접근성 — COMPLETE (Node renderer): 주간 일정 카드의 접근성 이름에 화면에 보이는 회차, 자막 track, 공급원 메모 및 장르를 넣어 시각 정보가 스크린리더 이름에서 빠지지 않게 했다.
- 검사 — PASS: 집중 일정·공급원·분기·후보 검사 32/32 통과. 최종 전체 npm test: 976건, 954 통과, 0 실패, 22 skip. 변경 JS node --check 및 git diff --check 통과. 공식 v0.5.67 원본 ASAR의 고정 SHA와 후보 anchor 검사는 기존 후보 회귀 검사에서 읽기 전용으로 확인됐다.
- 전체 검사 변동 — NOTE: 같은 작업의 앞선 기본 병렬 npm test 1회에서 기존 download-manager HLS fixture가 fetch failed로 실패했다. download-manager 단독 13/13 통과 후 전체 npm test를 재실행해 976건, 954 통과, 0 실패, 22 skip을 확인했다. 첫 실패 원인은 재현되지 않아 미확정으로 둔다.
- 화면·실서비스·패키지 적용 — NOT_TESTED: 실제 LilacAnime GUI/CDP 화면, 라이브 공급원, 생성 ASAR, 후보 지문 등록, 설치·전환·복원 및 Electron 성능은 이번 변경에서 검증하지 않았다. DINO_OFFICIAL_SOURCE_ROOT, DINO_COMBINED_PREVIEW_ASAR, DINO_PATCHED_ASAR가 설정되지 않아 최신 생성 ASAR는 만들지 않았다.
- 다른 영역 — NOT_TESTED: 이 증분에서는 Patch 01 검색, Patch 02 분류/Adult Catalog, AniList 실서비스, 자막·ASS, 관리자 GUI 및 Updater 동작을 새로 바꾸거나 실사용 검증하지 않았다. 기존 Patch 03 운영 registry는 비어 있는 NOT_REQUIRED 상태로 둔다.
- 보호 및 Git — PRESERVED: 실제 D:\LilacAnime, 사용자 프로필, v0.2.3 release/current, 초기 13개 미정리 항목을 수정·삭제·스테이징하지 않았다. 새 변경도 스테이징하지 않았다. 이번 요청의 게시 절차에 따라 별도 범위 승인 전까지 commit/push/package/tag/release를 보류한다.

## v0.2.4 자막·플레이어 기능 경로 및 검증 하네스 보완 — 2026-12-29

- **회차 자막 확인 — PARTIAL (제품 코드 + Node 통합 계약):** 회차·시즌·공급원·sub/dub 형식을 키에 포함하는 메타데이터 전용 확인 경로를 추가했다. 자막 본문을 내려받지 않으며, 화면 작업 최대 동시 2건, TTL 10분·LRU 256개, 중복 요청 공유, 직접 선택 회차 우선순위, 소유자별 취소와 늦은 응답 무시를 적용한다. 검색 실패와 HTTP 오류는 “자막 없음”으로 바꾸지 않고 미확인/오류 상태를 유지한다. 실제 공급원 요청 및 화면 동작은 NOT_TESTED다.
- **ASS 사용자 스타일 — PARTIAL (옵트인 소스 기능 + 문법 fixture):** 기본값은 꺼짐이다. 사용자 자막 파일에만 적용하며 main IPC가 userData/subtitles 실경로와 8 MiB 상한을 확인한다. 기본 스타일의 일반 대사 중 레이어 0, 이름/효과가 없고 복합 ASS 태그가 없는 이벤트만 별도 스타일로 바꾼다. 간판·가사·카라오케·루비·위치/이동·회전·애니메이션 및 알 수 없는 표현은 원본을 유지한다. 원본색 존중, 글꼴/크기/굵기/테두리/그림자/위치 설정을 반영하고 원본 renderer로 복구할 수 있다. 실제 JASSUB 렌더링은 NOT_TESTED다.
- **플레이어 탐색 단축키 — COMPLETE (Node 동작 검사):** ←/→ 기본값을 유지하며 재생 설정 두 곳에서 문자 키/←/→를 지정·초기화할 수 있다. 기존 재생·자막 키, 두 방향 간 충돌, modifier 및 반복 입력을 막고 잘못되거나 중복된 저장값은 기본 키로 되돌린다. 입력·버튼 포커스, 설정 시트 및 IME 조합 중에는 seek하지 않는다. 기존 seek 시간 설정을 그대로 사용한다. 실제 화면/키보드 조작은 NOT_TESTED다.
- **시크바 장면 미리보기 — NOT_IMPLEMENTED:** 공급원 또는 플레이어가 안전하게 제공하는 시간별 썸네일 근거를 이번 검사에서 확보하지 않았다. 숨은 플레이어/영상 다운로드/디스크 캐시는 추가하지 않고 기존 시각 미리보기를 시간 표시만 하는 경로로 유지했다.
- **Patch 01 및 02 — PARTIAL / 이번 증분에서 알고리즘 변경 없음:** 기존 검색 취소·공급원·작품 식별 및 AniList·분류·수동 결정 보호 검사가 전체 Node suite에서 통과했다. 이번 변경에서 새 검색/분류 정확도 개선을 주장하지 않는다. 실제 공급원 검색, 실제 AniList, 영상 재생 및 라이브러리 반영은 NOT_TESTED다.
- **Patch 03 및 패키지 소속 — PARTIAL:** 자막/ASS/탐색 기능은 현재 제품 소스 및 main/preload/renderer 경로에 추가했으나 운영 Patch 03 registry에 등록하거나 설치 가능 상태로 승격하지 않았다. Patch 01·02와 조합된 생성 ASAR 및 공통 트랜잭션 검증은 NOT_TESTED다.
- **ASAR 및 실제 GUI — BLOCKED / NOT_TESTED:** 공식 v0.5.67 원본 `validation-evidence/lilacanime-v0.5.67-official-source/app.asar` SHA-256은 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`으로 확인했다. 기존 격리 사본도 같은 SHA다. `DINO_PREVIEW_ASAR`, `LILAC_FUNCTIONAL_ASAR_PATH` 등 ASAR 경로 환경값이 없고 생성 preview가 없어 package-boundary 검사 2건은 조건부 skip됐다. 공식 원본은 읽기만 했고 새 ASAR를 만들거나 앱을 실행하지 않았다.
- **검사 — PASS (Node):** 자막/ASS/플레이어 집중 검사 62/62, `tests/community-search.test.cjs` 17/17, 최종 `npm test` 994건 중 972 pass, 0 fail, 22 skip. 첫 전체 실행의 단일 실패는 VM fixture가 실제 `anissiaFetch` 의존 함수(`providerSearchTimeoutSignal`, `awaitProviderRequest`)를 로드하지 않은 테스트 격리 결함이었다. harness가 production helper를 포함하도록 보완했고 단독 및 전체 실행에서 통과했다. JS 구문 검사와 `git diff --check`도 통과했다.
- **성능·라이브·GUI — NOT_TESTED:** 동일 조건의 전후 성능 수치, Electron CPU/RAM/렌더 시간, 공급원/Anilist 라이브 요청, 실제 subtitle availability UI, 화면 캡처, 실제 ASS 표현 및 접근성 검증은 확보하지 않았다. Node test 실행시간을 앱 성능으로 해석하지 않는다.
- **보호 및 Git — PRESERVED:** 실제 `D:\LilacAnime`, 사용자 프로필, v0.2.3 release/current, 공식 원본 및 기존 미정리·미추적 자료를 변경/삭제하지 않았다. 현재 기준 HEAD는 `d0d111ca727272ff7663fc4f03eb15409cdc0354`다. 이 요청 §16의 범위별 사용자 승인 조건에 따라 이번 변경은 커밋/푸시하지 않았다.

## v0.2.4 공식 v0.5.68 대응 조사 및 Patch 01 경계 보완 — 2026-12-29

- **공식 릴리스 근거 — 확인:** 공식 GitHub 릴리스의 최신 버전은 v0.5.68이다. Windows 설치 자산 API digest는 `e34e91f55034f7aeaac4742f92afaedf6ade0de789291bb49084c39b07a93b97`로 확인했다. 설치 EXE는 내려받거나 실행하지 않았다. 릴리스 설명과 v0.5.67→v0.5.68 변경에는 플레이어 헤더 범위, 단독 작품 제목 매칭, 재생 failover 및 일부 자막/카탈로그 변경이 포함된다.
- **Patch 01 제품 변경 — PARTIAL:** 플레이어 요청 헤더를 현재 LilacAnime 메인 창의 XHR/media 요청과 선택된 스트림에서 관측하거나 HLS manifest가 참조한 origin으로 제한했다. 다른 origin에는 Cookie/Authorization을 전달하지 않고, `stream:use`는 메인 창 sender만 받는다. renderer는 최종 선택된 공급원 stream을 재생 직전에 활성화해 서버 선택과 헤더 상태가 어긋나지 않게 했다. 검증된 작품 식별 기준은 바꾸지 않았다.
- **단독 작품 번역 제목 — PARTIAL:** Movie/Film/OVA/OAD/Special/Music은 TMDB 영화 검색의 정규화된 정확 제목만 채택하고 시리즈 검색 결과를 fallback으로 연결하지 않는다. 단독 작품 캐시 키를 구분하고 이전 시리즈 번역 제목이 단독 작품에 남지 않게 갱신한다.
- **집중 검사 — PASS:** 관련 Node 검사 30/30, 변경 JS 구문 검사가 통과했다. `git diff --check`도 통과했으며 기존 CRLF 변환 안내만 출력했다. 화면/성능 측정 결과를 주장하지 않는다.
- **패키지 및 실사용 — NOT_TESTED:** 로컬 공식 v0.5.67 ASAR와 격리 복사본은 읽기 전용으로 SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` 일치를 확인했다. v0.5.68 ASAR는 로컬에 없어 최신 원본 기반 ASAR 생성, v0.5.68 패키지 경계, 실제 GUI/CDP, 실시간 공급원 및 재생은 확인하지 못했다. 따라서 v0.5.68 호환 완료로 판정하지 않는다.
- **보호 및 게시 — PRESERVED:** 실제 설치본/프로필, v0.2.3 `release/current`와 기존 미정리 파일은 변경·삭제·스테이징하지 않았다. 현재 요청 문서의 별도 범위 승인 조건에 따라 commit/push/package/tag/release는 진행하지 않았다.

## v0.2.4 통합 변경의 게시 전 집중 검사 — 2026-12-29

- **Node — PASS:** 변경 기능 집중 실행 133 tests, 131 pass, 0 fail, 2 skip. Skip는 `DINO_PREVIEW_ASAR`가 없어 실행되지 않는 생성 ASAR 계약 2건이다. 변경 JS `node --check`와 `git diff --check` 통과.
- **생성 ASAR 통합 — BLOCKED:** `tests/integrated-search.electron.cjs`가 `dist/win-unpacked/resources/app.asar` 부재로 시작하지 못했다. v0.5.68 ASAR도 확보되지 않아 최신 원본 기반 UI/패키지 검증은 미완료다.
- **Rust — NOT_TESTED:** 공용 `D:\Codex-Coding-Folder\tools\rust\target`, MSVC 1.100.1, `CARGO_INCREMENTAL=0`을 사용해 `cargo test --test selected_composition_matrix_e2e`를 시도했다. 출력 없이 1분 이상 대기해 중단했고 결과를 얻지 못했다. `rustfmt`는 현재 toolchain에 component가 없어 실행 불가였다. Rust 변경의 컴파일·통합 테스트 완료를 주장하지 않는다.
- **게시 범위:** 사용자가 이번 게시 보류를 해제하고 진행하라고 확인했다. 제품/테스트 변경만 선택하고 workflow, companion prototype 설명 및 `docs/verification` 화면 자료는 제외한다. 패키징·태그·공개 릴리스는 포함하지 않는다.

## v0.2.4 v0.5.68 Linkkf DNS fallback 호환 보완 — 2026-12-29

- 공식 v0.5.68 소스 비교에서 Linkkf DNS 오류를 별도 `LINKKF_DNS`로 분류하고 Adult Catalog가 LinkAni 분류/목록을 이용하는 동작을 확인했다. v0.5.67 기반 로컬 코드에는 이 경로가 없었다.
- `electron/main.cjs`는 중첩 `cause`/`AggregateError`까지 순환 방지와 깊이 제한을 두고 ENOTFOUND/EAI_AGAIN을 탐지해 한 번만 요청한 뒤 `LINKKF_DNS`로 반환한다. HTTP 503은 기존 3회 제한 요청 정책을 유지하면서 `LINKKF_HTTP`와 상태 코드를 전달하며, 시간 초과는 `LINKKF_TIMEOUT`으로 구분한다. `electron/catalog-browser.cjs`는 DNS 오류에만 기존 LinkAni 분류와 목록 fallback을 사용한다.
- 동시 분류 초기화와 목록 조회가 하나의 Linkkf 분류 확인 및 하나의 LinkAni 분류 요청을 공유하는 회귀 검사를 추가했다. UI는 기존 `taxonomy.note` 및 결과 상태 영역으로 fallback 출처를 표시한다.
- 집중 검사 19/19 통과, 변경 파일 `node --check` 및 `git diff --check` 통과. 실제 DNS 장애·공급원/GUI, 최신 v0.5.68 ASAR 검증은 NOT_TESTED다.
- 기존 36개 파일 게시 승인은 이 후속 변경의 게시 승인이 아니었다. 이후 사용자가 새 개발 변경에 대한 일반 main 커밋·푸시 정책을 명시했다.

## v0.2.4 Patch 01/02 검색 캐시 및 설정 경합 보완 — 2026-12-29

- **Patch 01 — PARTIAL:** AniList/TMDB 제목 변형 요청을 정규화 제목 키로 공유해 대소문자·공백만 다른 동시 조회의 중복 요청을 줄인다. 실제 조회 문자열은 그대로 전달하며 매핑 revision 변경 시 기존 무효화 동작을 유지한다.
- **Patch 02 — PARTIAL:** Adult Catalog가 닫힌 동안 자동 메타데이터 설정이 바뀌어도 기존 페이지를 무효화한다. 다음 화면 진입 전까지 새 요청은 시작하지 않는다. 설정을 끄는 동안 진행 중인 페이지 요청은 취소·무효화한다.
- **집중 검사 — PASS:** `integrated-search.test.cjs`, `adult-catalog-metadata.test.cjs`, `catalog-browser.test.cjs`, `linkkf-dns-fallback.test.cjs` 합계 121 tests, 119 pass, 0 fail, 2 skip. Skip는 생성 ASAR 입력이 필요한 두 계약 검사다. 변경 JS 구문 검사와 `git diff --check` 통과.
- **실제 UI/서비스/패키지 — NOT_TESTED:** 실제 LilacAnime 화면, 실시간 AniList/TMDB 및 공급원, v0.5.68 ASAR 생성·적용은 확인하지 않았다.
- **Git — PUSHED:** 당시 `git ls-remote`는 DNS 오류를 냈지만 이후 일반 푸시에 성공했다. 커밋 `8a44c2722917a9bfeb85520dab1c2153a9b105b3`와 GitHub `main` SHA 일치를 확인했다.

## v0.2.4 Patch 03 패키지 사전검사 정합성 보완 — 2026-12-29

- **무결성 — PASS:** `patches/patch03/manifest.json`의 `src/integrated-search.js` SHA-256을 현재 소스와 일치시켰다. `scripts/dino-release-preflight.cjs`는 누락됐던 `electron/dino-korean-search.cjs`와 `electron/provider-catalog-jobs.cjs`도 임베드·해시·구문 검사에 포함한다.
- **집중 검사 — PASS:** `node scripts/dino-release-preflight.cjs` 통과. 총 249건 중 248 pass, 0 fail, 1 skip이며 미지정 source/ASAR가 필요한 계약 검사 1건만 생략됐다. 별도 Patch 03 후보 테스트는 25건 중 8 pass, 0 fail, 17 skip이다. 이 실행에서는 고정 v0.5.67 원본 후보 변환/조합 검사가 통과했고 나머지 source-contract 검사는 명시적 source root/ASAR가 없어 skip됐다.
- **Rust 후보 안전 검사 — PASS:** 초기 호출은 샌드박스에서 공용 target lock 접근이 거부됐고, 첫 개발환경 호출은 `link.exe` 미로딩 및 feature 미지정으로 실제 대상 테스트를 실행하지 못했다. 승인된 `dev-env.ps1`, MSVC linker, 공용 target, `CARGO_INCREMENTAL=0`, `isolated-validation-candidates` feature를 사용해 registry 범위 중첩 거부 검사 1/1을 통과했다. transaction 테스트는 원래 OS Temp fixture가 strict validation-evidence 경계에 거부되는 하네스 문제를 드러냈다. 수정 후 자기 소유의 고유 `validation-evidence` 하위 fixture와 프로필을 사용해 적용·전환·복원 테스트 1/1을 통과했다. 안전 검사는 완화하지 않았고 fixture는 테스트 종료 때 정리했다. 이 테스트 빌드에서 dead-code 경고 127개가 출력됐으나 기준 빌드와 비교하지 않아 신규 여부는 미확정이다.
- **범위와 제한:** 일반 프리뷰와 정식 패키지 상태는 변경하지 않았다. 실제 GUI, v0.5.68 ASAR 생성 및 설치 검증은 실행하지 않았다. Cargo.lock, workflow, companion 안내문과 화면 증거는 별도 미추적 자료로 보존한다.

## v0.2.4 공식 v0.5.68 개발 프리뷰와 Patch 03 후보 검증 — 2026-12-29

- **공식 입력 — PASS:** 공개 v0.5.68 설치 파일의 SHA-256 `E34E91F55034F7AEAAC4742F92AFAEDF6ADE0DE789291BB49084C39B07A93B97` 및 설치 프로그램을 실행하지 않고 추출한 공식 `app.asar` SHA-256 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`를 확인했다. 내부 패키지 버전은 `0.5.68`이다.
- **Patch 01·02 생성 — PASS / 설치 불가 프리뷰:** 확인된 공식 ASAR를 입력으로 Patch 01 `A61CE9F603F00510B3F77DD956C4B6A1BC479E55EE644488C90035A9CE32F359`, Patch 02 `82287482545980D36F11C2296F5A8DBD5AD2CBF5D964F6E9C4B5A778FE42F65B`, 01+02 `B8C78D203CD166C833124A87459639CD751668B3C8AAB495AF3B7B8B3F4AE2D2`를 생성하고 package version 및 변경 JavaScript 구문을 확인했다. 세 프리뷰 모두 `installable=false`, `UNREGISTERED_PREVIEW`다.
- **Patch 03 후보 조합 — PASS / 합성 ASAR 변환:** 여섯 격리 검증 후보(장르·태그 한글화, 홈 rail 드래그, 시청 기록 묶기, 주간 일정 정렬, 관련 작품)를 실제 v0.5.68 ASAR 구조에 적용하는 후보 변환을 검사했다. `tests/patch03-history-grouping-candidate.test.cjs`는 고정 SHA와 버전을 구분하도록 확장됐고 7/7, `node --check`, `git diff --check`가 통과했다. `patches/patch03/manifest.json`의 기존 runtimeModules 7개 파일 존재 및 개별 SHA 일치도 확인했다.
- **공식 기능 중복 확인 — 소스 구조 검사:** v0.5.68에는 주간 일정, 관련 작품, seek 간격/키보드 조작, 자막 트랙 UI가 이미 존재한다. 시청 기록 그룹 컨트롤과 주간 정렬 컨트롤은 확인되지 않았다. 고정 v0.5.68 통합 검사는 이 기존 기능을 보호하고 그룹화·정렬 후보가 중복 control을 추가하지 않는지 검사한다. 화면 동작 자체는 검증하지 않았다.
- **합성 Electron — BLOCKED:** 새 01+02 v0.5.68 preview는 manager `verify-combined-preview`에서 공식 원본/결과 SHA가 일치했고 `installable=false`였다. 해당 ASAR로 `tests/integrated-search.electron.cjs` 실행 시 출력 없이 종료 코드 `-2147483645`(0x80000003)를 반환해 renderer assertion까지 도달하지 못했다. 같은 실행은 반복하지 않았다. Application Error/WER 읽기는 Windows `Get-WinEvent`의 `Unauthorized operation`으로 차단돼 호출 스택이나 faulting module을 얻지 못했다. 검사 후 생성한 preview 디렉터리만 제거했으며 공식 원본 fixture는 유지했다.
- **공통 설치 트랜잭션 — BLOCKED:** 개발 전용 관리자에서 두 후보의 격리 적용을 시도했으나 공식 원본 백업 확정이 `Access denied (os error 5)`로 중단됐다. 이는 적용 성공이나 원본 복원 검증으로 간주하지 않는다. 실패 후 fixture ASAR는 공식 원본 SHA와 같고 프로필 sentinel도 유지됐다. 같은 조건의 적용은 반복하지 않았다.
- **추가 환경 증거:** 같은 격리 백업 폴더에서 별도 임시 파일 두 개로 하드링크 기능만 검사했을 때 Windows `fs.linkSync`가 `EPERM`을 반환했다. probe 파일은 제거했고 ACL에는 현재 계정의 수정 권한이 있었다. 이 결과는 트랜잭션의 hard-link 게시 오류와 일치하지만, 정책 또는 파일시스템 중 어느 쪽이 거부했는지는 확정하지 않았다. 하드링크 보호를 우회하는 대체 게시 경로는 추가하지 않았다.
- **실사용 — NOT_TESTED:** 공식 v0.5.68 앱·renderer GUI, 실제 공급원 및 AniList, 재생·이어보기, Patch 03 설치 후 동작은 확인하지 않았다. 일반 설치 경로는 기존 v0.5.68 등록/호환성 검증을 통과하지 않았으며 정식 설치 가능 상태로 승격하지 않았다. Patch 03 운영 registry는 비어 있고 `NOT_REQUIRED`다.
- **범위:** 실제 설치본과 사용자 프로필은 사용하거나 변경하지 않았다. 이 증분에서 Patch 01·02 제품 로직은 바꾸지 않았다. 기존 미추적 workflow, companion 문서, 화면 자료, Cargo.lock 및 무관한 vendor build script 변경은 staging하지 않았다.

## v0.2.4 Patch 03 v0.5.68 개발 프리뷰 생성 경로 — 2026-12-29

- **제품 연결 — PARTIAL:** 격리 전용 `export-validation-candidate-preview` 명령을 native manager에 연결했다. 공식 v0.5.68 버전과 고정 ASAR SHA를 모두 확인한 뒤, 선택한 Patch 03 candidate registry 모듈을 registry의 적용 순서·anchor·의존성·충돌 검사를 통해 준비한다. ASAR는 새 출력 폴더에만 생성하며 설치본, 백업, ledger 저장소, 프로필은 수정하지 않는다. 생성 영수증은 `registered=false`, `installable=false`로 고정한다. 일반 운영 registry는 그대로 비어 있다.
- **실제 프리뷰 — PASS:** 공식 v0.5.68 source `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 장르 한글화와 카탈로그 태그 한글화 후보를 함께 선택했다. 생성 ASAR SHA-256은 `8DC19A900F8D63D544C69DC47938358FF042CCE6B4083A4773AA55C549BE3402`다. 영수증 ledger에서 두 모듈을 확인했고 `electron/catalog-browser.cjs`, 두 helper, `src/app.js`, `src/index.html`, `src/weekly-schedule.js` 등 6개 변경 파일을 확인했다. 생성기가 변경 파일 내용과 ASAR의 나머지 전체 파일 바이트를 검증했다. 산출물은 설치하지 않았다.
- **집중 검사 — PASS:** 신규 Rust identity/diff 단위 검사 2/2. 같은 validation 전용 기능으로 MSVC 개발 바이너리를 빌드하고 실제 프리뷰 생성도 완료했다. 첫 Cargo 호출은 샌드박스에서 공유 target lock 접근 거부를 받았고 승인된 기존 shared-target 경로로 재실행했다. `CARGO_INCREMENTAL=0`; target 삭제·이동은 하지 않았다.
- **도구/미검증:** 현재 stable MSVC toolchain에 rustfmt component가 없어 `rustfmt --check`는 실행할 수 없었다. 실제 Electron 화면/기능, 공급원·AniList, 관리자 GUI 조작, 공통 설치·복원 트랜잭션은 검증하지 않았다. `candidate.asar`는 세션 task-temp에만 생성했다. Patch 01·02 제품 로직은 이 증분에서 변경하지 않았다.
- **보호/Git:** v0.5.68 official source만 읽었다. 실제 LilacAnime, 사용자 프로필, v0.2.3 배포 산출물은 변경하지 않았다. 기존 무관한 미스테이징·미추적 파일은 그대로 두었다.

## v0.2.4 Patch 01 검색 정규화 및 Patch 03 v0.5.68 모듈 조합 — 2026-12-30

- **Patch 01·02 비교 키 — COMPLETE (Node):** 통합 검색 식별/중복 조회 키, Adult Catalog 제목·검색 키, 시청 재개 시즌·형식 비교, 타이틀 중복 제거, Jikan/주간 일정/요일 별칭/관련 작품 identity 키에서 OS locale에 따라 달라지던 기본 toLocaleLowerCase()를 locale-independent toLowerCase()로 통일했다. 실제 API에 전달하는 원래 검색 문자열과 UI 표시 문장은 변경하지 않았다. 터키어식 casing을 주입해 같은 영문 제목이 중복되거나 공급원 작품 identity가 갈라지지 않는 검사를 추가했다.
- **Patch 03 파일 조합 — COMPLETE (개발용 후보):** 모듈 간 파일 겹침은 양쪽 모듈이 해당 경로를 독립 조합 대상으로 명시하고 각각 anchor 기반 preview/verify를 통과할 때만 허용한다. 변경 범위는 개별 모듈 file scope와 registry 검증에 계속 묶여 있고, 비상호 허용 조합은 거부한다. 겹치는 파일의 ledger 결과 해시는 최종 합성 바이트 기준이다.
- **v0.5.68 ASAR — PASS (비설치 프리뷰):** 고정 공식 원본 863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2에서 장르·태그 한글화, 홈 rail 드래그, 시청 기록 작품 묶기, 주간 정렬, 관련 작품 등 6개 기존 후보를 선택해 합성했다. 생성 ASAR SHA-256 62908537B1BE58B5CA119688D0F807B872964468DE9591DF82547C1065FD8F82; 변경 파일 13개 모두 영수증 SHA와 대조 일치, 삽입 JS 9개 구문 파싱, HTML script 참조 21개가 ASAR에 존재함을 확인했다. 영수증은 installable=false, registered=false; 운영 Patch 03 registry는 계속 비어 있다. 산출물은 task-temp에만 생성했다.
- **집중 검사 — PASS:** Patch 01/02/03 Node suite 151건: 149 pass, 0 fail, 2 skip. Rust registry suite 20건: 19 pass, 0 fail, 1 ignored(외부 Patch 01+02 ASAR 입력 필요). Shared MSVC target 및 CARGO_INCREMENTAL=0을 사용했다. 개발 바이너리 빌드 경고는 테스트 cfg 127개, 독립 CLI 220개이며 경고 억제나 삭제는 하지 않았다. git diff --check 통과.
- **실제 화면·라이브 서비스·설치 — NOT_TESTED:** v0.5.68 앱 실행/CDP, Patch 03 화면 상호작용, 공급원·AniList 실서비스, 설치/전환/제거/원본복원은 확인하지 않았다. 프리뷰는 개발용 ASAR 합성 검증이지 실제 실행 또는 운영 설치 검증이 아니다.
- **보호 및 Git 범위:** 실제 설치본과 사용자 프로필을 변경하지 않았다. 기존 무관한 미게시 파일 7개는 건드리거나 stage하지 않았다.

## 2026-12-30 v0.2.4 Patch 01·02·03 기능 품질 개선

- **Patch 01 — PARTIAL:** 검증된 제목 변형이 오타성 직접 일치보다 검색 결과에서 앞서도록 순위를 보정했다. 정확 제목은 변형 증거가 밀어내지 않는다. 기존 실제 요청 문자열, 캐시·취소·부분 실패 및 작품 identity 연결은 유지했다.
- **Patch 02 — PARTIAL:** Adult Catalog 재확인 대기열의 현재 페이지 선택 버튼을 선택/선택 해제 토글로 바꿨다. 다른 페이지 선택은 유지하고, 현재 항목에서 사라진 stale key는 무시한다. 버튼 문구, title, `aria-pressed`가 상태를 따른다. 패키지 삽입 normalizer도 locale 독립 `toLowerCase()`를 사용하도록 고쳤고 Patch 03 manifest runtime hash를 갱신했다.
- **Patch 03 — PARTIAL:** 관련 작품 관계 라벨 변환을 locale 독립 casing으로 바꿔 터키어 locale에서 공식 relation key와 알 수 없는 관계 표시가 변형되지 않게 했다. 기존 6개 개발 후보 조합은 공식 v0.5.68 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 다시 합성했다. 후보 ASAR SHA `9692DE2F7248A1116E2EAD5DEAEFC08A8AF8897D16520FFDB58D5D8BBB4E8DB1`; 변경 파일 13개 SHA와 관련 작품 runtime/source 일치 확인. 영수증 `installable=false`, `registered=false`.
- **집중 검사 — PASS:** 소스 Node 세트 111건(109 pass, 0 fail, 2 skip; skip는 ASAR 지정이 필요한 두 검사). 최신 Patch 01+02 개발 ASAR에서 106/106 pass, skip 0. Patch 03 후보 runtime 회귀 5/5, Patch 01+02 ASAR 호스트 계약 18/18. 변경 JS `node --check`, Patch 03 runtime manifest SHA 일치, `git diff --check` 통과. MSVC 개발 CLI 빌드는 기존 공용 Cargo target과 `CARGO_INCREMENTAL=0`로 완료; dead-code 경고 220개가 출력되어 숨기지 않았다.
- **실제 실행 — NOT_TESTED:** 실제 LilacAnime GUI, 실시간 공급원/AniList, 영상 재생, 격리 설치·전환·복원 및 관리자/Updater 조작은 이 변경에서 검증하지 않았다. 생성 프리뷰는 설치 가능 상태가 아니다.
- **보호 — PASS:** 실제 설치본, 사용자 프로필, v0.2.3 산출물은 건드리지 않았다. 기존 무관한 7개 변경은 보존했다.

## 2026-12-30 v0.2.4 Adult Catalog 선택·자막 상태 UX

- **Patch 02 — PASS (소스):** 재확인 대기열에 검색 결과 전체 선택/해제를 연결했다. 현재 페이지 선택과 구분되고, 다른 검색 결과의 기존 선택은 유지하며 사라진 항목 key는 무시한다.
- **자막 UI — PASS (소스):** 회차 자막 결과에서 발견·없음·미확인·실패를 별도 outcome으로 기록하고, 보이는 회차 일괄 확인 진행률에 각 결과 수를 표시한다. 조회 Promise 거부 시 회차 버튼이 대기 상태에 고착되지 않고 실패/재시도 상태로 돌아온다. 기존 CSS가 기대하는 `data-status=complete` 계약과 제한 동시성·캐시 동작은 유지했다.
- **집중 검사 — PASS:** Adult Catalog, 자막 가용성 및 beta8 source-feature Node 테스트 74건 중 73 pass, 0 fail, 1 skip. 세 변경 JS 파일 구문 검사 및 `git diff --check` 통과.
- **Patch 01 — 유지:** 검색 순위 코드를 검토했으며 이번 범위에서 새 근거가 확인되지 않아 임의 가중치 변경은 하지 않았다.
- **실행·패키지 — NOT_TESTED:** 실제 LilacAnime 화면/스크린리더와 변경 후 생성 ASAR는 확인하지 않았다. 합성 테스트 성공을 실제 UI 결과로 간주하지 않는다.
- **Git 범위:** 제품 변경 4개(`src/app.js`, `src/index.html`, 두 Node 테스트)만 이번 커밋 대상으로 분리한다. 기존 무관한 로컬 변경 7개는 보존한다.

## 2026-12-30 Patch 03 자막·ASS 선택형 제품 연결

- **회차 한글 자막 — PARTIAL (소스):** 기존 제한형 availability core를 Patch 03 검증 모듈에 연결했다. 회차별 발견·없음·미확인·실패/429 상태, 보이는 회차 묶음 확인과 개수 요약, 사용자 직접 자막 선택 불변을 구현했다. 같은 작품·공급원·시즌/연도·회차 ID/번호·형식의 요청은 공유하며 동시 확인 2개, TTL 10분, 최대 256개 캐시를 쓴다. 확인하지 않은 회차 목록을 자동 조회하지 않는다.
- **ASS 일반 대사 스타일 — PARTIAL (소스):** 기본 꺼짐인 사용자 선택 기능으로 연결했다. 기존 자막 크기·글꼴·굵기·테두리·그림자·위치와 새 색상 설정을 기본 대사에만 적용하고 override, karaoke, 위치/변환 효과 등 특수 ASS 표현은 건드리지 않는다. 변환은 메모리 문자열과 Blob URL만 사용하고 원본 파일을 덮어쓰지 않는다. main IPC는 `userData/subtitles` 실경로 경계와 8 MiB 제한을 유지한다.
- **후보 합성 구조 — PARTIAL:** 기존 격리 후보 registry에 두 모듈만 추가했다. 공식 v0.5.68의 subtitle track, cross-site comment, preload, app.js 및 script-order anchor를 서로 겹치지 않게 나눴고, Rust 회귀 테스트는 개별 후보와 8개 조합 리소스 존재·중복 handler 확인을 포함한다. 운영 Patch 03 registry는 0개이며 새 프리뷰도 `installable=false`, `registered=false` 정책을 유지한다.
- **집중 검사 — PASS:** 변경 JS `node --check`; ASS 및 episode availability 관련 Node 테스트 24/24 통과; `git diff --check` 통과.
- **Rust/ASAR — PASS (격리 프리뷰):** 기존 shared MSVC target과 `CARGO_INCREMENTAL=0`으로 선택형 registry Rust 회귀 1/1 통과했다. 공식 v0.5.68 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 기존 6개와 자막·ASS 후보 2개를 합성했다. 후보 ASAR SHA-256 `EF80E81397328ED0DEFB6C4963A0A75C3E5AD50D4DB763AB7B60ACB198DFE82E`; 영수증의 8개 모듈 ledger와 20개 변경 파일을 확인했고 `installable=false`, `registered=false`다. ASAR 내 5,702개 파일을 열거해 8개 Patch 03 script 참조 및 4개 CSS 파일 존재, 8개 script 구문, main/preload IPC를 확인했다. stable MSVC toolchain에 rustfmt가 없어 포맷 검사는 실행하지 못했다. 프리뷰는 설치하지 않았다.
- **실행 — NOT_TESTED:** 실제 LilacAnime 화면, 스크린리더 및 ASS 렌더러 동작은 확인하지 않았다. Patch 01·02 제품 로직은 이번 변경에서 수정하지 않았다.
- **보호/Git:** 기존 미관련 7개 변경은 보존한다. 실제 설치본, 프로필, v0.2.3 산출물 및 공식 원본 ASAR는 변경하지 않는다. 첫 제품 연결 커밋은 `de523ff9e589f554d25aefbee9e893a0b70c9c01`로 origin/main에 푸시됐다. Rust 후보 수정과 이 검증 결과 기록은 후속 커밋 대상이다.

## 2026-12-30 Patch 03 자막 상태 UI 명확화 및 접근성 보완

- **제품 UI — PASS (소스/합성):** 회차 요약을 자막 제공 여부 전용으로 명시하고, 재생 중 선택된 자막은 바뀌지 않는다고 표시한다. 상태 텍스트의 잘못된 `role="img"`를 제거하고 확인 버튼의 `aria-describedby`가 실제 상태 텍스트를 읽도록 정리했다. 확인은 기존 사용자 선택 및 현재 재생을 건드리지 않는다.
- **집중 검사 — PASS:** 자막 UI 및 core Node 검사 16/16, 변경 JS `node --check`, Rust 후보 registry 회귀 1/1, `git diff --check` 통과. Cargo test 빌드는 dead-code 경고 128개를 출력했다. 기준 빌드와 비교하지 않아 신규 여부는 미확정이다.
- **최신 ASAR — PASS (개발 프리뷰만):** 공식 v0.5.68 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`로 8개 후보를 합성했다. 결과 SHA-256 `95AD0C691E3AD46457FD63E953DC1E44CD7965BB9374270C3B71277119528DFC`; ledger 8개 모듈, 변경 파일 20개, 5,702개 ASAR 항목을 확인했다. 8개 Patch 03 스크립트 구문, 4개 CSS 경로, 신규 자막 상태 markup 및 main/preload 연결이 통과했다. `installable=false`, `registered=false`; 프리뷰를 설치하지 않았다.
- **Patch 01/02 — 유지:** 관련 검색 순위 및 Adult Catalog 선택 흐름을 확인했지만 새로 입증된 결함이 없어 이번 변경은 하지 않았다.
- **실사용 — NOT_TESTED:** 실제 Electron GUI·스크린리더·재생 중 자막 전환 및 실서비스 자막 조회는 검증하지 않았다. 합성 ASAR 검사를 실제 화면 검증으로 간주하지 않는다.
- **보호/Git:** 이전 무관한 7개 변경은 stage하지 않고 보존한다. 실제 LilacAnime·사용자 프로필·v0.2.3 산출물은 변경하지 않았다. 이번 접근성 보완은 검증 후 별도 기능 단위 커밋·푸시한다.

## 2026-12-30 Adult Catalog 식별 검색 및 연도 정렬

- **Patch 02 — COMPLETE (소스):** Adult Catalog와 재확인 대기열 검색이 제목·별칭 외에 공급원, 작품 ID, 연도, 형식, 시즌 메타데이터도 찾는다. 대기 항목에는 공급원·ID·연도를 보조 제목으로 표시한다. 메타데이터가 바뀐 카드/대기 항목만 검색어 캐시를 다시 만들며 직접 분류와 분류 기준은 바꾸지 않는다.
- **UI — PARTIAL (소스):** 검색 범위를 입력 라벨/도움 문구에 반영하고 최신작 우선 연도 정렬을 추가했다. 실제 LilacAnime 화면 캡처 및 GUI 조작은 NOT_TESTED다.
- **집중 검사 — PASS:** `tests/adult-catalog-metadata.test.cjs` 40건 중 39 pass, 0 fail, 1 skip. 변경 JS 두 파일의 `node --check`와 `git diff --check` 통과. 신규 검사에서 ID/연도/공급원/형식 검색, 변경 후 캐시 무효화, 대기 행 정보, 연도 정렬 및 기존 평점 정렬을 확인했다.
- **Patch 01/03 — 유지:** 검색 순위 로직은 재검토했지만 새 근거가 없어 변경하지 않았다. Patch 03 8개 후보 구조와 마지막 개발 프리뷰는 이 변경에서 수정하거나 재생성하지 않았다.
- **패키지/실사용 — NOT_TESTED:** 이번 Patch 02 소스 변경을 넣은 새 ASAR, 실제 AniList 연결 및 실제 GUI 화면은 검사하지 않았다. 운영 설치 상태는 바꾸지 않았다.

## 2026-12-30 다국어 통합 검색 오타 순위

- **Patch 01 — COMPLETE (소스):** 한글에만 적용되던 1글자 오타 순위 신호를 보수적인 길이 기준으로 영문 6자 이상, 일본어 5자 이상 검색에도 확장했다. 정확 일치가 계속 먼저 오며 결과를 합치거나 제거하지 않는다.
- **집중 검사 — PASS:** `tests/integrated-search.test.cjs` 70건 중 69 pass, 0 fail, 1 skip. 영문·일본어 오타가 무관한 결과 위로 정렬되고 정확 결과보다 아래에 놓이는지, 작품 그룹이 유지되는지 확인했다. 변경 JS 두 파일 `node --check` 통과.
- **패키지/실사용 — NOT_TESTED:** 생성 Patch 01 ASAR 및 실제 공급원 결과는 확인하지 않았다. ASAR 지정이 필요한 통합 검사는 환경 입력 부재로 1건 skip됐다.

## 2026-12-30 Patch 01 가나 검색·Patch 02 모호한 별칭 및 개발 ASAR 통합

- **Patch 01 — COMPLETE (소스):** NFKC 이후 가타카나를 히라가나 검색 키로 접어 일본어 표기 차이를 exact/contains 검색에 반영했다. 이 보조 키는 ranking에만 쓰고 provider ID 및 work grouping 기준은 바꾸지 않는다.
- **Patch 02 — COMPLETE (소스):** 메타데이터 제목 조회 전 각 작품의 원제와 별칭을 함께 인덱싱한다. 서로 다른 source work가 연도·형식·시즌이 같은 exact title/alias를 공유하면 해당 ID 없는 작품을 모두 `IDENTITY_AMBIGUOUS`로 남기고 AniList 요청을 보내지 않는다.
- **생성 경계 — COMPLETE (개발 프리뷰):** `patches/patch03/manifest.json`의 통합 검색 runtime SHA를 현재 소스 SHA `5862ECB467078B90752F7C02B38ECC866CBC146CE24C9F6A230EA4F20AC6EF8E`로 갱신했다. 첫 검사에서 이전 MSVC 산출물이 오래된 embedded 파일을 담은 사실을 확인해 최신 shared-target MSVC dev manager를 사용했다. P01/02/01+02 receipt의 대상 파일 해시가 ASAR 내부 바이트와 일치한다.
- **최신 v0.5.67 개발 프리뷰 — PASS:** 고정 공식 원본 SHA `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`에서 P01 `B36156238A5E4490C901A44FC54B70A65401F8AE26468E58D5855BFF1A177A05` (13 파일), P02 `32F2152BCDFB5DBEC0540997FA82799764989FB22EBD25287D59ADE61E230D29` (8 파일), P01+02 `61904EB430826523B2B540A4DDE4351BCB1AA56F36D89A60460B6E7349844FB3` (16 파일)을 생성했다. 세 receipt 모두 `installable=false`, `registered=false`; 설치하지 않았다.
- **ASAR 집중 검사 — PASS:** P01 통합 검색 72건: 71 pass, 0 fail, 1 skip(Patch 02 전용 Adult Catalog 검사). P02 메타데이터 43/43. P01+02 combined ASAR 115/115. 테스트 harness는 패치 조합에 없는 Adult Catalog 검사만 P01에서 skip하고 생성된 Patch 02 helper 이름도 인식하도록 조정했다.
- **소스 집중 검사 — PASS:** 동일 두 Node suite 115건: 113 pass, 0 fail, 2 skip. 네 변경 JS/test 파일 `node --check` 및 요청 변경 경로 `git diff --check` 통과. 일반 MSVC manager build는 `CARGO_INCREMENTAL=0` 및 공용 target 사용; 기존 dead-code 경고 220개가 출력됐고 변경과 무관해 일괄 억제하지 않았다.
- **Patch 03/범용 외부 파일 — PARTIAL:** 운영 registry는 기존대로 비어 있다. 이번에 변경한 검색·메타데이터 runtime은 ASAR 내부 파일이며 Patch 03 module/host anchor 파일을 수정하지 않았다. Patch 03 module 조합 E2E는 실행하지 않았다. 기존 common transaction은 ASAR 내부 변경만 지원하며 app.asar.unpacked 등 외부 파일의 백업·부분 실패 복구는 아직 미구현이므로 안전한 외부 리소스 모듈을 적용할 수 없다.
- **UI·실서비스·성능 — NOT_TESTED:** 화면 캡처/실제 LilacAnime, 라이브 공급원 및 AniList, 재생, Electron 성능을 검사하지 않았다. 이번 수정에는 UI layout 변경이 없다.
- **보호/Git:** 실제 설치본·프로필·v0.2.3 배포물·공식 ASAR는 변경하지 않았다. 이전 7개 unrelated 변경은 계속 unstaged/untouched 상태로 보존한다. 이 작업 변경은 집중 검사 후 별도 기능 단위로 게시한다.

## 2026-12-30 혼합 제목 검색 및 Adult Catalog 복합 필터

- **Patch 01 — COMPLETE (소스):** NFKC 정규화 뒤 로마자·한글·가나/한자 토큰을 제목 필드별로 조합 검색한다. 짧은 영문 토큰은 확장하지 않으며 기존 exact/alias 순위, 원문 공급원 요청 및 작품 병합 기준은 바꾸지 않았다.
- **Patch 02 — COMPLETE (소스/UI):** Adult Catalog에 공급원·연도·형식·자동/직접 분류 필터를 추가해 제목 검색과 함께 적용한다. 선택 조건과 결과 수를 안내하고 초기화할 수 있다. 새 facet 목록은 catalog render revision에서만 다시 만들며 수동 제외는 기존 관리 패널에 남긴다.
- **집중 검사 — PASS:** 통합 집중 테스트 113건 중 111 pass, 실패 0, skip 2. 생략은 등록 생성 ASAR가 필요한 통합 검색 검사와 공식 패치 ASAR가 필요한 AniList client 검사다. `src/app.js`, `src/integrated-search.js` 구문 검사와 요청 파일 범위의 `git diff --check`를 실행했다.
- **Patch 03/외부 파일 — PARTIAL:** 기존 8개 모듈은 격리 검증 registry에 유지되고 운영 registry는 비어 있다. 현재 후보 preview/transaction은 ASAR 내부 파일을 합성한다. 이번 검색·분류 UI 변경은 ASAR 안의 JS/HTML/CSS만 필요해 외부 파일 구조를 넓히지 않았다.
- **패키지/실사용 — NOT_TESTED:** 변경 소스를 담은 최신 ASAR를 생성하지 않았고, 실제 LilacAnime UI·공급원·AniList 동작은 확인하지 않았다. 실제 설치본과 프로필은 건드리지 않았다.
- **보호/Git:** 기존 무관한 변경 7개를 유지한다. 이번 작업 변경은 아직 커밋되지 않았다.

## 2026-12-30 v0.5.68 UI·Patch 03 안정성 후속 개선

- **Patch 01 — PARTIAL (소스/UI):** 공급원 필터를 44px 조작 영역으로 맞추고 이름과 결과/오류 요약을 분리했다. 필터는 공급원 상태와 개수를 읽을 수 있는 이름으로 유지한다. 검색 알고리즘 자체는 이번 변경에서 건드리지 않았다.
- **Patch 02 — PARTIAL (소스/UI):** Adult Catalog에 검색어·공급원·연도·형식·분류 조건별 해제 chip을 추가했다. 하나를 지워도 나머지 조건은 유지하고 페이지를 첫 장으로 재설정한다. 좁은 창에서 chip 조작 높이는 44px이다.
- **Patch 03 — COMPLETE (소스 회귀 수정):** 취소된 자막 확인 요청이 끝나기 전에 같은 회차를 다시 확인하면 새 소유자가 중단된 Promise에 붙는 경합을 수정했다. 이전 작업 완료가 새 작업 entry를 삭제하지 않게 했다. 기록 그룹화는 검증된 camelCase AniList/MAL ID가 있는 provider 레코드를 계절·연도·형식까지 일치할 때 묶고, 제목이나 provider 범위 snake_case ID로 추정 연결하지 않는다. 사라진 그룹의 확장 상태는 제거한다.
- **집중 검사 — PASS:** `node --check` 3개 JS 파일 통과. 관련 Node suite 204건 중 202 pass, 0 fail, 2 skip. 고정 SHA의 공식 v0.5.68 ASAR를 사용한 Patch 03 후보 합성/anchor 검사가 통과했다. ASAR가 필요한 skip 항목은 이 실행에서 검증 완료로 보지 않는다.
- **ASAR·실사용 — NOT_TESTED:** 변경된 Patch 01/02 UI를 담은 새 생성 ASAR와 실제 GUI 캡처/조작은 수행하지 않았다. 실제 공급원, AniList, 재생 및 Electron 성능도 미검증이다.
- **ASAR 외부 파일 지원 — NOT_IMPLEMENTED:** manager의 `GeneratedPatchPlan`, module ledger, `pending.json` 및 recovery 경로는 현재 ASAR `changes/removals`만 처리한다. 외부 파일을 추가하기 전에 다중 파일 stage/backup, 재parse 없는 경로·reparse-point 거부, 부분 교체 journal 및 transition/uninstall 복구를 같은 트랜잭션에 포함해야 한다. 이를 계획 데이터만 추가하는 형태로 연결하지 않았다.
- **보호/Git:** 실제 설치본·사용자 프로필·v0.2.3 배포물은 변경하지 않았다. 기존 무관한 build script, workflow, companion/검증 자료 및 Cargo.lock은 게시 범위에서 제외하고 보존한다.

## 2026-12-30 Adult Catalog 화면 통합 및 Patch 03 후보 경계

- **Patch 02 화면 — COMPLETE (소스/합성 검사):** 검색·정렬을 우선 행으로, 공급원·연도·형식·분류 조건을 다음 행으로 묶는 단일 query panel을 구성했다. 700px 이하에서는 2열, 430px 이하에서는 1열로 접히며 결과 grid와 제어 영역은 분리된다. 활성 조건 chip은 조건별 제거를 유지한다. 브라우저 화면 캡처는 없다.
- **Patch 03 후보/운영 — PARTIAL:** 격리 후보 registry는 8개(장르, 태그, 홈 드래그, 기록 묶기, 일정 정렬, 관련 작품, 회차 자막 확인, ASS 스타일)이고 `production_registry()`는 0개다. 소스에는 자막 availability main/preload/renderer 연결과 ASS 스타일 설정·IPC가 있다. `test-only` 후보를 운영 등록으로 올리지 않았다.
- **Patch 03 기능 집중 검사 — PASS:** `node --test tests/ass-dialogue-style.test.cjs tests/episode-subtitle-availability.test.cjs` 20/20. 기본 꺼짐, 특수 ASS 보존, 스타일 clamp, subtitle file realpath containment, 조회 공유·취소와 IPC 취소 전달을 확인했다.
- **집중 Node 검사 — PASS:** `node --check src/app.js`; 관련 suite 205건 중 203 pass, 0 fail, 2 skip. Adult Catalog query-panel 순서·반응형 규칙과 필터 chip 단독 제거 동작, 6개 Patch 03 후보의 고정 v0.5.68 host 변환/anchor 검사를 확인했다.
- **Rust 8개 후보 통합 검사 — BLOCKED:** `cargo test --manifest-path tools/dino-patch-manager/native-rust/Cargo.toml requested_candidates_use_the_validation_registry_and_prepare_independently`는 test 시작 전 공용 target의 `D:\Codex-Coding-Folder\tools\rust\target\debug\.cargo-build-lock`에서 `Access denied (os error 5)`로 멈췄다. target ACL이나 lock을 우회하지 않았다.
- **외부 파일 트랜잭션 — NOT_IMPLEMENTED:** manager plan·ledger·pending/recovery는 여전히 `app.asar`만 표현한다. 경로 보호, 파일별 원본 백업, mixed ASAR/resource journal, transition/removal 복구 코드는 이번 변경에 연결하지 않았다. 위 Cargo 차단으로 안전성 회귀검사도 실행되지 않았다.
- **ASAR/UI 실사용 — NOT_TESTED:** 최신 Patch 01·02 결과를 새 ASAR로 생성하지 않았고 실제 v0.5.68 GUI 캡처/조작, Electron 성능 및 실서비스 검증은 수행하지 않았다.
- **Git/보호:** 현재 작업의 제품 변경과 이 기록은 다음 기능 단위 게시 범위다. `scripts/build-anime4k.cjs`, `scripts/build-jassub.cjs`, workflow, companion 문서, 검증 자료, vendor script 및 Cargo.lock 변경은 보존하고 게시 대상에서 제외한다. 실제 설치본·프로필·v0.2.3 배포물은 변경하지 않았다.

## 2026-12-30 Patch 03 회차 자막 공급원 표시

- **Patch 03 — COMPLETE (기존 선택 후보 소스):** 회차 자막 확인 결과가 `found`일 때 기존 IPC 응답의 공급원 이름을 회차 상태에 표시한다. 중복·빈 값·비문자 값을 제외하고 최대 3곳을 보이며 나머지는 개수로 요약한다. 자막 선택과 조회 요청 수는 바꾸지 않는다.
- **집중 검사 — PASS:** `node --check patches/patch03/modules/episode-subtitle-availability-ui.js`; `node --test tests/patch03-subtitle-ui.test.cjs tests/episode-subtitle-availability.test.cjs` 17/17; `git diff --check` 통과.
- **제품 합성 — BLOCKED:** 선택 후보 생성기의 `include_str!` 입력 경로는 유지되지만, 변경 입력을 반영하는 Rust 후보 합성 검사가 shared Cargo target의 `.cargo-build-lock` 접근 거부(os error 5)로 시작되지 않았다. 새 ASAR는 생성하지 않았으며 운영 registry는 비어 있다.
- **범용 외부 파일 트랜잭션 — NOT_IMPLEMENTED:** 공통 manager의 ASAR 외부 파일 적용·백업·중단 복구·복원은 아직 구현하지 않았다.
- **실화면 — NOT_TESTED:** 실제 LilacAnime/Electron 화면과 자막 공급원 동작은 확인하지 않았다. 실제 설치본·사용자 데이터·공개 산출물은 변경하지 않았다.

## 2026-12-30 Patch 03 시청 기록 외부 ID 충돌 보호

- **Patch 03 — COMPLETE (선택 후보 소스):** 저장된 `workIdentityKey`가 같은 레코드의 AniList/MAL ID와 충돌하면 공급원 범위 ID로 격리한다. 여러 레코드에서 한 AniList ID가 여러 MAL ID에 연결되거나 역방향 충돌이 있으면 해당 외부 ID를 교차 공급원 묶기에 쓰지 않는다. 일관된 ID 쌍과 시즌/연도/형식이 같은 기록은 계속 묶고, 제목만으로는 묶지 않는다.
- **집중 검사 — PASS:** `node --check patches/patch03/modules/history-grouping.js`; `node --test tests/patch03-history-grouping-candidate.test.cjs` 11/11. 단일 키 충돌, 양방향 ID 관계 충돌, 일관된 ID 쌍 유지, 기록 비변경, 최근 회차 우선 및 pinned v0.5.67/v0.5.68 host 변환 계약을 확인했다. v0.5.68은 고정 원본 SHA 검사를 포함한 메모리 내 합성 검사이며 ASAR 파일 생성·설치 검사는 아니다.
- **제품/운영 경계:** 이 코드는 Patch 03 선택 후보 runtime이며 production registry에는 등록되지 않았다. Rust ASAR 생성은 shared Cargo target의 `.cargo-build-lock` 접근 거부로 미검증이다. 외부 파일 공통 트랜잭션도 아직 미구현이다.

## 2026-12-30 Patch 02 AniList 원제 조회 슬롯 보호

- **Patch 02 — COMPLETE (source):** AniList 제목 조회의 기존 2개 요청 한도를 유지하면서, 제목 필드가 대소문자·공백만 다르게 중복될 경우 먼저 NFKC 정규화해 한 슬롯으로 처리한다. 이후 일본어/원제 변형이 조회 대상에서 밀려나 정확 제목 매칭을 놓치던 경로를 수정했다. 공급원 API에는 선택된 첫 원문 표기를 그대로 전달한다.
- **집중 검사 — PASS:** `tests/adult-catalog-metadata.test.cjs` 47건 중 46 통과, 0 실패, 기존 ASAR 입력 의존 skip 1. 새 회귀는 제목·영어 변형이 정규화 중복이어도 일본어 원제 AniList 응답을 정확한 연도·형식·시즌 기준으로 연결하는지 확인한다. 변경 JS 두 파일의 `node --check`와 `git diff --check` 통과.
- **실서비스/패키지 — NOT_TESTED:** AniList 실서비스와 라이브러리 UI는 호출·조작하지 않았다. 최신 Rust ASAR 합성은 기존 shared Cargo target 잠금 접근 차단 상태라 재시도하지 않았으며 이 소스 변경을 생성 패키지로 검증하지 않았다.
- **보호/Git:** 이번 기능 단위에서는 adapter, 회귀 테스트 및 이 기록만 게시한다. 기존 무관한 변경은 계속 보존한다. 실제 설치본·프로필·정식 산출물은 변경하지 않았다.

## 2026-12-30 Patch 02 공급원 별칭 조회 보완

- **Patch 02 — COMPLETE (source):** 정규화 후에도 두 번째 제목 슬롯이 남을 때 공급원이 제공한 첫 유효 별칭을 exact-title fallback으로 사용한다. 별칭을 쓰더라도 AniList 연도·형식·시즌 및 고유 결과 검사와 명시적 Hentai 분류 조건은 그대로 적용하며 작품당 제목 요청은 2개를 넘지 않는다.
- **집중 검사 — PASS:** `tests/adult-catalog-metadata.test.cjs` 48건 중 47 통과, 0 실패, 기존 생성 ASAR 입력 의존 skip 1. 새 사례는 제목 슬롯이 남은 경우 공급원 별칭으로 exact AniList 매칭하고 음성 장르를 그대로 `NOT_HENTAI`로 기록하는지 확인한다. JS 구문 검사와 `git diff --check` 통과.
- **실서비스/패키지 — NOT_TESTED:** 실제 AniList 요청과 최신 Rust ASAR 생성은 수행하지 않았다. 후자는 기존 shared-target 잠금 접근 차단 상태이며 재시도하지 않았다.
- **보호/Git:** 제품 adapter·회귀 테스트·이 기록만 게시 대상으로 둔다. 기존 unrelated 변경 및 설치 데이터는 보존한다.

## 2026-12-30 Patch 03 이어보기 카드·저장 후보

- **Patch 03 — PARTIAL (격리 후보 소스):** 새 `continue-resume-position-details` 후보가 기존 `positionSeconds`/`durationSeconds` 기록을 이어보기 카드에 표시하고, 저장된 길이와 새 영상 길이가 다르면 진행률 기준으로 위치를 보정한다. 재생 중 위치·길이 기록, seek 완료·회차 종료·renderer 숨김·pagehide 저장, 같은 키/정수 초/길이 중복 저장 억제를 기존 `saveHistorySoon` 경로에 연결했다. 홈 카드의 16:9 썸네일, 2줄 제목, 원제 보조 줄과 좁은 화면 밀도도 함께 구성했다. 카드의 접근성 설명은 현재 제목·회차·저장 위치에서 재생성해 갱신 간 중복을 막는다. 새 API 호출·설정·기록 스키마는 추가하지 않았다.
- **생성 경계 — PARTIAL:** 검증 전용 Patch 03 registry 후보 수가 8개에서 9개가 됐다. 운영 registry는 여전히 0개이며 후보는 설치 가능 상태가 아니다.
- **집중 검사 — PASS:** 후보/런타임/검사 파일 `node --check`; `tests/patch03-continue-resume-details-candidate.test.cjs` 6/6. 고정 SHA의 공식 v0.5.67 및 v0.5.68 ASAR에서 메모리 내 변환 anchor, 리소스 순서, 원본 입력 불변성, 원제·위치 표시, duration 보정, seek/ended/renderer 종료 저장 중복 억제를 확인했다. `git diff --check` 통과.
- **ASAR·UI 실사용 — NOT_TESTED:** 새 생성 ASAR, Rust 후보 registry 실행, 실제 Electron GUI/화면 캡처, 재생 및 저장소 동작은 검증하지 않았다. 기존 Cargo shared-target 잠금 차단은 반복 조사하지 않았다.
- **외부 파일 트랜잭션 — NOT_IMPLEMENTED:** active native Rust `GeneratedPatchPlan`, ledger 및 pending/recovery는 ASAR 항목의 변경/제거와 app.asar SHA를 기준으로 한다. 외부 파일별 원본·결과 해시 및 mixed rollback 기록이 없어 아직 연결하지 않았다. Python source-folder 경로를 별도 설치 트랜잭션으로 취급하지 않았다.
- **Patch 01/02 — 유지:** 이번 변경에서 새 검색 또는 분류 결함은 입증되지 않아 해당 알고리즘은 변경하지 않았다.
- **보호/Git:** 실제 설치본·프로필·v0.2.3 산출물과 기존 무관한 변경은 보존한다. 이 후보와 검사·상태 기록만 별도 기능 단위 게시 범위다.

## 2026-12-30 Patch 03 이어보기 95% 재시작 규칙 보호

- **Patch 03 — COMPLETE (후보 회귀 수정):** 실제 공식 `play()`/`applyPendingResume()` 흐름에서 기존 95% 이상 시청 기록은 처음부터 시작한다는 규칙을 확인했다. 초 단위 위치가 이 규칙을 덮지 않도록 저장된 진행률과 위치/저장 길이 비율 중 하나가 95% 이상이면 시작 위치 0을 사용한다. stale progress도 위치 비율로 보호한다.
- **집중 검사 — PASS:** 이어보기 후보 Node 검사 6/6. v0.5.67/v0.5.68 고정 SHA 원본 변환에서 `currentPlaybackContext.resumeProgress` 소비, 95% 경계 및 stale percent 사례를 확인했다. JS 구문 검사와 `git diff --check` 통과.
- **실행/패키지 — NOT_TESTED:** 생성 ASAR, Rust registry 실행, 실제 Electron 이어보기 동작은 확인하지 않았다. 후보는 계속 test-only이며 운영 registry는 비어 있다.

## 2026-12-30 통합 검색 공급원·빈 상태 UI

- **Patch 01 UI — COMPLETE (source):** 통합 검색 카드 아래에 실제 연결된 RE:Anime·Miruro·Animenosub 이름을 표시한다. 검색 결과의 카드 accessible name에도 공급원명이 들어가고, 기존 카드 클릭·키보드 열기 흐름은 유지한다. 전체 검색 실패, 선택 공급원 결과 없음, 일반 검색 결과 없음은 좁은 창에서도 읽을 수 있는 별도 상태 패널로 구분한다.
- **집중 검사 — PASS:** `tests/integrated-search-renderer.test.cjs` 9/9, `node --check src/app.js`, 검사 파일 `node --check`, scoped `git diff --check` 통과. 공유 Cargo target의 MSVC developer environment로 `cargo test --bin dino-native-manager external_resource_plan -- --nocapture`도 3/3 통과했다. 디렉터리 링크 fixture는 Windows 토큰의 ERROR_PRIVILEGE_NOT_HELD 때문에 명시적으로 skip 로그를 냈으며 reparse 경계 실행은 미검증이다.
- **화면/패키지 — NOT_TESTED:** Electron 실제 화면 캡처와 생성 ASAR는 확인하지 않았다. 기존 외부 리소스 코드는 계획 계층에 머물며 파일 백업·쓰기·공통 journal·복구는 아직 연결되지 않았다.
- **Git/보호:** 기존 unrelated 수정 2개와 미추적 항목 5개를 보존한다. 실제 LilacAnime·사용자 프로필·정식 산출물은 변경하지 않았다.

## 2026-12-30 외부 리소스 계획 시작 및 Adult Catalog 검색 구조 정리

- **Patch 03 후보 연결 — PARTIAL:** 기록 그룹화와 이어보기 상세 후보를 고정 SHA의 v0.5.67 및 v0.5.68 호스트 각각에 연속 적용하는 회귀를 추가했다. 양쪽 런타임이 기존 `state.history`/`saveHistorySoon()` 경로를 공유하고 별도 기록 writer를 추가하지 않는지, 스크립트 로드가 `app.js`보다 앞서는지 확인한다. 두 후보는 계속 격리 후보이며 production registry는 0개다.
- **외부 파일 트랜잭션 — PARTIAL (계획 계층만):** 공통 `GeneratedPatchPlan`에 외부 리소스 계획을 연결할 슬롯을 추가했다. 첫 범위는 기존 `resources/app.asar.unpacked` 안의 일반 파일이며 Add/Replace/Remove, 정확한 원본 SHA, 결과 SHA, 별도 namespaced per-file ledger 및 향후 백업 상대 경로를 계획한다. 절대/상위 경로, Windows 예약 이름, 대소문자 alias, 링크/reparse point 및 stale source를 거부하고 기존 `ModuleLedger`를 변경하지 않는다. 파일 쓰기·백업 생성·pending journal·mixed rollback·전환/제거 복구는 아직 미연결이므로 운영 적용은 불가하다.
- **Adult Catalog UI — PARTIAL:** 검색·정렬을 주 조작 영역으로 묶고 공급원·연도·형식·분류 상태를 `fieldset`으로 분리했다. 넓은 화면은 4개 조건 열, 700px 이하 2열, 430px 이하 1열로 접힌다. 기존 컨트롤 ID와 필터 동작은 유지한다. 실제 Electron 캡처는 없다.
- **집중 검사 — PASS:** Adult Catalog `node --test` 48건(47 pass, 1 기존 ASAR 입력 의존 skip, 0 fail), 이어보기/기록 후보 `node --test` 8/8, 변경 검사 파일 `node --check`, 요청 파일 `git diff --check` 통과. Rust focused test는 실행 시작 전 공용 target `.cargo-build-lock` open `Access denied (os error 5)`로 BLOCKED이며 잠금/ACL/target 우회는 하지 않았다. Rust 변경은 compile 미확인이다.
- **패키지/실화면 — NOT_TESTED:** 이번 변경을 포함한 ASAR 생성·설치·복원 및 실제 Electron 화면은 검증하지 않았다. Patch 01/02 알고리즘은 새 결함 근거가 없어 변경하지 않았다.
- **Git/보호:** 요청 변경만 게시 범위로 분리한다. 기존 unrelated 파일 7개, 실제 설치본·사용자 프로필·v0.2.3 산출물은 보존한다.

## 2026-12-30 ASAR + unpacked 리소스 공통 트랜잭션

- **Patch 03 엔진 — PARTIAL (소스 통합):** `PatchModule::external_resource_mutations()`와 registry 수집 경로를 추가했다. 준비 단계에서 공식 해결로 제외되지 않은 실제 활성 모듈의 선언만 `GeneratedPatchPlan`에 모으고, manager의 기존 적용 경로에서 `resources/app.asar.unpacked` 일반 파일 Add/Replace/Remove를 ASAR와 같은 pending journal·백업·복구 트랜잭션으로 실행한다. 이전 external ledger의 결과 SHA와 현재 파일을 대조하므로 사용자 변경은 전환·제거 중 덮어쓰지 않는다. 파일별 24 MiB, 거래 합계 64 MiB, 최대 128개 제한 및 기존 폴더만 허용 정책을 유지한다.
- **복구 검사 — PASS:** `mixed_asar_external_resources_recover_apply_and_restore_without_overwriting_user_edits` 1/1. 실제 active module 선언이 계획에 들어오는지, 파일 하나 변경 직후 중단, 외부 파일 적용 후 중단, ASAR 교체 후 중단, 복구, 다른 Patch 03 모듈로 전환해 이전 모듈 리소스 원복, 사용자 수정 보호, 전체 원본 ASAR·리소스·프로필 sentinel 복원을 확인했다. `external_resource_plan_hashes_add_replace_remove_and_preserves_asar_ledger_scope` 및 `external_resource_plan_rejects_traversal_aliases_collisions_and_stale_sources` 각 1/1.
- **범위/제한 — PARTIAL:** 지원 root는 기존 `resources/app.asar.unpacked`뿐이고 부모 디렉터리는 미리 있어야 한다. 네이티브 모듈·DLL·사용자 데이터 이전은 지원하지 않는다. Windows 디렉터리 링크 생성은 이 실행에서 검사하지 않았다. 테스트용 registry에서 공통 경로를 검증했으며 운영 Patch 03 registry는 계속 비어 있다. 모듈 등록·공식 앱 적용 가능 판정·일반 설치 승격은 하지 않았다.
- **검사/화면 — NOT_TESTED:** 변경 뒤 native manager test target 컴파일 및 집중 회귀는 통과했다. 전체 test suite, 최신 ASAR 생성, 실제 설치 적용, LilacAnime/Manager GUI 및 Electron 화면은 확인하지 않았다. 테스트 빌드는 기존 경고 128개를 출력했다.
- **Git/보호:** `git diff --check` 통과. 실제 설치본·사용자 프로필·v0.2.3 산출물은 건드리지 않았다. unrelated build script 2개와 workflow·companion·verification·vendor script·legacy Cargo.lock 5개를 그대로 보존한다.

## 2026-12-30 Patch 03 표시 모듈 제품 연결

- **운영 연결:** 사용자가 요청한 장르 한글 표시, 카탈로그 태그 한글 표시, 홈 목록 드래그 3개만 production registry에 등록했다. Manager의 모듈별 선택과 공통 apply/remove ledger 경로를 사용한다. 나머지 후보 6개는 격리 검증 상태로 유지한다.
- **v0.5.68 조합:** pinned official ASAR SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 세 모듈을 각각 단독 계획으로 만들고 `01+03`, `02+03`, `01+02+03` 계획에 runtime helper와 세 모듈 ledger가 포함되는지 검사했다. 03만 선택한 격리 복사본에서는 세 모듈 공통 apply로 생성 결과·ledger를 확인한 뒤 remove로 원본 SHA를 복원했다. 공식 원본 ASAR는 읽기 전용이었다.
- **패키지 경계 수정:** 생성기 입력인 `src/integrated-search.css`의 현재 실제 SHA는 `57EC333CE65B10F1C597A0D92A6A52650465F99154109F9E37C26AB1A11639F0`인데 Patch 03 manifest에 이전 SHA가 남아 조합 합성이 거부됐다. manifest 지문을 파일 바이트에 맞췄다.
- **검사:** `scripts/dino-release-preflight.cjs` 통과(내장 모듈 7개 hash/JS 구문/사전검사 254 pass, 1 skip, 0 fail). Patch 03 후보 관련 Node 검사 37/37 통과. `transaction::versionless_tests::requested_patch03_modules_apply_and_restore_on_pinned_v0568_through_shared_transaction`, Manager 상태 테스트와 production registry 테스트가 각각 1/1 통과했다. Rust는 공용 target/MSVC, `CARGO_INCREMENTAL=0`; 기존 Cargo 경고 128개는 별도 정리하지 않았다.
- **미검증:** 실제 관리자 GUI 조작, 실제 LilacAnime renderer·검색·자막·재생, 외부 공급원은 미검증이다. 조합별 계획 검사 결과는 실제 Electron 동작을 뜻하지 않는다. 외부 파일 링크/reparse-point 실행 환경도 이번에 재검사하지 않았다.
- **Git/보호:** 원본 설치·프로필·v0.2.3 산출물은 변경하지 않았다. unrelated build script 2개와 새 workflow·companion·verification·vendor script·legacy Cargo.lock은 계속 보존한다.

## 2026-12-30 Patch 01 검색 취소 상태 보존

- **제품 변경:** `mergeSearchResults`가 기본 검색 이후 취소된 제목 변형 요청을 합칠 때 `cancelled` 상태를 잃고 공급원을 `ready`로 보고하던 문제를 수정했다. 기존 결과가 있으면 `partial`, 그 공급원에 성공 결과가 없으면 `cancelled`로 보존한다. 먼저 받은 정상 검색 결과는 유지한다.
- **검사:** 통합 검색 상태 병합의 관련 회귀 2/2 통과. `src/integrated-search.js`, 검사 파일 `node --check` 및 `git diff --check` 통과.
- **제품 검증 범위:** Patch 01 source 경로 수정이다. 새 ASAR 생성과 실제 LilacAnime 검색 UI는 이번 변경에서 실행하지 않았다.
- **Git/보호:** Patch 03 연결 커밋 `337c59c009a97c6cf242caae909bb422a3f928cc`가 `origin/main`과 일치한다. 이전 unrelated 변경 7개는 보존한다.

## 2026-12-30 ASS 자막 후보 연결 재개

- **제품 연결 결함 수정 — PARTIAL:** 브라우저에 로드되는 ASS 설정 모듈이 `prepare`/`release`를 renderer 전역에 공개하지 않아 후보의 `src/app.js` 연결이 비활성화되는 문제를 수정했다. 자막·영상 전환 때 renderer generation을 무효화하며, 재생 종료 때 생성 Blob URL과 ASS renderer를 정리한다. 종료와 겹친 늦은 변환이 다시 붙지 않게 하고, 종료 후 seek 시 style-change 이벤트로 현재 ASS 렌더를 다시 요청한다. 설정은 기본 꺼짐이고 입력 ASS 파일은 읽기만 한다.
- **renderer 준비 실패 — source only:** Patch 03 후보에 `lilac-ass-ready` 대기 5초 제한, timeout listener 제거, renderer 부재 상태 표시 및 attach 실패 시 generated URL release를 추가했다. v0.5.68 고정 ASAR에서 신규 적용 anchor 3개가 각각 1회임을 확인했고 후보 JavaScript 조각을 VM에서 파싱했다. Rust candidate plan의 실제 실행과 컴파일은 미완료다.
- **집중 검사 — PASS:** `node --test tests/ass-dialogue-style.test.cjs` 9/9, helper·검사 파일 `node --check`, 관련 파일 `git diff --check`. 실제 Electron renderer 동작을 뜻하지 않는다.
- **Cargo/Rust — BLOCKED:** `dev-env.ps1`와 공용 Cargo config는 모두 `D:/Codex-Coding-Folder/tools/rust/target`, `CARGO_INCREMENTAL=0`, MSVC/sccache를 가리킨다. `.cargo-build-lock`은 존재하고 현재 사용자 소유이며 ACL 출력에는 Authenticated Users Modify가 보이지만, 실제 Cargo open은 `Access is denied (os error 5)`였다. 확인 당시 Cargo/rustc/sccache 프로세스는 없었다. 접근 거부 원인은 미확정이며 같은 Cargo 실패를 재실행하지 않았다. rustfmt component도 현재 stable MSVC toolchain에 설치되어 있지 않다. 잠금·ACL·target 및 Hook은 변경하지 않았다.
- **ASAR/Electron/registry — BLOCKED / NOT_TESTED:** 공식 v0.5.68 원본 SHA는 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`. 이번 helper 수정의 생성 ASAR, 격리 적용·조합·반복 전환·복원, 실제 ASS 표시·seek·전체 화면은 확인하지 않았다. ASS는 후보이며 운영 registry는 기존 8개를 유지하고 신규 등록하지 않았다.
- **Git/보호:** 검증된 helper·회귀 검사만 별도 게시 대상으로 선택한다. Rust 후보 anchor 변경(기존 anchor 보정 및 이번 timeout edit)은 컴파일/격리 검증 차단으로 미게시 작업에 남긴다. unrelated 변경 7개, 공식 원본, 실제 설치본·사용자 프로필, 백업 및 v0.2.3 산출물은 보존한다. 정리 Hook과 저장공간 설정은 변경하지 않았다.

## 2026-12-31 이어보기 표시 및 Adult Catalog 연도 근거

- **Patch 03 — COMPLETE (source):** 이어보기 카드의 저장 위치가 `null` 또는 빈 문자열인 기록은 숫자 변환으로 0초가 되지 않도록 했다. 실제 저장 위치가 없는 기록에서는 `0:00` 및 잘못된 접근성 설명을 숨기고, 저장된 위치가 있는 기록은 기존 표시를 유지한다.
- **Patch 02 — COMPLETE (source):** Adult Catalog 연도 resolver가 빈 값이나 해석 불가한 우선 필드 뒤의 `season_year`, `seasonYear`, `startDate.year`를 계속 확인한다. 필터와 최신 연도 정렬이 같은 resolver를 사용하므로 불완전한 앞 필드 때문에 유효한 연도가 누락되지 않는다.
- **Patch 01 — REVIEWED:** 통합 검색의 새 검색 시작 시 공급원 필터 초기화와 기존 결과/실패 상태 흐름을 확인했다. 이번 범위에서 새로 입증된 검색 결함은 없어 알고리즘은 변경하지 않았다.
- **검사 — PASS:** Patch 03 재개 카드 후보 집중 검사와 Patch 02 Adult Catalog metadata/필터 검사를 함께 실행: 56건 중 55 통과, 1 스킵, 실패 0. `src/app.js`, 관련 runtime/test 파일 `node --check` 및 `git diff --check` 통과. Electron/ASAR 실행 검증 결과는 아니다.
- **미검증/보호:** Rust 및 ASS 후보는 건드리지 않았고, 기존 Cargo 접근 거부를 재실행하지 않았다. 최신 ASAR 생성, 실제 Electron UI, provider/AniList 실서비스는 이번 소스 검사에서 확인하지 않았다. unrelated 변경 7개와 미게시 ASS Rust 후보를 보존한다.

## 2026-12-31 플레이어 OP/ED 단축키 설정

- **플레이어 기능 — COMPLETE (renderer source):** OP/ED 건너뛰기 키를 기본 `S`에서 사용자가 고를 수 있게 했다. 설정 화면과 플레이어 설정 시트가 같은 저장값을 사용하고, 탐색 키·자막/화면/속도 단축키와의 충돌을 거부한다. 입력 중인 문자 키, 반복 입력, modifier 조합은 등록하지 않으며 기본값 복원도 세 단축키를 함께 처리한다.
- **UI — COMPLETE (source):** 재생 설정의 탐색·건너뛰기 버튼을 묶어 작은 폭에서 줄바꿈되게 했다. 플레이어 시트도 탐색과 OP/ED를 카드로 분리하고, 주요 버튼 40–44px, 포커스 표시, 캡처 상태의 `aria-pressed`와 동적 단축키 안내를 연결했다. 실제 화면 캡처는 없다.
- **기존 자막 우선순위 — REVIEWED:** 전역 기본값과 작품별 선택, 선택 소스 성공 시 불필요한 후속 공급원 요청을 막는 현재 흐름의 집중 검사가 이미 존재한다. 중복 기능이나 추가 요청을 만들지 않았다.
- **검사 — PASS:** `tests/player-interactions.test.cjs` 41/41, `node --check src/player.js`, 대상 파일 `git diff --check`. 새 회귀는 사용자 지정, 충돌 거부, 기본값 복원, 기존 `S` 차단 및 새 키로 버튼 실행, 두 설정 화면의 요소 중복 여부를 확인한다.
- **Patch 03/ASAR — NOT_TESTED:** 이번 변경은 renderer source와 UI에 구현했다. 기존 8개 운영 모듈 및 미게시 ASS Rust 후보를 수정하지 않았고, 새 운영 모듈 등록·생성 ASAR·실제 Electron 렌더링은 하지 않았다. 회차 제목 번역과 장면 썸네일 미리보기도 추가하지 않았다.
- **Git/보호:** 실제 설치본, 사용자 프로필과 정식 산출물은 변경하지 않았다. 다른 변경 및 미추적 항목은 게시 범위에서 제외하고 보존한다.

## 2026-12-31 공급원 회차 제목 표시

- **Patch 03 UX — PARTIAL (source):** Re:Anime episode mapper가 제공 데이터에 실제 한글 문자열이 있을 때만 `title_korean`으로 보존한다. 상세 회차 행과 플레이어가 이 제목을 원문보다 우선 표시하고, 없으면 기존 공급원 제목 또는 회차 번호를 유지한다. 번역 API와 추가 네트워크 요청은 만들지 않았다.
- **플레이어 UI — COMPLETE (source):** 현재 회차 제목을 시리즈 원제와 재생 메타데이터 사이에 별도 한 줄로 보여주며, 직접 재생이나 제목 없는 회차로 바꿀 때 이전 회차 제목을 비운다. CSS는 기존 축약 규칙을 사용한다.
- **검사 — PASS:** `tests/title-display.test.cjs` 11/11, `src/app.js` 및 `electron/main.cjs` `node --check`, 대상 파일 `git diff --check` 통과.
- **ASAR/실행 — NOT_TESTED:** 공급원에서 해당 선택 필드를 실제 제공하는지 실서비스로 확인하지 않았다. 최신 ASAR 생성, 실제 renderer, Electron 화면 캡처 및 재생은 검증하지 않았다.
- **Patch 03 registry — unchanged:** 신규 운영 모듈을 추가하지 않았다. 기존 8개 운영 모듈 및 미게시 ASS Rust 후보는 그대로 두었다.
- **Git/보호:** 이 기능 변경은 집중 검사 후 별도 단위로 게시한다. 나머지 기존 tracked 및 untracked 변경은 스테이징하지 않는다. 실제 설치본, 사용자 데이터, 백업 및 정식 산출물은 변경하지 않았다.

## 2026-12-31 Patch 03 플레이어 편의 격리 후보 연결

- **OP/ED 단축키 — PARTIAL (격리 후보 소스):** 기존 v0.5.68 플레이어의 고정 S 분기와 재생 설정 rail을 대상으로 독립 후보를 추가했다. 기본 S를 유지하고 미사용 문자 키만 선택하며 기존 플레이어 키(C/F/M/P/X/Z), modifier 조합, 입력 중 상태와 반복 이벤트를 거부한다. 설정 UI는 기존 재생 설정 패널에 추가되고 localStorage 한 항목만 사용한다. API 요청과 별도 플레이어 경로는 추가하지 않았다.
- **한글 회차 제목 — PARTIAL (격리 후보 소스):** 공식 공통 `episodeTitle()` 연결점에서 공급원이 명시한 `title_korean`, `title_ko`, `korean_title`, `titleKo` 중 실제 한글 값을 우선 표시하도록 후보를 추가했다. 해당 값이 없으면 공식 회차 번호/제목 fallback을 유지하며 자동 번역이나 네트워크 요청은 추가하지 않았다. 현재 Re:Anime episode mapper가 전달하는 명시적 제목 필드와 맞춘다.
- **생성 경계:** 두 모듈은 Patch 03 isolated-validation 후보 registry에서만 선택·합성하도록 연결했다. 운영 registry와 기존 운영 모듈은 수정하지 않았고 신규 후보는 installable 상태가 아니다. source registry 테스트는 11개 후보 수를 기대하지만 Rust 실행은 미검증이다.
- **집중 검사 — PASS:** 신규 플레이어 편의 Node 검사 6/6, runtime 및 검사 파일 `node --check` 통과. DOM 흉내 검사는 설정 중복 방지, 기본 키, 키 저장, reserved/modifier 거부, 취소 및 초기화를 확인한다. 후보 `episodeTitle()` 함수 본문을 VM에서 실행해 네 제목 필드와 공식 fallback을 확인했다. scoped `git diff --check` 통과.
- **Rust/ASAR/GUI — NOT_TESTED:** Rust 후보 변환과 anchor 단위 테스트, v0.5.68 개발 ASAR 생성, 선택별 ASAR 포함·제거, manager GUI, 실제 Electron 플레이어·회차 제목 화면은 검증하지 않았다. 기존 shared-target `.cargo-build-lock` 접근 거부를 재시도하지 않았다. 성능 수치는 측정하지 않았다.
- **Patch 01/02:** 이번 변경에서 검색/분류 소스는 바꾸지 않았다. provider payload에서 명시된 한글 회차 제목이 renderer 공통 제목 표시에 도달하는 경로만 확인했다.
- **Git/보호:** 이번 기능의 registry/renderer/test/상태 파일만 별도 게시 대상으로 검토한다. 보안 의존성 잠금 파일, ASS 후보 registry 변경, 빌드 스크립트, 미추적 workflow·companion·verification·vendor 파일은 변경하거나 포함하지 않는다. 실제 설치본·프로필·백업·v0.2.3 산출물은 건드리지 않았다.

## 2026-12-31 통합 검색 공급원 필터 카드 재사용

- **Patch 01 — COMPLETE (renderer source):** 공급원 필터 전환마다 검색 결과 전체 카드와 이벤트 핸들러를 다시 만들지 않고, 같은 결과 묶음에서는 카드 노드를 유지하며 `hidden`만 갱신한다. 새 검색 결과는 전체 교체하고 상세 화면에서 돌아올 때는 공급원 연결 갱신을 반영해 재구성한다.
- **집중 검사 — PASS:** 신규 `switching integrated provider filters` 회귀 1/1, `node --check src/app.js`, `node --check tests/integrated-search.test.cjs`, 대상 diff 검사 통과. 실제 Electron 성능 수치는 측정하지 않았다.
- **Patch 02/03 및 통합 — NOT_CHANGED / NOT_TESTED:** 이 변경은 통합 검색 renderer에만 적용했다. Adult Catalog 로직, Patch 03 registry, 최신 ASAR 생성과 실제 화면 검증은 변경하거나 수행하지 않았다.
- **보호:** 미게시 ASS Rust 후보 및 기존 무관 변경을 보존했다. Cargo 환경 진단은 반복하지 않았다.

## 2026-12-31 상세 회차 제목 및 긴 제목 표시

- **제품 수정 — COMPLETE (source):** 상세 회차 행이 일반 원제 `ep.title`을 직접 우선해 `title_korean`을 무시하던 결함을 고쳤다. 이제 상세 행과 플레이어가 같은 한국어 우선 제목 resolver를 사용하고, 한국어 제목이 없으면 공급원 제목과 회차 번호 fallback을 유지한다.
- **회차 목록 UI — COMPLETE (source):** 제목은 최대 두 줄로 표시하고, 전체 선택 제목을 `title` 속성으로 제공한다. 이로써 좁은 화면에서 제목을 한 줄로 잘라 버리던 표시를 완화했다.
- **검사 — PASS:** `tests/title-display.test.cjs` 12/12, `node --check src/app.js`, 수정 대상 `git diff --check` 통과. 테스트는 한국어 우선, 공급원 제목/번호 fallback, tooltip, 2줄 clamp 선언을 확인한다.
- **화면/통합 — NOT_TESTED:** 실제 Electron 화면 캡처·조작과 생성 ASAR 반영은 수행하지 않았다. `episodeTitle` 공통 렌더러 수정이며 registry 및 Patch 03 모듈 구조는 바꾸지 않았다.
- **Patch 01/02 — REVIEWED:** 이번 범위에서 다른 검색·분류 결함은 코드 근거로 새로 확인되지 않아 알고리즘을 변경하지 않았다. Miruro 등 공급원 응답이 한국어 회차 제목 필드를 제공하는지도 확인되지 않아 임의 매핑은 추가하지 않았다.
- **보호:** 기존 8개 운영 모듈, 미게시 ASS Rust 후보 및 무관한 tracked/untracked 변경을 보존했다. 알려진 Cargo shared-target 접근 거부는 반복하지 않았다.

## 2026-12-31 Adult Catalog 결과 재사용

- **Patch 02 — PARTIAL (renderer source):** Adult Catalog 진행 상태가 바뀌어 같은 목록을 다시 그릴 때 필터링과 정렬을 매번 다시 계산하던 경로에 단일 결과 캐시를 추가했다. 목록 revision, 검색어, 공급원·연도·형식·분류 필터 또는 정렬 기준이 바뀌면 다시 계산한다. 카드 데이터와 사용자 분류 우선순위는 바꾸지 않았다.
- **검사 — PASS:** 신규 집중 회귀 1/1, `node --check src/app.js`, 테스트 파일 구문 검사 및 대상 `git diff --check` 통과. 회귀는 안정된 조건에서 필터/정렬 각 1회만 호출되는지, 필터와 데이터 revision 변경 시 재계산되는지 확인한다. 실제 처리 시간, Electron UI 및 대량 목록 체감 성능은 측정하지 않았다.
- **Patch 01/03 및 생성물 — NOT_CHANGED / NOT_TESTED:** 이번 변경은 Adult Catalog 표시 결과 계산만 다룬다. 최신 ASAR, 실제 화면, 플레이어 기능 및 운영 registry는 변경·검증하지 않았다.
- **보호:** 기존 8개 운영 모듈, 미게시 ASS Rust 후보와 무관한 변경을 보존한다. 실제 설치본 및 사용자 데이터는 변경하지 않았다.

## 2026-12-31 한글 회차 제목 재생 흐름 연결

- **Patch 03 UX — PARTIAL (renderer source):** 상세 회차 목록만이 아니라 플레이어 제목, 이어보기 버튼, 다운로드 카드, 최신 회차 재생 및 영상 서버 전환에서도 같은 회차 제목 resolver를 사용한다. 공급원이 명시한 한국어 제목을 우선하고, 한국어 제목이 없으면 재생 제목은 공급원 제목/번호 fallback, 이어보기 버튼은 짧은 회차 번호를 유지한다. 번역 요청이나 새 저장소를 추가하지 않았다.
- **검사 — PASS:** `tests/title-display.test.cjs` 12/12, 신규 resume-label 집중 회귀 1/1, 변경 JS·검사 파일 구문 검사 및 대상 `git diff --check` 통과. 테스트는 원문 `name`이 영문이어도 플레이어에 4화와 한국어 제목이 분리 표시되고 이어보기 label에는 확인된 한국어 제목이 쓰이는지 확인한다.
- **Patch 03 생성 연결 — NOT_TESTED:** renderer 소스는 수정했지만 OP/ED 및 한글 회차명 Rust 후보의 ASAR 변환·선택 경로를 생성하지 않았다. 운영 registry, 공식 원본 ASAR 및 실제 플레이어 화면은 검증하지 않았다. ASS 후보 변경은 보존했다.
- **Patch 01/02 — NOT_CHANGED:** 이번 범위는 회차 제목 표시·재생 흐름에 한정했다. Adult Catalog 결과 캐시는 별도 기능 단위 커밋에 포함된다.
- **보호:** 미게시 ASS Rust 후보, 기존 8개 운영 모듈 및 무관한 변경을 보존했다. 실제 설치본, 사용자 프로필과 백업은 변경하지 않았다.

## 2026-12-31 통합 검색 공급원 필터 모바일 배치

- **Patch 01 UI — PARTIAL (CSS source):** 공급원 필터 4개를 좁은 화면에서도 한 줄 4개로 압축하던 배치를 650px 이하에서 2열, 380px 이하에서 1열로 전환했다. 필터 의미와 선택 동작은 변경하지 않았다.
- **검사 — PASS:** 신규 breakpoint 집중 검사 1/1, 테스트 구문 검사 및 대상 `git diff --check` 통과. 실제 Electron 화면 캡처와 DPI별 시각 확인은 하지 않았다.
- **보호:** 다른 검색 로직, Patch 02·03, 운영 registry와 미게시 ASS 후보는 변경하지 않았다.

## 2026-12-31 누적 검색 UI 생성 연결

- **공식 기준 — 확인:** 공식 데스크톱 GitHub 릴리스 페이지의 최신 공개 버전은 v0.5.68이다. 확인: https://github.com/whispelyn-byte/LilacAnime-desktop/releases
- **Patch 01 제품 연결 — 수정:** 생성 ASAR에 들어가는 `patch03-bridge.js`는 공급원 필터를 누를 때마다 모든 검색 카드를 다시 만들고 리스너도 교체했다. 이제 같은 결과 집합에서는 카드 노드를 숨김 처리하고, 새 검색 또는 제목·공급원 등 표시 데이터 변경 때만 다시 그린다. 결과 변경 후 공급원 chip과 접근성 설명도 갱신한다. 함께 통합 검색 반응형 CSS의 오래된 manifest SHA를 현재 소스 `3853AF881131E6B676B521789F4107C79EE3B7021C63D6CEAFDA1C103A332508`에, bridge SHA를 현재 소스 `B021885A9DBE456667EF6F432FC94E87111B8A4BD6DDE3FE0D5371A922B7AA3A`에 맞췄다. Rust 생성기는 두 모듈을 `include_bytes!`로 포함하고 manifest 지문과 대조한다.
- **Patch 02/03 — 검토:** Adult Catalog 결과 캐시는 목록 revision 및 검색·필터·정렬 기준으로 무효화되며 카드/분류 변경도 revision을 올린다. 기존 수동 결정과 HTTP 429 정책은 이번 변경에서 건드리지 않았다. 기존 Patch 03 운영 연결과 검증 후보 상태도 변경하지 않았다.
- **집중 검사 — PASS:** bridge 카드 재사용 회귀 1/1 통과: 공급원 필터 전환 시 카드 노드·클릭 핸들러를 보존하고, 같은 결과 객체의 표시 데이터가 바뀌면 다시 그린다. manifest SHA 계약 1/1 통과, bridge/test 구문 검사 및 `git diff --check` 통과. manifest의 7개 런타임 모듈 지문이 각 소스와 일치한다.
- **생성/실행 — NOT_TESTED:** Rust 생성기 실행, 새 ASAR 생성·적용·복원, 실제 Electron/Manager GUI 및 재생은 이 변경에서 수행하지 않았다. 기존 shared Cargo target 접근 차단을 반복하지 않았다. v0.5.68은 기존 격리 후보 경로와 구분하며 운영 설치 가능 상태로 승격하지 않았다.
- **Git/보호:** 기존 ASS 후보, 잠금 파일, 빌드 스크립트와 미추적 자료는 보존한다. 실제 설치본·사용자 프로필·백업·정식 산출물은 변경하지 않았다.

## 2026-12-31 통합 검색 공급원 ID 충돌 수정

- **Patch 01 — 수정:** 서로 다른 공급원 항목이 같은 provider-local `mal_id`를 갖는 경우 별개 작품 결과가 유지돼도, 필터 렌더러가 ID 역색인에서 뒤쪽 그룹으로 덮어써 앞 카드까지 숨길 수 있었다. 재사용 카드와 결과 그룹을 `WeakMap`으로 직접 연결해 공급원 ID 충돌과 필터 표시를 분리했다.
- **생성 경로 — 소스 대조:** manifest의 통합 검색 JS·CSS·bridge 연결을 확인했고 bridge 입력 SHA를 갱신했다. Adult Catalog 추출 구간(`const adultCatalog=`부터 `function toggleLibrary(`) 안에 계산 캐시가 포함된다. 고정 SHA의 v0.5.68 원본 앱에서 `episodeTitle()` 공통 호출 지점도 확인했지만, 해당 한글 제목 모듈은 격리 후보로만 유지한다.
- **집중 검사 — PASS:** 충돌·카드 재사용·manifest SHA 검사 3/3, bridge와 회귀 테스트 `node --check`, 변경 파일 `git diff --check` 통과.
- **생성/트랜잭션 — BLOCKED / NOT_TESTED:** 저장소 표준 `Invoke-RustDevBuild`로 `isolated-validation-candidates` 개발 바이너리를 만들려 했으나 Cargo가 `D:\Codex-Coding-Folder\tools\rust\target\debug\.cargo-build-lock` 열기에서 `Access is denied (os error 5)`로 종료했다. 동일 빌드를 재시도하지 않았다. 현재 소스의 새 ASAR, 적용·제거·복원, 실제 Electron/Manager UI는 확인하지 않았다.
- **Patch 02/03 상태:** Adult Catalog 캐시·생성 구간은 정적 대조만 완료했다. 운영 registry 8개 모듈은 수정하지 않았고, ASS·OP/ED·한글 회차 제목 후보를 운영 등록하지 않았다.
- **보호:** 기존 ASS Rust 후보, 잠금 파일 및 무관한 변경을 보존했다. 실제 설치본, 프로필, 백업, 정식 산출물은 변경하지 않았다.

## 2026-12-31 검색 카드 표시 메타데이터 갱신

- **Patch 01 — 수정:** 카드 재사용 지문이 제목과 일부 공급원 값만 비교해, 같은 검색 결과 객체의 연도·형식·점수·회차 수·방영 정보·검색 일치 종류·썸네일이 갱신돼도 이전 카드를 유지할 수 있었다. 실제 카드에 쓰이는 대표/공급원 제목과 표시 메타데이터를 지문에 넣었다. 공급원 필터 변경만으로 카드를 다시 만들지 않는 동작은 유지한다.
- **생성 연결 — 소스:** 변경된 bridge SHA pin을 갱신했다. `manifest` 계약 검사가 입력 파일 SHA와 pin 일치를 확인한다. 생성 ASAR 자체는 새로 만들지 않았다.
- **집중 검사 — PASS:** ID 충돌, 카드 재사용·갱신, manifest SHA 검사 3/3; bridge와 테스트 `node --check`; 변경 파일 `git diff --check` 통과.
- **나머지 영역:** Patch 02 캐시 코드는 앱 추출 범위에 포함되는 것을 정적으로 확인했으며 추가 변경은 하지 않았다. Patch 03 기존 운영 8개와 후보 registry는 변경하지 않았다. 생성 ASAR/실제 Electron은 NOT_TESTED이며 Cargo 표준 개발 빌드는 앞 섹션의 lock 접근 거부로 BLOCKED 상태다.

## 2026-12-31 검색 결과 상세 진입 ID 충돌 보호

- **Patch 01 — 수정:** 검색 카드가 전달한 `groupKey`와 공급원 ID를 함께 확인해 상세 그룹을 찾도록 했다. 다른 공급원의 동일 로컬 ID가 캐시 역색인을 덮어도 카드에서 선택한 작품의 공급원 그룹으로 들어간다.
- **검사 — PASS:** 동일 ID의 서로 다른 작품 중 첫 번째 그룹을 열 때 RE:Anime 공급원이 유지되는 집중 회귀 1/1 통과. manifest pin, 구문 검사 및 `git diff --check`는 변경 후 함께 재실행한다.
- **생성/실행 — NOT_TESTED:** bridge 입력 지문을 업데이트했으며 Rust Cargo 잠금 거부로 최신 ASAR 생성·적용·복원 및 GUI는 계속 BLOCKED/NOT_TESTED다. 운영 registry는 변경하지 않았다.

## 2026-12-31 생성 경로 검색 카드 공급원 충돌 보호

- **Patch 01 — 수정:** 고정 v0.5.68의 공식 카드가 `openDetail(mal_id)`만 호출해, 서로 다른 검색 그룹에서 같은 provider-local ID가 재사용되면 선택 그룹을 식별하지 못할 수 있었다. 생성 ASAR에 포함되는 Patch 03 bridge가 통합 검색 카드에 그룹 참조를 `WeakMap`으로 연결하고 클릭·Enter·Space 진입 시 선택 공급원과 groupKey를 전달한다. 하트 버튼 동작은 유지하고 재렌더 시 카드별 이벤트 중복을 막는다.
- **상세 공급원 선택 — 수정:** `chooseSource`, 상세 picker 선택 표시와 접근성 설명, 상세 그룹/회차/화질 캐시를 provider+ID 기준으로 맞췄다. 앱 진입 경로의 `preferredSourceProvider` 및 검증된 `sourceGroup`도 브리지에서 읽는다. 공급원 항목의 로컬 ID가 같아도 상세 전환과 캐시가 서로 덮이지 않는다.
- **생성 연결 — PASS (정적 계약):** Rust transaction이 `INTEGRATED_JS`와 `PATCH_BRIDGE`를 `include_bytes!`로 읽는 경로를 대조했다. manifest의 두 runtime SHA를 소스 바이트에 맞췄고 manifest 테스트가 모든 runtime pin 일치를 확인했다.
- **검사 — PASS:** 통합 검색·Patch 03 global integration·manifest contract 174건 중 156 통과, 18 스킵, 실패 0. 18건은 생성 ASAR/명시적 source tree가 필요한 검사라 실행하지 않았다. 변경 JS·테스트 `node --check`와 `git diff --check` 통과.
- **통합/화면 — NOT_TESTED:** 현재 변경을 포함한 개발 ASAR 생성, 격리 적용·제거·복원, 실제 Electron/Manager 화면은 확인하지 않았다. Cargo shared target 잠금 접근 거부는 기존 확인 상태이며 재시도하지 않았다. Patch 03 운영 8개와 후보 승격 상태는 변경하지 않았다.
- **기준 버전:** 공식 릴리스 페이지에서 v0.5.68이 최신으로 확인됐다. v0.5.68은 이어보기 카드 크기 통일을 이미 제공하므로 해당 기능은 중복 수정하지 않았다.
- **보호:** 실제 설치본, 사용자 프로필, 기존 백업, v0.2.3 산출물, 무관한 lock/build 변경 및 ASS 후보는 변경·게시하지 않았다.

## 2026-12-31 v0.5.68 생성 통합 및 격리 적용·복원 검증

- **Cargo/관리자:** 저장소 공용 target의 표준 MSVC Invoke-RustDevBuild 경로에서 isolated-validation-candidates 개발 관리자를 빌드했다. 현재 관리자는 v0.5.68을 인식하고 8개 운영 Patch 03 모듈과 별도 ASS 후보를 구분한다.
- **개발 프리뷰:** 공식 원본 SHA 863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2에서 9개 후보(운영 8개 + ASS)를 합성했다. receipt 결과는 EXPORTED, ASAR SHA F4FF5EAB1CFB5C2ADCB5314E22DFBDA23CC2923FF63A718576A439906FB59916, 변경 파일 22개다. receipt에는 installable=false, registered=false가 유지된다. 변경 파일별 SHA는 ASAR와 대조했다.
- **격리 제품 적용:** v0.5.68 테스트 루트에서 01+02+03과 운영 registry 8개를 적용해 APPLIED를 확인했다(ASAR SHA F78919E417CECD5DD9108B070EFD2654E854AAF20CAFAED4F377F159FC447264, ASS 미포함). 주간 정렬 모듈을 제외한 7개 구성으로 전환한 뒤 8개 전체를 재적용했다. 제거 후 상태는 UNPATCHED이고 원본 ASAR SHA가 공식 지문과 일치했다. 프로필 sentinel SHA 1F6237D332EB2A8BC247BABA9EF7CFCA3877B1AC913AB10A72797C3489010BA2는 작업 전후 동일했다.
- **Patch 01/02 집중 검사:** Patch 01 검색·renderer·bridge 검사 165건 중 164 통과, 1 스킵, 실패 0. Patch 02 metadata 검사 57건 중 56 통과, 1 스킵, 실패 0. Patch 02의 페이지 메타데이터 테스트가 캐시 함수 삽입 뒤 잘못된 함수 경계를 추출하던 테스트 헬퍼를 바로잡았다. 앱 분류 알고리즘은 변경하지 않았다.
- **실제 화면:** NOT_TESTED. 격리 루트의 LilacAnime.exe는 56바이트 테스트 stub이라 실제 renderer 창을 띄우지 않았다. 실제 설치본·사용자 프로필은 조작하지 않았다.
- **검증 도구 한계:** verify-combined-preview는 PATCH03_ISOLATED_CANDIDATE_PREVIEW receipt 형식을 받지 않아 원본 버전 누락으로 거부했다. 후보 preview receipt와 파일별 해시 확인, 그리고 운영 모듈의 실제 격리 트랜잭션은 각각 별도로 검증했다.
- **Git/보호:** 기존 unrelated tracked/untracked 변경과 ASS 후보 registry는 보존했다. 정식 패키징, 태그 및 공개 릴리스는 수행하지 않았다.

## 2026-12-31 상세 진입 키보드 및 경합 회귀 보강

- **Patch 01 회귀:** 검색 상세 통합 테스트에 Space 키 진입, 즐겨찾기 클릭이 상세 열기로 전파되지 않는 동작, 같은 ID를 공유하는 공급원 상세 요청의 역순 완료 처리를 추가했다. 오래된 응답이 최신 Miruro 선택 상태를 덮지 않는 것을 확인했다.
- **집중 검사 — PASS:** 상세 ID 충돌·공급원 전환·늦은 응답·키보드·즐겨찾기 대상 테스트 3/3, 테스트 구문 검사 및 대상 diff 검사 통과.
- **실제 GUI — NOT_TESTED:** 저장소의 전체 크기 실행 복사본은 v0.5.67이며 ASAR가 고정 v0.5.67 SHA와 일치한다. v0.5.68 격리 루트의 실행 파일은 56바이트 stub이므로 현재 버전 GUI 확인에는 사용하지 않았다. 기존 01+02+03 적용·제거·복원 결과는 앞 항목의 격리 트랜잭션 기록을 유지한다.
- **제품 변경:** 이번 후속 변경은 회귀 테스트만 추가했으며 renderer/bridge 알고리즘과 운영 registry는 수정하지 않았다.

## 2026-12-31 v0.5.68 11개 Patch 03 후보 합성 및 격리 트랜잭션

- **개발 프리뷰 — PASS:** 고정 공식 v0.5.68 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 기존 운영 8개 모듈과 ASS·OP/ED 단축키·한글 회차 제목 후보를 합성했다. 프리뷰 SHA `25247B030F50B74784EFCEC6D625DF9E1143350BD7930B56FB9BA3E89C7C0EC2`; receipt의 변경 파일 24개 SHA가 ASAR 내용과 모두 일치했다. 상태는 `installable=false`, `registered=false`이며 운영 registry에는 후보를 추가하지 않았다. 프리뷰 파일은 재생성 가능한 task-temp 산출물이다.
- **격리 적용·전환·복원 — PASS:** 검증 APPDATA를 프로세스 범위에서 격리 profile로 설정한 상태에서 11개 후보 적용 `APPLIED` (ASAR `00910C0663C61B2B99496659FFB105D5FF40A601950B1462C3E717918E319F57`), 플레이어 3개 후보로 전환 `APPLIED` (`EA8E1A6E3F39F69CC4B33A5AEDD7B2EBA1DC9D6F0EF5BAF5A2263FD0EAA4D967`), 11개 재적용 `APPLIED` (첫 적용 SHA와 동일), 후보 제거 `UNPATCHED`를 확인했다. 최종 ASAR는 공식 원본 SHA와 일치했고 sentinel SHA `1F6237D332EB2A8BC247BABA9EF7CFCA3877B1AC913AB10A72797C3489010BA2`는 전후 동일했다. APPDATA는 스크립트 종료 때 기존 프로세스 값으로 복원됐다.
- **운영 상태·UI — PARTIAL / NOT_TESTED:** 운영 Patch 03 registry는 기존 8개를 유지한다. ASS, OP/ED 단축키, 한글 회차 제목은 개발용 합성 및 격리 트랜잭션만 검증했으며 실제 렌더링 정책을 충족하기 전까지 운영 등록 및 일반 설치는 허용하지 않는다. 격리 v0.5.68의 `LilacAnime.exe`는 56바이트 stub(SHA `3EC3B1F20BA8EED436AA426B93649BD6EE6028DB4EAF540FBEE98247D7F5EE57`)이어서 앱을 실행하지 않았다. 실제 GUI, 영상 재생, 성능은 NOT_TESTED다.
- **격리 기록:** 검증 profile에는 트랜잭션이 만든 원본 백업과 상태 이력이 남아 있어 보존했다. 앞선 8개 운영 모듈 격리 E2E는 APPDATA를 이 profile로 제한하지 않은 채 실행됐다. 제거 후 실제 사용자 APPDATA 아래 해당 설치별 상태 경로가 없음을 확인했지만 실행 전 스냅샷이 없어 일시적인 profile 쓰기 여부는 미확정이다. 실제 설치 ASAR는 이번 작업에서 변경하지 않았다.
- **재사용 검사:** Patch 01 집중 검사 165건 중 164 통과·1 스킵, Patch 02 집중 검사 57건 중 56 통과·1 스킵 결과는 관련 제품 입력이 바뀌지 않아 기존 증거로 유지했다. 신규 전체 Node/Rust/실제 Electron 검사는 실행하지 않았다.
- **Git/보호:** 이번 검증 기록 외 제품 소스와 운영 registry는 수정하지 않았다. 기존 unrelated 변경 11개 및 미게시 ASS 후보를 보존한다.

## 2027-01-01 v0.5.68 격리 Electron 실제 화면 및 방영표 정렬 상태

- **격리 실행 — PASS:** 기존 전체 v0.5.68 검증 복사본만 실행했다. ASAR는 11개 모듈 적용 SHA `00910C0663C61B2B99496659FFB105D5FF40A601950B1462C3E717918E319F57`였고, 앱 URL·UA와 프로세스 경로가 격리 복사본인지 CDP로 확인했다. `--user-data-dir`, APPDATA, LOCALAPPDATA, USERPROFILE, HOME, TEMP/TMP 및 XDG 경로는 validation profile 아래에 제한했다. 검색·상세·카탈로그·설정 화면을 실제 renderer로 확인하고 임시 캡처를 남겼다.
- **Patch 01 — PARTIAL (실제 UI):** `진격의 거인` 검색이 공급원 응답 24개를 표시했고 검색 카드에서 상세 화면을 열었다. 실제 상세에는 원제·연도·형식, 12개 회차 및 관련 작품 그룹이 나타났고 renderer 오류는 없었다. 공급원 필터 전환과 실제 재생/이어보기는 이번 실행에서 확인하지 않았다.
- **Patch 02 — PARTIAL / BLOCKED by service:** Adult Catalog의 검색·정렬·공급원/연도/형식/분류 필터, 대기열 영역이 렌더링됐다. 실서비스 AniList가 HTTP 429를 반환해 재확인 필요 12개로 멈췄고 자동 재시도는 없었다. 목록이 비어 있어 자동 분류 정확도, 수동 분류 및 대량 작업 동작은 NOT_TESTED다.
- **Patch 03 — PARTIAL (실제 UI):** 적용본에서 기존 8개 운영 모듈과 3개 후보 스크립트가 실제 renderer에 로드됐다. 한국어 장르 및 관련 작품 그룹 라벨을 상세에서 확인했고 회차 자막 확인 1건은 `한글 자막 없음`으로 표시됐다. 설정 화면의 OP/ED 기본 키는 `S`, ASS 일반 대사 스타일은 꺼짐이었다. 격리 프로필에 시청 기록이 없어 기록 그룹화 및 이어보기 카드 동작은 NOT_TESTED이며 실제 영상·seek·ASS 렌더링도 확인하지 않았다. 운영 registry는 변경하지 않았다.
- **발견/수정 — 주간 방영표:** 실제 실행에서 정렬을 `회차 번호순`으로 바꾸면 카드 순서는 바뀌지만 상태는 계속 `방영 시간순`이라고 표시되는 결함을 재현했다. `weekly-schedule-sort.js`가 선택된 모드로 상태 설명을 갱신하고 기본 순서 또는 공급원 정보 부재 때 이전 라벨을 복구하도록 수정했다. 고정 v0.5.68 renderer에 새 소스만 임시 주입한 CDP smoke에서 `14화, 11화` 순서와 `정렬: 회차 번호순`을 확인하고 기본 순서로 복구했다. 이 smoke는 생성 ASAR 검증이 아니다.
- **검사 — PASS:** `tests/patch03-weekly-schedule-sort-candidate.test.cjs` 5/5, 모듈 및 테스트 `node --check`, `git diff --check` 통과. 실제 병목 및 성능 수치는 측정하지 않았다.
- **ASAR/복원 — PARTIAL:** 새 ASAR는 만들지 않았다. 실제 Electron 검사는 코드 수정 전 생성된 11개 모듈 ASAR를 사용했다. 공통 manager CLI로 격리 적용을 제거했으며 종료 상태 `UNPATCHED`, manager 종료 코드 0, 복원된 `app.asar` SHA는 공식 원본 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`와 일치했다. 앱은 CDP 정상 종료 후 격리 앱 경로 프로세스 0개였다. 새 source fix를 패키지에 반영하려면 기존 Rust manager를 다시 빌드하고 해당 합성을 해야 한다. 이전 shared Cargo target 잠금 접근 거부를 반복하지 않았다.
- **프로필/관리자 — PARTIAL:** manager CLI 실행은 프로세스 전용 격리 환경을 사용했다. 통합 실행 스크립트의 즉시 환경 비교는 false를 반환했으나, 같은 APPDATA/LOCALAPPDATA/USERPROFILE/HOME/TEMP/XDG 변수 설정의 별도 round-trip 검사는 통과했고 환경 변경은 실행 셸 프로세스 범위에 한정됐다. 첫 비교의 불일치 원인은 확정하지 못했다. 과거 E2E의 실제 사용자 APPDATA 일시 쓰기 여부도 계속 미확정이다. Manager GUI는 Electron 앱 의존성이 설치되어 있지 않아 실행하지 않았고, 의존성을 다운로드하지 않았다.
- **Git/보호:** 기존 unrelated 변경 11개와 미게시 ASS Rust 후보를 보존했다. 실제 설치본, 기존 백업, 사용자 프로필, 정식 패키지 및 v0.2.3 산출물은 변경하지 않았다. 신규 제품 변경은 weekly sort 모듈·집중 회귀 및 이 상태 기록만이다.

## 2027-01-01 v0.5.68 누적 생성·Manager 및 모듈 등록

- **Cargo/Manager 빌드 — PASS:** 표준 `Invoke-DevHeavyBuild`와 `Invoke-RustDevBuild`를 사용해 공용 MSVC target에서 `CARGO_INCREMENTAL=0`으로 `dino-native-manager` GUI 개발 빌드를 완료했다. 별도 target, lock 삭제, 권한 변경은 없었다. 기존 dead-code 경고 94개는 남아 있다.
- **Patch 03 — 제품 연결:** 검증된 기존 운영 모듈 8개에 OP/ED 단축키와 명시된 한국어 회차 제목 표시를 추가해 운영 registry를 10개로 확장했다. ASS 일반 대사 스타일은 계속 미등록 후보로 둔다. Registry 집중 테스트 23개 통과·1개 의도적 skip, Manager 등록 수 회귀 1/1 통과. 이전 11개 후보의 격리 apply·전환·복원 결과는 모듈 변환 코드가 동일해 재사용한다.
- **생성 결과 — PARTIAL:** 고정 v0.5.68 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 01+02 프리뷰를 생성하고 격리 앱에 적용했다. 적용 ASAR SHA `14FA455B15FBF4AC44EF48024752A746FA342551512B5523477734BA3EC25FAA`. 별도 Patch 03 후보 프리뷰 SHA `521CB5520159F8E273E04CD6192869EE86402412D742FDA04F9354DB26920FFB`는 10개 모듈을 담지만 `installable=false`, `registered=false`다. 누적 01+02+03 생성은 공식 v0.5.65 Flix proxy 지문 불일치에서 안전하게 차단됐다.
- **격리 복원 — PASS:** 공통 Manager `uninstall`으로 01+02 적용을 제거했고 결과 상태 `UNPATCHED`, 최종 ASAR SHA는 공식 원본과 일치했다. 첫 read-only 복원 시도는 다른 격리 프로필을 사용해 ledger 미발견으로 차단됐고, 올바른 검증 프로필에서 같은 안전 트랜잭션으로 복원했다. 우회나 직접 덮어쓰기는 없었다.
- **Patch 02 — 실제 renderer 로컬 검증:** 서비스 요청 없이 합성 로컬 작품으로 명시 장르 자동확정, 모호한 항목의 수동 제외, 수동 포함, 복합 필터, 2건 재확인 대기열 및 현재 페이지 2건 선택을 확인했다. AniList 실서비스 분류는 검증하지 않았다. Patch 01 검색·상세 실서비스 확인은 변경 입력이 그대로인 기존 24결과/12회차 증거를 재사용했다.
- **Manager GUI — PARTIAL:** 일반 GUI 빌드를 격리 프로필과 격리 v0.5.68 경로로 최소 실행했다. 창 제목 및 창 핸들을 확인하고 정상 종료했으며 UI 설정은 task-temp 프로필에만 저장됐다. 화면 구성의 시각 캡처는 하지 않았다. updater 설치 표식이 현재 개발 EXE와 맞지 않아 업데이트 확인은 시작 전에 차단됐으며 실제 updater 교체·복구는 검증하지 않았다.
- **환경·성능:** 이번 실행에서 APPDATA/LOCALAPPDATA/USERPROFILE/HOME/TEMP 및 XDG 경로는 격리 프로필을 사용했고 프로세스 환경은 종료 때 복원했다. 이전 환경 비교 false의 원인은 미확정이며 과거 사용자 APPDATA의 일시 쓰기 여부도 미확정이다. 신규 실제 성능 수치는 측정하지 않았다.
- **Git/보호:** 실제 설치본, 사용자 데이터, 기존 백업 및 v0.2.3 산출물은 변경하지 않았다. 기존 ASS 수정·의존성 lock·빌드 파일·미추적 자료는 이 작업 커밋 대상에서 제외하고 보존한다.

## 2027-01-01 v0.5.68 Patch 03 생성 경로와 레거시 Flix 분리

- **원인 및 구현:** 일반 개발 프리뷰가 `DoubleSpeedBuffering` 비트를 과거 정적 Patch 03(Flix)로 해석해 v0.5.65 프록시 SHA를 검사하면서, v0.5.68의 현재 registry 모듈 합성도 함께 차단했다. 레거시 SHA 가드는 유지하고 새 Patch 03 프리뷰는 고정 v0.5.68 원본 SHA를 확인한 뒤 운영 registry의 모듈 선택·생성 경로를 사용하도록 분리했다. v0.5.68 이외 버전의 새 Patch 03 프리뷰와 외부 리소스/ASAR 제거가 필요한 단독 프리뷰는 거부한다.
- **프리뷰 기록 보호:** 새 receipt schema 3은 `installable=false`, `registered=false`를 고정한다. 검증 시 고정 원본, 현재 registry 모듈 집합, 생성 manifest 지문, 제외 모듈, 변경 경로·해시 및 결과 ASAR 구조를 다시 대조한다. 과거 schema receipt 검증과 설치·복원 경로는 그대로 유지한다.
- **검사:** 라우팅 회귀 테스트를 추가했다. `git diff --check`는 통과했다. Rust 집중 테스트는 표준 개발 빌드 wrapper에서 공유 target 잠금 `D:\Codex-Coding-Folder\tools\rust\target\debug\.cargo-build-lock`의 Access denied(os error 5)로 컴파일 전 차단됐다. rustfmt 구성 요소도 설치되어 있지 않아 포맷 검사는 실행할 수 없었다.
- **통합 상태:** 이 변경을 포함한 최신 ASAR 생성, Patch 01+02+03 실제 합성, 격리 적용·제거·복원, Electron GUI, Manager 및 Updater는 새 코드 기준으로 `NOT_TESTED`다. 이전 11개 후보 합성/E2E 결과는 현재 운영 registry와 receipt 경로가 다르므로 이 변경의 검증으로 재사용하지 않는다. Patch 01·02 제품 로직과 운영 registry에는 이번 수정이 없다.
- **보호/Git:** 실제 설치본, 사용자 데이터, 기존 백업 및 v0.2.3 산출물은 변경하지 않았다. 기존 unrelated 변경 6개와 미추적 항목 5개, ASS 후보를 이번 변경 범위에서 제외해 보존한다. 게시 결과는 최종 Git 상태로 확인한다.
## 2027-01-01 v0.5.68 Patch 01+02+03 전체 조합 생성 및 격리 트랜잭션

- **공식 버전:** GitHub 공식 릴리스 페이지의 최신 공개 버전은 v0.5.68이다. 릴리스는 이어보기 카드 크기 통일과 자막 싱크 조절을 개선했지만, 현재 모듈의 저장 위치 표시·seek/종료 저장 및 회차별 한글 자막 확인은 같은 수용 조건을 충족하지 않아 유지했다.
- **Cargo/Native Manager — PASS:** 기존 공용 MSVC target과 `CARGO_INCREMENTAL=0`을 사용했다. 일반 sandbox에서는 기존 shared lock 접근 거부가 있었고, 승인된 표준 실행 경로로 같은 target의 manager dev 빌드와 집중 회귀 1/1이 통과했다(145 filtered). 별도 target·lock 삭제·권한 변경은 없었다. dev 빌드 경고 221개는 기존 경고 포함으로 남겼다.
- **개발 ASAR — PASS:** 공식 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`에서 `01+02+03`을 생성했다. ASAR SHA `EB3DF5485B8904E23A87E8B52A2EF304C736DB51344693D28B1FC2A08B981CAB`, 변경 파일 34개, Patch 03 운영 모듈 10개, manifest SHA `711C519C96EA7FA79FE1700E8A0B102A45FE47E36AC5EBCBF673E217AF87C41E`. preview verify에서 receipt 및 실제 변경 파일 SHA가 일치했다. 프리뷰는 `installable=false`, `registered=false`; 후보 ASS는 운영 모듈에 포함되지 않는다.
- **격리 적용·재적용·복원 — PASS:** `task-temp` 아래 설치 복사본과 APPDATA 격리 profile에서 10개 Patch 03 모듈을 적용(`APPLIED`), 동일 선택 재적용(`ALREADY_APPLIED`), 제거(`UNPATCHED`)했다. 적용 SHA는 생성 ASAR와 일치했고 복원 SHA는 공식 원본과 일치했다. pending journal 및 임시 교체 파일은 남지 않았으며 profile sentinel SHA는 전후 동일했다. 한 차례 재적용 시 stale `.dino-copying` 안전 가드가 거부했으나 우회하지 않았고 정상 제거 후 새 순서 검증을 통과했다. 작업 프로세스 환경 변수는 원래 값으로 복원됐다.
- **실제 앱/GUI 및 잔여 영역 — NOT_TESTED:** 격리 root에는 56바이트 transaction fixture EXE만 사용했으므로 Electron을 실행하지 않았다. 실제 검색 공급원 전환·재생, 분류 서비스, ASS 렌더링, Native Manager GUI, Updater 교체·복구 및 성능은 확인하지 않았다. Patch 01/02 renderer 로직은 이번 회차에서 변경하지 않았다. 과거 실제 사용자 APPDATA의 일시 쓰기 여부도 미확정으로 유지한다.
- **보호/Git:** 공식 원본, 실제 설치본, 사용자 프로필, 보존 백업 및 정식 산출물은 변경하지 않았다. 기존 unrelated tracked 6개와 untracked 5개를 보존했다.

## 2027-01-01 v0.5.68 생성 ASAR 통합 검색 재시도 및 renderer 확인

- **공식 버전:** GitHub 공식 최신 공개 버전은 `v0.5.68`이다. 고정 원본 SHA `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`를 사용했다.
- **Patch 01 사용성:** 통합 검색에서 `failed`/`partial` 공급원마다 필터와 분리된 접근성 재시도 버튼을 추가했다. 버튼은 해당 공급원만 원문 검색어로 재요청하고, 오래된 해당 공급원 결과만 교체하며 다른 공급원의 결과·제목 근거를 보존한다. 재시도는 기존 AbortController/검색 sequence를 써서 새 검색·화면 이탈 후 늦은 응답이 덮지 못하게 했다. 작은 창에서도 필터와 재시도를 따로 조작할 수 있게 배치했다.
- **생성 경로 및 무결성:** `integrated-search.css`와 운영 `patch03-bridge.js`의 실제 SHA에 맞춰 Patch 03 manifest 지문을 갱신했다. 공식 원본에서 필터 DOM을 동적으로 만들 때도 `role=group`을 설정한다. 기존 preview guard가 오래된 Manager 내장 CSS와 불일치를 거부한 후, 표준 공유 MSVC target/wrapper로 Native Manager dev CLI를 다시 빌드했다. 빌드 PASS; 기존 dead-code 포함 경고 221개는 유지했다.
- **개발 ASAR — PASS:** 고정 v0.5.68 원본에서 `01+02+03` preview를 새로 생성·검증했다. SHA-256 `00FE75F6FB122BCA4D61D865C8AF923F4ECFC6FD852B93A578DF047D0784759C`; Patch 03 운영 모듈 10개와 34개 변경 파일을 포함했다. ASAR 안의 CSS `640296CE839A6E60DFFFED2DB50FEF7CFFF92DA8EE9697F048BC23574CC91217` 및 최종 bridge `B94CD29156517E6C3FC9B83C16E28658305A03877DFE12B6425AE9AA007311B6`가 현재 소스 바이트와 일치했다. 프리뷰는 `installable=false`, `registered=false`다. 임시 preview는 표준 래퍼가 안전 검사 후 정리했다.
- **집중 검사 — PASS:** 소스 renderer 테스트 11/11, 새 preview를 읽는 Patch 03 계약 테스트 18/18, Phase 1 synthetic Electron renderer를 통과했다. 패키지 renderer 검사에서 합성 검색 IPC 26회, 공급원 resolve 2회, renderer 오류 0, 외부 요청 시도 0이었다. Adult Catalog 재진입, 로컬 테스트 회차와 VTT, 이어보기, `pagehide` 위치 flush(5.75/12초→48%) 및 재시작 후 유지도 확인했다. 재시도 테스트는 ASAR 기반 계약 fixture에서 Miruro 실패 후 해당 공급원만 재요청되고 RE:Anime 결과가 보존되며 상태가 ready로 갱신되는지 확인했다.
- **실제 실행 범위:** 이는 생성 ASAR를 사용한 Electron Chromium renderer와 합성 IPC/로컬 매체 fixture 검증이다. 실제 공급원·AniList·영상/자막 제공 서버, 전체 설치 복사본의 상호작용, 실제 OP/ED 재생, ASS 렌더링은 확인하지 않았다. 이번 새 preview의 설치·제거·원본 복원은 재실행하지 않았다. Native Manager GUI, Updater 및 실제 성능은 `NOT_TESTED`다. 과거 실제 사용자 APPDATA의 일시 쓰기 여부는 미확정이다.
- **검사/보호:** 변경 JS의 `node --check`, 집중 테스트, `git diff --check` 통과. 전체 Node/Rust suite와 전체 조합 행렬은 실행하지 않았다. 실제 설치본, 프로필, 기존 백업 및 v0.2.3 산출물은 변경하지 않았다.

## 2027-01-01 v0.5.68 공급원 재시도 안정성 후속

- **Patch 01 — PARTIAL:** 실제 공급원 재시도 중 다른 공급원의 재시도 버튼을 눌러 진행 중 요청이 취소·교체될 수 있었고, 재시도 응답이 `partial`이면 해당 공급원의 기존 표시 결과가 지워질 수 있었다. 앱과 생성 경로의 bridge에 동시 재시도 잠금을 연결해 활성 공급원은 `검색 중…`, 다른 공급원은 `대기 중`으로 비활성 표시한다. 취소·새 검색 시 잠금과 표시를 초기화한다. 새 재시도가 `ready`일 때만 해당 공급원 결과를 교체하고, 불완전 응답은 새 항목을 더하면서 이전 행·상태·다른 공급원 결과·제목 변형 근거를 보존한다.
- **변경 파일:** `src/app.js`, `src/integrated-search.js`, `patches/patch03/patch03-bridge.js`, `patches/patch03/manifest.json` 및 집중 회귀 테스트 5개. 플레이어 failover 검사는 기존 스트림 선택 경계를 포함하도록 테스트 harness를 보강했으며 플레이어 제품 소스는 바꾸지 않았다. 현재 source SHA는 integrated-search `581001265A04675E8CEF110F66F251F797F4340FAF7F24FB91663A516001D79B`, bridge `009E903D1C06F62BD51A0B007EEF79342AA04AFF7C8426CAE4D78149A4821E4F`이고 manifest pin과 일치한다.
- **집중 검사 — PASS:** 통합 검색 `76 PASS / 1 SKIP`, renderer 재시도 `12/12`, player failover `12/12`, Adult Catalog metadata `48 PASS / 1 SKIP`; 변경 JS 및 테스트 `node --check`, manifest SHA 집중 검사 `1/1`, `git diff --check` 통과. 전체 source-root Patch 03 계약 검사는 완료 증거가 없어 PASS로 간주하지 않는다.
- **Patch 02 — PARTIAL:** 분류 알고리즘과 사용자 결정 우선순위는 바꾸지 않았다. 동일한 검색·필터 조건으로 카탈로그를 다시 그릴 때 활성 필터 chip DOM을 재사용해 메타데이터 상태 갱신이 키보드 포커스 대상을 불필요하게 교체하지 않게 했다. DOM 재사용 회귀를 포함한 Adult Catalog 집중 검사 `48 PASS / 1 SKIP`. 기존 로컬 합성 데이터 검사 기록은 유지하며 실제 AniList 응답은 이번에 호출하지 않았다. v0.2.4의 분류 정확도·대량 관리 목표는 완료되지 않았다.
- **Patch 03 — PARTIAL:** bridge와 manifest가 현재 소스를 가리키도록 갱신됐다. 기존 운영 모듈 10개와 ASS 후보 상태는 변경하지 않았으며 ASS는 운영 등록되지 않았다. v0.5.68이 확인된 최신 공식 버전이지만 이번 회차에서 10개 모듈의 공식 수정 여부를 각각 재판정하지 않았다.
- **UI/성능:** Patch 01 재시도 버튼에 활성·대기 상태와 접근성 busy 상태를 연결하고 Patch 02 활성 필터 chip을 안정적으로 재사용한다. 실제 생성 ASAR renderer 화면 비교는 하지 않았다. 이 변경의 DOM 측정값과 CPU, RAM, 네트워크 및 렌더링 성능 수치는 `NOT_TESTED`다.
- **Rust/Manager/Updater — BLOCKED / NOT_TESTED:** 표준 공용 MSVC Cargo 경로는 컴파일 전 `D:\Codex-Coding-Folder\tools\rust\target\debug\.cargo-build-lock`의 `Access is denied (os error 5)`, Cargo exit 101로 중단됐다. 같은 실패를 재시도하지 않았다. 최신 Manager 빌드와 Updater 교체·복구 검증은 미실행이다.
- **ASAR 및 실제 실행 — BLOCKED / NOT_TESTED:** 고정 v0.5.68 원본 SHA는 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`다. 이 회차 변경이 들어간 최신 ASAR는 생성하지 않았다. 이전 preview SHA `00FE75F6FB122BCA4D61D865C8AF923F4ECFC6FD852B93A578DF047D0784759C`는 당시 bridge SHA `B94CD29156517E6C3FC9B83C16E28658305A03877DFE12B6425AE9AA007311B6`를 포함하므로 현재 입력 검증에 재사용할 수 없다. 격리 적용·제거·원본 복원, 실제 Electron 화면, 실제 영상/자막/ASS 재생은 이번 변경 기준으로 확인하지 않았다.
- **Git/보호:** 사용자 지정 지침에 따라 커밋·푸시하지 않았다. 기존 무관 변경 6개와 미추적 항목 5개, ASS 후보를 건드리거나 staging하지 않았다. 실제 설치본, 사용자 프로필, 원본·백업 및 v0.2.3 산출물은 변경하지 않았다.

## 2027-01-01 v0.5.68 최신 입력 진단 및 재시도·필터 회귀

- **요약 상태:** Patch 01 `PARTIAL`, Patch 02 `PARTIAL`, Patch 03 운영 모듈 `PARTIAL`, Cargo/최신 ASAR/격리 통합 `BLOCKED`, 실제 Electron 공급원·재생·ASS/Manager/Updater `NOT_TESTED`, 성능 측정 `NOT_TESTED`. 이전 ASAR와 E2E 결과는 이번 소스 해시의 증거로 사용하지 않았다.
- **Cargo 차단 진단 — 원인 미확정:** 공유 잠금 `D:\Codex-Coding-Folder\tools\rust\target\debug\.cargo-build-lock`은 존재하는 0바이트 일반 파일이며 소유자는 현재 사용자다. 해당 파일과 상위 target 경로 ACL에는 상속된 사용자 쓰기 권한이 있고 명시적 deny 항목은 확인되지 않았다. 잠금 파일 read-only open은 성공했다. 조회한 프로세스 목록에는 `cargo`, `rustc`, `dino-native-manager`가 없었으며 `handle.exe`/`handle64.exe`는 사용할 수 없었다. Cargo/Rust 도구는 관리 도구 경로, `CARGO_HOME`/`RUSTUP_HOME`은 공유 도구 경로, `CARGO_INCREMENTAL=0`이며 `CARGO_TARGET_DIR` 환경 값은 없었다. 승인된 `tools/dev-env.ps1` 래퍼는 공용 target, stable MSVC, locked/offline 및 공유 build wrapper를 선택한다. 이전 `Access is denied (os error 5)`는 Cargo exit 101의 컴파일 전 잠금 접근 지점에서 발생했다. 현재 ACL·read-only 관찰은 당시 거부 원인을 설명하지 못하고 과거 handle 사용 여부도 확인할 수 없어 원인은 미확정이다. 환경 변화 없이 동일 빌드를 반복하지 않았고 별도 target 생성, lock/ACL/프로세스 변경은 하지 않았다. Rust 컴파일 실패가 아니라 `BLOCKED_BEFORE_COMPILE`이다.
- **고정 입력과 생성 ASAR:** 확인된 공식 v0.5.68 원본 SHA-256은 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`다. 현재 `src/integrated-search.js` SHA는 `581001265A04675E8CEF110F66F251F797F4340FAF7F24FB91663A516001D79B`, `patches/patch03/patch03-bridge.js` SHA는 `009E903D1C06F62BD51A0B007EEF79342AA04AFF7C8426CAE4D78149A4821E4F`이며 Patch 03 manifest의 두 runtime pin과 일치한다. 그 manifest의 상위 공식 기준 메타데이터는 v0.5.54 및 추가 v0.5.55를 가리키므로, 현재 runtime pin 일치만으로 v0.5.68 호환성이 증명되지는 않는다. 확인되지 않은 기준 메타데이터를 임의 변경하지 않았다. 이번 소스를 포함하는 새 01+02+03 ASAR는 생성하지 않았다(`BLOCKED`, SHA 없음). 앞선 preview `00FE75F6FB122BCA4D61D865C8AF923F4ECFC6FD852B93A578DF047D0784759C`는 이전 bridge bytes를 포함해 stale이며 재사용하지 않았다. 따라서 현재 변경의 전체 변경 파일 해시·receipt 확인 및 `registered=false`, `installable=false`인 최신 프리뷰 확인은 미완료다.
- **Patch 01 — 집중 회귀 PASS / 제품 통합 PARTIAL:** `mergeProviderRetryResults`는 실패·부분 응답에서 공급원 기존 행과 상태를 보존하고 부분 신규 행을 병합하며, `ready`만 동일 공급원 행을 대체한다. 앱과 생성 bridge에 단일 재시도 잠금/대기 UI, aria-busy, 취소·새 검색 상태 초기화가 연결됐다. 최신 검사: `integrated-search.test.cjs` 76 pass/1 skip, renderer 재시도 13/13, `player-failover.test.cjs` 12/12. 이 테스트에서 교차 공급원·중복 클릭 차단, 실패/부분 결과 보존, ready 교체, 타 공급원과 제목 근거 유지, 화면 이탈 후 늦은 응답 폐기를 다룬다. 다국어 검색과 공급원 ID 충돌을 포함한 검색 코어 사례도 통과했다. 이는 Node 및 synthetic renderer 계약 검사이며 공급원 필터/상세의 실제 Electron 상호작용, 실서비스 재시도 및 재생은 확인하지 않았다.
- **Patch 02 — 집중 회귀 PASS / 제품 완성 PARTIAL:** 동일 검색·필터 chip signature의 렌더에서는 기존 DOM button 노드를 유지하고, 조건이 바뀌면 바뀐 chip label/accessible name을 갱신한다. 메타데이터·사용자 결정의 기존 캐시/분류 규칙은 변경하지 않았다. 최신 `adult-catalog-metadata.test.cjs`: 48 pass/1 skip. 같은 상태 재렌더의 노드 동일성, 연도 chip 변경 후 제거와 잔여 조건 유지, 접근성 이름 갱신을 검사했다. 실제 Electron 키보드 포커스와 대량 목록 렌더 시간은 측정하지 않았다. AniList 실서비스는 호출하지 않았다.
- **Patch 03 운영 모듈 10개 — 원본 소스 구조 대조만 완료:** 아래 ID에는 공통 prefix `dino.patch03.module.`이 붙는다. 이들은 운영 8개 registry 모듈과 convenience 2개다. 공식 고정 ASAR에서 관련 apply anchors가 유일하게 존재하는지와 동등 기능 흔적을 read-only로 확인했다. 판정은 릴리스 설명/버전 번호만으로 내리지 않았으며, 수용 조건과 패키지 apply/remove를 충족하지 않은 모듈은 운영 판단 확정으로 표시하지 않는다.

| 모듈 ID | 기능 및 수정 대상 | v0.5.68 원본 구조/공식 해결 판정 |
|---|---|---|
| `korean-genre-labels` | 상세·주간 일정 장르 표시 (`app.js`, `weekly-schedule.js`, `index.html`) | 관련 anchors 각 1회, helper/정규화 출력은 확인되지 않음. 공식 해결 미확인; known/unknown label acceptance와 조합 검증 필요. |
| `korean-catalog-tags` | 카탈로그 tag 이름/정렬 (`electron/catalog-browser.cjs`, Korean tag helper) | option/facet anchors 각각 1회, 한국어 표시/정렬 동등 구현 없음. 공식 해결 미확인; raw filter 값 보존 포함 검증 필요. |
| `home-rail-drag-hover-scope` | 홈 rail 드래그와 hover 요청 억제 (`app.js`, `index.html`, drag script) | hover anchors 및 script 연결점 각 1회, 동등 drag 범위 없음. 공식 해결 미확인; 드래그 중 요청 억제와 정상 복구 확인 필요. |
| `history-group-by-work` | 회차 시청 기록을 작품별 그룹으로 렌더 (`app.js`, `index.html`, JS/CSS) | per-episode list/control anchors 각 1회, 그룹 UI 없음. 공식 해결 미확인; 개별 기록과 동기화 보존 확인 필요. |
| `continue-resume-position-details` | 이어보기 위치·duration·저장 상세 (`app.js`, `index.html`, JS/CSS) | 관련 7개 anchors 확인, `positionSeconds`/`durationSeconds` 표시는 원본에서 확인되지 않음. v0.5.68은 카드 크기 통일을 공식 개선했으므로 그 부분만 부분 해결; 위치 정보/저장은 남은 수용 조건. |
| `weekly-schedule-sort` | 요일 일정 정렬 UI와 상태 (`index.html`, `weekly-schedule.js`, JS/CSS) | schedule anchors 유일, 정렬 선택/상태 동등 기능 없음. 공식 해결 미확인; 날짜·회차 정렬 및 상태 복구 확인 필요. |
| `related-works-navigation` | 관계 종류/후속작 우선순위 (`app.js`, `index.html`, JS/CSS) | 관계 렌더 hooks 유일. 공식 relation list는 있으나 후보의 종류별 라벨·순서 acceptance와 같은 동작은 확인되지 않음; 부분/완료 판정 보류. |
| `episode-korean-subtitle-availability` | 회차별 발견/없음/미확인 표시 및 요청 취소 (`app.js`, `main.cjs`, `preload.cjs`, JS/CSS) | availability anchors 유일, per-episode status control 없음. v0.5.68 자막 sync UI와 다른 기능이며 공식 해결 미확인; 사용자 action·요청 한도·수동 선택 무간섭 확인 필요. |
| `op-ed-skip-shortcut` | OP/ED 건너뛰기 키 설정 (`player.js`, `index.html`, runtime helper) | 고정 `s` handler와 설정 anchor 각 1회. 사용자 설정 동등 기능 없음. 공식 해결 미확인; 입력 중 충돌·repeat/IME 제외 등 실제 플레이어 acceptance 필요. |
| `korean-episode-title-display` | 공급원이 주는 한국어 회차명 사용 (`app.js`) | legacy `episodeTitle` 경로는 있으나 원본에 Korean title field 소비를 확인하지 못함. 공식 해결 미확인; 회차 목록/재생/이어보기 흐름의 실제 표시 확인 필요. |

공통 적용 조건은 고정 공식 원본 SHA와 각 모듈의 단일 anchor/의존성 검사다. 이번 회차는 새 ASAR 합성·receipt·격리 E2E를 하지 않아 10개 모듈의 최신 패키지 수용은 `BLOCKED/NOT_TESTED`다. ASS 일반 대사 스타일은 별도 후보로 계속 미등록이며 운영 10개에 포함하지 않았다.
- **통합 및 실제 검증:** 최신 ASAR 기반 적용·전환·전체 제거·공식 원본 복원, 실제 v0.5.68 Electron renderer, 공급원/영상 서비스, AniList 실서비스, ASS 자막 렌더링, Manager GUI, Updater 교체/실패 복구는 이번 소스 기준으로 수행하지 않았다. 과거 적용·복원 및 synthetic fixture 결과는 이번 preview의 대체 증거가 아니다. 실제 사용자 APPDATA의 과거 일시 쓰기 여부도 미확정이다.
- **UI/성능:** 재시도 button busy/wait/accessible state와 stable filter chip DOM은 소스 회귀에서 확인했다. 새 ASAR/화면 크기별 실제 캡처, 포커스 이동 실측, CPU/RAM/network/render timing/DOM replacement measurement는 없다(`NOT_TESTED`).
- **검사/Git/보호:** Adult Catalog `48 PASS/1 SKIP`, integrated search `76 PASS/1 SKIP`, synthetic renderer `13/13`, player failover `12/12`, Patch 03 manifest pin `1 PASS/17 SKIP`(source-root/ASAR 의존 계약은 skip), 변경 JS/renderer test 구문 검사 및 `git diff --check` 통과. 미추적·무관 lock/build/workflow 변경과 ASS 후보를 보존했다. 현재 HEAD와 `origin/main`은 모두 `8b77ea685eb12e6ef7daef3745b4c2ca4c2379d1`; 이번 요청은 게시를 명시적으로 보류하므로 stage/commit/push하지 않았다. 실제 설치본, 사용자 데이터, 기존 백업 및 v0.2.3 배포 산출물은 변경하지 않았다.

## 2027-01-01 v0.5.68 재시도 키보드 포커스 및 generator 계약 상태

- **Patch 01 제품/UI 변경:** 재시도 중 필터 전체가 갱신되면 클릭한 retry control이 제거되어 키보드 사용자가 결과 뒤 포커스를 잃을 수 있었다. `src/app.js`와 운영 `patches/patch03/patch03-bridge.js`에서 keyboard focus가 retry control에 있었던 경우를 저장하고, 갱신 후 실패/부분 응답이면 같은 공급원의 새 retry button, 완전 성공으로 retry가 사라지면 같은 공급원 filter chip으로 복귀한다. 검색 token이 바뀌거나 통합 검색을 떠난 경우에는 낡은 화면에 포커스를 돌리지 않는다. bridge pin을 현재 바이트 SHA로 갱신했다.
- **집중 검사:** 최신 `tests/integrated-search-renderer.test.cjs` `15/15 PASS` (앱 retry/bridge retry의 성공 focus fallback, 실패/부분 상태의 retry-control 우선 복귀, 교차 공급원·중복 요청 잠금, 결과 보존·늦은 응답 폐기 포함). Patch 03 manifest source pin `1 PASS / 17 SKIP`; skip 17개는 `PATCH03_SOURCE_ROOT` 또는 패치된 `PATCH03_SOURCE_ASAR`가 없어 실행되지 않은 통합 계약이다. 변경 JS 및 renderer-test 구문 검사와 `git diff --check` 통과. 변경되지 않은 통합 검색 코어 `76 PASS / 1 SKIP`, Adult Catalog `48 PASS / 1 SKIP`, player failover `12/12`는 같은 입력에 대한 앞선 성공 결과를 재사용했다.
- **최신 source pin:** `src/integrated-search.js` `581001265A04675E8CEF110F66F251F797F4340FAF7F24FB91663A516001D79B`; bridge `6EFB284A5088A721D30A3C34D99F576ECF2EDC9600685F7CD2F4B655A32F49EF`. 두 runtime pin은 Patch 03 manifest와 일치한다. v0.5.68 공식 원본 SHA는 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2`지만, 현재 소스를 담은 새 ASAR·receipt는 없다.
- **기존 generator/host 계약:** `tests/patch03-clean-source.contract.test.cjs`를 환경 변수 없는 상태로 실행해 pin 검사 1개만 통과하고 source-root/ASAR 통합 계약 17개는 skip됨을 확인했다. Node validator `scripts/validate-patch03-clean-source.cjs`는 manifest의 공식 v0.5.54 및 추가 v0.5.55 source identity를 요구하고 `PROJECT_ROOT_EXPECTED`도 과거 `D:\Codex-Coding-Folder\LilacAnime-Player`로 지정한다. 그래서 이 validator를 v0.5.68 또는 현재 canonical `Lilac-Dino-Patch` 호스트 검증으로 해석하지 않았고 공식 메타데이터를 무조건 덮어쓰지도 않았다. v0.5.68용 source-root 통합/호스트 검사는 패치된 현재-source ASAR가 없어 미실행이다.
- **Patch 01/02/03 충돌 계약:** JS renderer 회귀는 Patch 01 retry result와 UI state를 검증했다. 여러 운영 Patch 03 모듈과 Patch 01/02 변경 파일의 generator 계획 충돌·조합 host 검사는 Rust registry/bundle-preview 계약에 속하며 Cargo가 컴파일 전에 막혀 미실행(`BLOCKED`). 이전 ASAR 합성·트랜잭션 결과는 bridge pin이 바뀐 이 소스의 검증을 대체하지 않는다. 전체 ASAR hash, 선택 모듈과 receipt 일치, 격리 apply/transition/remove/original restore는 계속 `BLOCKED`다.
- **Cargo 실행환경 비교:** 사용할 수 있는 기록상 과거 성공은 승인된 `Invoke-RustDevBuild`/공용 MSVC target/`CARGO_INCREMENTAL=0` 경로이고, 실패도 같은 shared target의 `.cargo-build-lock`에서 컴파일 전 거부로 기록됐다. wrapper와 target 설정은 공통으로 확인됐지만 이전 성공·실패 각각의 정확한 argv, session working directory, process security token, debug/release 선택 및 보안/훅 차단 이벤트 로그는 기록에 없어 원인 차이를 확정할 수 없다. 현재 저장소 셸과 이전 성공 빌드의 상세 세션 컨텍스트를 복원할 수 없어 같은 진단을 반복하지 않았다. 격리 target은 새 공간/승인 조건 확인 없이 만들지 않았다. Cargo `BLOCKED` 유지.
- **Patch 03 운영 10개:** 앞선 표의 공식 v0.5.68 정적 판단을 유지한다. 모듈 anchor/source comparison은 사용성 수용, 최신 패키지 합성 및 apply/remove evidence가 아니며 ASS 후보는 계속 미등록이다. 공식 카드 크기 개선만 이어보기 상세 module의 부분 해결로 기록한다.
- **UI/성능/실행 상태:** 재시도 후 키보드 focus 복귀는 synthetic renderer contract에서 확인했으며 실제 Electron window, 화면 크기별 원본/패치 비교, 사용자 입력 focus, CPU/RAM/검색 latency/IPC/DOM timing은 `NOT_TESTED`다. 실제 공급원, 재생, ASS, Manager GUI 및 Updater 검증도 `NOT_TESTED`다.
- **Git/보호:** 현재 HEAD와 `origin/main`은 `8b77ea685eb12e6ef7daef3745b4c2ca4c2379d1`이다. 기존 Patch 01/02 변경, unrelated tracked 6개, untracked 5개 및 미등록 ASS 후보는 보존했다. 이 요청의 게시 보류를 따라 stage/commit/push하지 않았다.

## 후속 개발: 한국어 자막 우선순위와 Adult Catalog 포커스

- **Patch 03/플레이어 — PARTIAL:** Re:Anime/Miruro 트랙에서 첫 한국어 항목을 무조건 고르던 경로를 명시적 우선순위로 바꿨다. 풀/대사 한국어 트랙, 일반 한국어, 번역/AI 트랙, Signs/Songs·Forced·Commentary 순으로 자동 선택 및 선택 목록을 정렬한다. 이미 사용자가 고른 트랙의 체크 상태는 유지한다. 추가 IPC·네트워크 요청이나 캐시는 없다.
- **Patch 02/UI — PARTIAL:** 활성 필터 칩 해제 후 chip 전체 재생성으로 키보드 포커스가 사라지던 흐름을 고쳤다. 남은 조건이 있으면 인접 chip, 마지막 chip이면 해제한 필터 입력으로 포커스를 돌린다. 같은 조건의 재렌더에서는 기존 chip DOM을 계속 재사용한다.
- **집중 검사 — PASS:** `subtitle-track-status.test.cjs`, `subtitle-source.test.cjs`, `adult-catalog-metadata.test.cjs` 총 65건 중 64 통과, 1 스킵, 실패 0. 스킵은 패치된 AniList client를 요구하는 조건부 검사다. 변경 JS/테스트 구문 검사 및 `git diff --check` 통과.
- **통합/성능 — NOT_TESTED:** ASAR를 재생성하지 않아 generated ASAR와 실제 Electron 플레이어/성인 카탈로그 UI에 반영된 상태는 확인하지 않았다. CPU/RAM/렌더링/네트워크 실측도 없다. Cargo 공유 잠금 원인은 이전 항목과 동일하게 미확정 `BLOCKED`; 동일 환경 빌드는 반복하지 않았다.
- **Git — 완료:** 사용자의 후속 게시 승인에 따라 기능 변경만 커밋 `7518466514e7cf4a579a5d6f1520d14b1da6536a`으로 기록하고 `origin/main`에 일반 푸시했다. 푸시 확인 시 원격 SHA가 동일했다. 기존 unrelated tracked 6개와 untracked 5개는 staging하거나 변경하지 않았다. 실제 설치본·프로필·백업은 변경하지 않았다.

## 2027-01-02 Patch 01 한국어 별칭 검색 보완

- **Patch 01 — PARTIAL:** 통합 검색에서 초성 후보를 대표 제목만이 아니라 기존 제한된 별칭·제목 변형까지 검사하도록 수정했다. `originalTitle`과 `original_title`도 별칭 검색에 포함해 원제만 제공되는 행을 검색할 수 있게 했다. 별칭/초성/검증 제목 변형의 일치 종류를 검색 카드와 카드 접근성 이름에 표시한다.
- **집중 검사 — PASS:** 변경된 검색 순위 및 카드 접근성 검사 2/2 통과. `src/integrated-search.js`, `src/app.js` 구문 검사와 `git diff --check` 통과.
- **미검증:** 최신 생성 ASAR, Electron 실화면, 외부 공급원/재생 및 동일 조건 성능 측정은 이번 변경 기준으로 실행하지 않았다. Patch 02/03 동작은 변경하지 않았다.
- **보호:** 현재 unrelated tracked/untracked 작업 파일은 staging하지 않았다. 실제 설치본, 사용자 데이터, 백업, Hook, 패키지 산출물은 변경하지 않았다.

## 2027-01-02 Patch 02 분류 연도 필드 정합성

- **Patch 02 — PARTIAL:** AniList 메타데이터 재검증이 RE:Anime 행의 `year`만 읽어 `season_year`, `seasonYear`, `startDate.year`에 유효 연도가 있는 작품을 잘못 `REVIEW_REQUIRED`로 내릴 수 있었다. 기존 화면 연도 판정과 같은 필드 순서·연도 추출 규칙을 분류 근거 검사에 적용했다. 외부 ID·연도·제목·형식 검증과 수동 지정 우선순위는 그대로 유지한다.
- **집중 검사 — PASS:** AniList 식별자 불일치, 대체 연도 필드 및 기존 title/year/format fallback 검사 3/3 통과. `src/app.js`, 검사 구문 및 `git diff --check` 통과. AniList 실서비스 요청은 하지 않았다.
- **미검증:** 실제 Adult Catalog 화면, 최신 ASAR 반영 및 실서비스 AniList 분류는 `NOT_TESTED`다.

## 2027-01-02 Patch 03 영상 서버 전환 시 자막 선택 보호

- **Patch 03 — PARTIAL:** 선택한 트랙의 URL이 서버 전환 뒤 달라졌을 때 표시명·언어가 같은 트랙이 여러 개면 첫 항목을 임의로 고르던 경로를 막았다. URL 정확 일치 또는 유일한 표시명·언어 조합만 재사용한다. RE:Anime 트랙 목록이 늦게 오는 경우 조회를 기다리고, 겹친 복구·새로고침 호출은 하나의 IPC promise를 공유한다. 대기 중 재생 세대가 바뀌면 오래된 결과를 무시한다. 일치가 없거나 모호하면 다른 트랙을 자동 선택하지 않고 자막 목록 재선택 안내를 표시한다.
- **집중 검사 — PASS:** `player-failover`, `subtitle-source`, `subtitle-track-status` 테스트 실행 통과. 선택 URL 우선, 유일/모호 매칭, 언어 누락, 자동 대체 차단, 겹친 요청 병합을 포함한다. 변경 JS/검사 구문과 `git diff --check` 통과.
- **미검증:** 실제 외부 영상 서버에서 동일 이름 자막, ASS 렌더링 및 실제 Electron 재생은 `NOT_TESTED`다.

## 2027-01-02 Patch 02 Adult Catalog 작업 순서

- **UI — PARTIAL:** Adult Catalog의 검색·정렬·분류 필터 패널을 메타데이터 재확인과 수동 지정 관리보다 먼저 배치했다. 화면을 열면 주 사용 작업이 상단에 있고 보조 관리 패널은 그 다음에 나온다. 필터 로직과 저장된 관리 상태는 변경하지 않았다.
- **집중 검사 — PASS:** `adult-catalog-metadata.test.cjs`의 화면 DOM 순서 회귀 1/1, 검사 구문 및 `git diff --check` 통과.
- **미검증:** 실제 Electron 창 크기별 시각 확인은 `NOT_TESTED`다.

## 검색·분류 식별 근거 및 최신 통합 빌드 상태

- **Patch 01 — PARTIAL:** 공급원 간 작품 묶음은 양쪽 행에 같은 명시 제목이 있고, 연도와 알려진 형식이 일치할 때만 허용한다. 공유 synonym은 검색에는 계속 쓰되 작품 동일성의 단독 근거로 쓰지 않아 유사 별칭만 겹치는 작품의 오병합을 막는다.
- **Patch 02 — PARTIAL:** `year`, `season_year`, `seasonYear`, `startDate.year`를 보수적으로 파싱한다. 서로 충돌하거나 하나라도 잘못된 연도 필드가 있으면 `REVIEW_REQUIRED`로 둔다. 외부 ID가 검증되고 제목이 정확히 일치하면 연도 없는 원본도 식별할 수 있지만, 실제 연도 불일치는 보류한다. 수동 지정·제외는 자동 결과보다 우선한다.
- **집중 검사 — PASS:** `integrated-search.test.cjs`와 `adult-catalog-metadata.test.cjs` 129건 중 127 통과, 2 스킵, 실패 0. 별칭만 겹치는 오병합 방지, 명시 제목 연결, 검색 관련도, 연도 필드 충돌·오류 및 수동 제외를 포함한다. 네 JS 파일의 `node --check`와 `git diff --check` 통과.
- **Cargo·Manager — BLOCKED:** 최신 소스 재빌드 시 공유 target은 재시도하지 않았다. 표준 격리 래퍼가 시작 단계 `Get-CimInstance Win32_DiskDrive`에서 CIM 리소스 접근 거부를 받아 Cargo 실행 전에 중단됐다. 이전 입력 상태에서 통과한 Native Manager CLI 빌드와 집중 Rust 검사는 현재 `src/app.js` 변경의 빌드 증거로 재사용하지 않는다.
- **최신 ASAR — BLOCKED:** v0.5.68 고정 원본의 로컬 SHA는 기준값과 일치했다. 다만 최신 연도 판정 변경을 포함한 ASAR는 생성·내용 대조되지 않았고 최신 ASAR SHA도 없다. 이전 임시 시도는 최종 내용 검사에서 검증 스크립트의 `@electron/asar` 모듈 경로 오류가 났으며, 임시 산출물이 정리돼 재사용하지 않는다. 생성 프리뷰 정책은 계속 `registered=false`, `installable=false`다.
- **실제 제품 — NOT_TESTED:** 최신 ASAR 기반 Electron UI, 공급원·AniList, 영상 및 자막 재생, ASS 특수 효과, 격리 적용·제거·원본 복원, Manager GUI, Updater 및 동일 조건 성능 비교는 이번 변경 기준으로 수행하지 않았다.
- **보호·Git:** 실제 설치본·프로필·백업은 변경하지 않았다. 요청 변경은 `7763c94bd26c9f54de74cd83f5e0508f4a80f9b4`로 커밋하고 `git push origin HEAD:refs/heads/main`으로 일반 푸시했다. 푸시 확인에서 `origin/main` SHA가 로컬과 일치했다. 무관 tracked 변경 7개와 미추적 항목 5개는 unstaged 상태로 보존한다.

## 2027-01-02 Patch 03 번역 자막 우선순위 및 통합 빌드 재개

- **Patch 03 플레이어 — PARTIAL:** 자동 한국어 트랙 분류가 `translatedUrl`, AI/자동/기계 표기와 한국어 `번역`은 낮은 우선순위로 내렸지만 영문 `Translation`/`Translated`를 놓쳐, 기본 표시가 붙은 번역 트랙이 일반 한국어 트랙보다 먼저 선택될 수 있었다. 영문 translation/transcript 표기도 낮은 우선순위로 처리하고 선택 목록에 `번역 트랙`을 표시한다. 대사/전체 트랙 우선순위와 기존 사용자 선택 표시를 유지한다.
- **집중 검사 — PASS:** `tests/subtitle-track-status.test.cjs` 6/6, 변경 `src/app.js` 및 테스트의 `node --check`, `git diff --check` 통과. 실서비스 자막 목록/재생은 호출하지 않았다.
- **공식 입력 — PARTIAL:** 공식 GitHub 최신 릴리스 페이지에서 v0.5.68을 확인했다. 저장된 격리 테스트 복사본의 `app.asar`는 SHA-256 `863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2` 및 패키지 버전 `0.5.68`과 일치했다. 격리 E scratch에서 `src/app.js`의 기존 source-setting anchor가 원본에 한 번 존재함은 확인했지만, 전체 manifest 연결 및 모든 Patch 03 모듈 수용 조건 검증은 아니다.
- **Cargo/Manager — BLOCKED:** 사용자가 환경 복구를 알린 뒤 승인된 표준 `Invoke-RustDevBuild` 경로를 한 번 실행했지만 공유 target의 `.cargo-build-lock`에서 컴파일 전에 `Access denied (os error 5)`, Cargo exit 101로 다시 멈췄다. 잠금·권한·프로세스·정리 훅은 변경하지 않았고 동일 경로 진단을 반복하지 않았다. 기존 별도 target은 확인되지 않았다. 최신 바이너리 생성을 위해 별도 target이 필요하지만, 예상 디스크 사용량과 재사용 가능성 확인 및 사용자 승인 전에는 만들지 않았다.
- **최신 ASAR/조합/실제 제품 — BLOCKED 또는 NOT_TESTED:** 기존 MSVC exe는 현재 manifest 변경 커밋보다 오래되어 최신 `src/app.js`와 manifest를 포함한다고 확인할 수 없다. 따라서 이 회차 소스로 새 ASAR를 생성하지 않았고 7개 조합, 격리 적용·제거·복원, 최신 ASAR 기반 Electron GUI, 외부 공급원/재생, Manager GUI, Updater 및 성능 비교를 수행하지 않았다. ASS 실제 렌더링도 `NOT_TESTED`; 후보 미등록 상태를 유지한다.
- **보호/Git:** 실제 사용자 설치본·프로필·백업·v0.2.3 산출물은 변경하지 않았다. 기존 무관 tracked 7개와 untracked 5개는 보존했다. 새 별도 target 승인 전까지 Rust/ASAR 통합 단계는 차단 상태다.
