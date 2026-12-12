# LilacAnime Desktop 업스트림 안내

## 관계

- 공식 원본: [whispelyn-byte/LilacAnime-desktop](https://github.com/whispelyn-byte/LilacAnime-desktop)
- DinoPatch: [dinoforge/lilac-dino-patch](https://github.com/dinoforge/lilac-dino-patch)
- DinoPatch는 독립적으로 배포되는 비공식 패치 관리자이며 LilacAnime의 공식 제품이나 대체 앱이 아닙니다.
- 현재 공개 정식 릴리스는 [v0.2.1](https://github.com/dinoforge/lilac-dino-patch/releases/tag/dino-v0.2.1)입니다.

## 로컬 Git remote 연결 (선택)

원본 코드에 대한 접근을 추적하려는 *새 격리 clone*에서만 다음을 실행합니다.

```powershell
git remote -v
git remote add upstream https://github.com/whispelyn-byte/LilacAnime-desktop.git
git remote -v
```

이미 `upstream`이 있다면 주소를 먼저 비교하고 무조건 덮어쓰지 않습니다. `upstream` remote는 로컬 Git 설정이므로 GitHub 저장소 화면에 공식 Fork 배지를 만들지 않습니다. GitHub의 기존 독립 저장소를 공식 Fork처럼 표시하거나 강제로 Git 이력을 합치지 않습니다.

원본 변경을 확인할 때에는 별도 격리 작업공간에서 `git fetch upstream` 후 upstream 커밋/태그의 Git blob, root tree, 공식 앱 API 계약을 검사합니다. 원본 HEAD가 바뀌었다는 이유만으로 디노 패치를 자동 적용하거나 안전 검사를 완화하지 않습니다. 실제 사용자 checkout에서 `fetch`, `merge`, `rebase` 또는 `reset`을 자동 실행하지 않습니다.

## 호환성 기준

- v0.2.1은 검증된 공식 v0.5.65 및 v0.5.67 `app.asar`의 정확한 버전·전체 SHA-256별 패치 지문을 관리합니다. 설치 가능한 조합은 각 버전의 01·02·01+02로 제한됩니다. 자세한 해시와 미검증 동작은 [사용자 안내](USER_GUIDE.md)와 [v0.2.1 릴리스 기록](releases/dino-v0.2.1.md)을 확인하세요.
- 버전 문자열만으로 호환성을 승인하지 않습니다. 원본 지문, 필요한 구조, 설치 기록과 백업 검사가 실패하면 적용을 차단합니다.
- 원본 Git blob과 Windows 작업 파일은 줄바꿈 차이로 바이트가 다를 수 있습니다. 지문 검사를 비활성화하지 말고 검증된 원본 기준을 사용합니다.

## 외부 배포와 권리

원본 링크는 수정·재배포·상표·에셋·외부 콘텐츠에 대한 허가가 아닙니다. 프로젝트의 현재 미확인 사항은 [권리 검토](RIGHTS_REVIEW.md)와 [의존성 라이선스 목록](DEPENDENCY_LICENSE_INVENTORY.md)을 확인하세요.
