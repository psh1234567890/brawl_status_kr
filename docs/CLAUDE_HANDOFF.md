# Brawloop 개발 인수인계

## 다른 PC에서 이어가기

이미 복제한 저장소의 루트에서 먼저 `git status -sb`로 로컬 변경을 확인한다.
수정한 파일이 있으면 보존하고, 깨끗한 복제본에서 다음 명령을 실행한다.

```sh
git fetch origin
git switch develop
git pull --ff-only origin develop
npm ci
claude
```

Windows PowerShell에서 npm.ps1 실행이 제한되면 `npm.cmd ci`를 쓴다.
이전 검증에는 Node.js 24를 사용했다. 설치된 Next.js 버전의 관련 가이드를
`node_modules/next/dist/docs/`에서 확인하고 [AGENTS.md](../AGENTS.md)를 따른다.

## 작업 시작점

2026-12-19 인수 시점에 확인한 main은 `15f0be2`다.
develop은 이 버전 위에 L02~L04 커밋 세 개를 포함한다.
[공유 체크리스트](CHECKLIST.md)에서 현재 담당과 완료 여부를 먼저 확인한다.

- 다음 한국어 작업은 **L05 회귀 테스트**다. L02의 한국어 표기, L03의 화면 문구, L04의 긴 이름 및 이미지 대체 표시를 보호한다.
- 먼저 `src/utils/brawlTranslations.locale.test.ts`와 기존 화면 테스트를 확인한다.
  기존 테스트가 보장하는 범위를 파악한 후 누락된 사례만 추가한다.
- 화면에서 `hotZone2v2`는 한국어로 ‘2대2 핫 존’이어야 한다.
  API 값, 검색 조건, 링크의 식별자는 그대로 둔다. 다른 언어에서의 공통 조회 문제는 A03으로 기록한다.
- L03 당시 Next.js가 생성한 타입 검사에서 `src/app/community/page.tsx`의
  `CommunityPageContent` 추가 export 관련 오류가 보고됐다. 재현 여부를 확인하고 A06에서 다룬다.

### 빠른 확인

```sh
npx vitest run src/utils/brawlTranslations.locale.test.ts src/i18n/componentMessages.test.ts src/i18n/accountMessages.test.ts src/i18n/playerComparisonMessages.test.ts src/i18n/minigameMessages.test.ts
```

화면 테스트에는 합성 데이터를 사용한다. 실제 계정, 운영 DB 연결, 운영 비밀값은 필요하지 않다.
정상 동작, 로딩, 오류, 빈 결과를 구분하고 실행한 테스트와 남은 문제를 체크리스트에 남긴다.

## 협업과 배포

- Git은 커밋한 파일과 이력을 공유한다. 로컬 변경, 대화 내용, 환경변수는 자동 동기화되지 않는다.
- 다른 PC와 동시에 같은 파일을 수정하지 않도록 작업 ID 및 담당을 확인한다. 충돌이 있으면 작업을 보존하고 차이를 먼저 검토한다.
- develop은 개발 통합용이다. 사용자가 지정한 작업만 수행한다. 새 원격 반영, PR, main 병합, 운영 배포, DNS·운영 DB·결제 변경에는 별도 승인이 필요하다.
- 배포 없는 개발용 푸시가 승인되면 해당 브랜치의 자동 빌드 설정을 다시 확인한다. 마지막 커밋 제목에 `[skip netlify]`를 포함하고 원격 브랜치와 운영 배포 상태를 검증한다.
- 저장소에는 공개 가능한 정보만 기록한다. 로컬 절대 경로, 사용자 태그, 원본 로그, 인증정보, 데이터베이스 덤프는 커밋하지 않는다.
