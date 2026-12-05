# Netlify 크레딧 고갈 대응

## 2026-12-05 운영 기준

- 결제 화면 10:50 KST 기준 기본 크레딧 0, 운영 전용 27.1/30. 운영 전용 크레딧은 12월 17일 만료로 표시된다. 결제 화면의 종료일 시간값은 12월 16일 23:59:59.999 KST다. 기본 크레딧은 다음 결제 주기 시작에 갱신되므로 12월 17일 00:00 KST로 예상한다. 실제 갱신 반영은 대시보드에서 확인한다. [Netlify 결제 FAQ](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/billing-faq-for-credit-based-plans/)
- 운영 배포 `6b13607dbf4ceb42dc8566b8`은 Ready이며 자동 게시는 잠겨 있다. 프로젝트 빌드는 활성 상태다. 결제 화면에는 기존 사이트 제공 중과 신규 운영 배포 일시중지가 표시된다.
- 기간 누계 306.2크레딧. 운영 배포 150, Compute 98.1, 대역폭 39.9, 웹 요청 18.3, AI 추론 0. 표시값은 반올림된다.

### 잔액 소진 추정

팀 결제 일별 그래프에서 완료된 날짜만 사용했다. 다음 계산에서는 일시중지된 운영 배포의 과거 비용을 뺐다.

| 결제 그래프 구간 | 운영 배포 포함 | 배포비 제외 | 27.1크레딧 소진 추정 |
| --- | ---: | ---: | --- |
| 12월 4일 1일 | 약 68.1 | 약 38.1/일 | 12월 6일 04시 전후 KST |
| 12월 1~4일 | 약 223.1 | 약 29.5/일 | 12월 6일 09시 전후 KST |
| 11월 28일~12월 4일 | 약 238.7 | 약 17.0/일 | 12월 7일 01시 전후 KST |

남은 잔액을 약 11~12일 유지하려면 하루 약 2.3크레딧 이하로 내려가야 한다. 7일 평균에는 저트래픽 날짜 세 개가 포함된다. 실제 소진 시각은 향후 트래픽과 과금 반영 시차에 따라 변한다. [팀 결제](https://app.netlify.com/teams/psh1234567890/billing/general#credit-balance) · [일별 사용량](https://app.netlify.com/teams/psh1234567890/billing/usage#credits)

## 운영 배포 없이 적용 가능한 조치

1. **빌드 중단.** Netlify Stop builds는 Git push, PR, 빌드 훅 및 UI/API 빌드를 막는다. 기존 게시물은 계속 서비스되고 수동 파일 업로드는 별도 경로다. 향후 빌드를 예방할 수 있으며 현재 사이트의 Compute·대역폭·웹 요청은 계속 과금된다. 현재는 Git 원격 변경과 Netlify 빌드 호출을 모두 보류한다. 설정 변경이 승인되면 기존 잠금과 게시 배포 ID를 기록하고, 적용 뒤 같은 배포가 게시 중인지 확인한다. [Netlify 빌드 중단](https://docs.netlify.com/build/configure-builds/stop-or-activate-builds/)
2. **외부 호출 줄이기.** 장애 탐지용 운영 점검은 유지한다. 수동 반복 점검, Preview 사용과 불필요한 외부 트래픽 캠페인을 보류하고 기존 관측 데이터를 사용한다. 팀의 별도 staging 프로젝트에서는 같은 약 24시간 관측 창에 웹 요청과 함수 호출이 관측되지 않았다. staging을 끄더라도 이 구간 기준 절감 근거가 없다. `[skip netlify]`는 브랜치·운영 커밋 메시지와 PR 제목의 적용 대상이 다르며 후속 일반 커밋이 이전 변경까지 빌드한다. [Netlify 배포 관리](https://docs.netlify.com/deploy/manage-deploys/manage-deploys-overview/)
3. **방화벽의 한계.** 게시 배포에 IP·CIDR 제한을 적용하는 설정은 배포가 필요 없다. Free의 공개 규칙 세트는 최대 2개, 규칙당 IP·CIDR 최대 3개다. 약 24시간 동안 AI 에이전트로 분류된 요청은 17,775건, 함수 호출은 17,412건, 전송량은 141.1 MB였다. 가장 많이 보인 User-Agent는 `meta-webindexer`였고 그 분류의 상위 주소 여섯 개는 함수 호출 약 1,749건을 차지했다. 공유 주소와 큰 범위를 차단하면 정상 방문도 영향받을 수 있다. 국내외 일반 방문을 유지하면서 이 수단만으로 필요한 절감 폭을 달성할 근거는 부족하다. 운영 적용을 검토할 땐 다른 구간에도 반복되는 출처와 정상 방문 영향, 롤백 방법을 확인한다. Free의 경로별 rate limit은 코드 배포가 필요하다. [방화벽](https://docs.netlify.com/manage/security/secure-access-to-sites/traffic-rules/) · [Rate limiting](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/)

## 코드 반영 뒤 검증할 비용 항목

- 약 24시간 동안 운영 본문 폰트 요청 179건이 264,289,977바이트를 전송했다. 같은 양을 전부 줄일 수 있다는 가정 아래 대역폭 절감 상한은 약 5.29크레딧이다. 관측 창의 캐시 상태는 miss 22,846, hit 7,246, stale 2,916, 기타 657건이었다. 동적 HTML, RSC, API, 정적 파일이 섞인 전체 수치다. 공개 경로만 용도별로 나눠 분석하고 계정·OAuth·관리자 응답의 비공개 캐시 정책을 유지한다.
- 모의 API와 390px 뷰포트로 같은 홈 탐색을 비교했다. 본문 폰트 요청 1→0회 및 2,057,688→0바이트, 미리 읽기 RSC 요청 전체 28→19회, 관찰 대상 경로 8→2회였다. 푸터의 연락처·개인정보·약관 미리 읽기는 사라졌고 일반 탐색은 유지됐다. 로컬 단일 시나리오 측정이며 현재 게시 사이트의 절감액은 계측되지 않았다.
- 다음 게시 후보에서 Meta-WebIndexer용 robots 정책을 바꿀 수 있다. Meta AI 검색에 사이트가 인용될 가능성도 함께 검토한다. 공유 링크 미리보기용 FacebookExternalHit는 별도 에이전트다. 현재 운영 코드는 변경하지 않았다. [Meta 공식 크롤러 문서](https://developers.facebook.com/documentation/sharing/webmasters/web-crawlers)

## 중단 시 최소 기능

정적 안내의 범위는 운영 중단 상태, 연락처, 개인정보 권리 요청 경로와 공개 안내 문서다. 공개용으로 검토한 고정 날짜의 집계만 읽기 전용 후보에 포함한다. OAuth·커뮤니티 작성·계정 동기화 및 DB·Blob 연결은 기존 사이트가 복구된 뒤 다시 제공한다.

별도 승인 시 Cloudflare Pages Free는 정적 안내를 제공할 후보가 될 수 있다. 동적 Next 기능은 Workers 할당량, 개인정보, 비밀값, 캐시와 계정 계약을 별도로 검토해야 한다. GitHub Pages는 정적 상태 안내에 한정해 사용 조건을 검토한다. [Cloudflare Pages 한도](https://developers.cloudflare.com/pages/platform/limits/) · [GitHub Pages 한도](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)

## 다음 배포 후보 확인 순서

1. 결제 상태와 현재 게시 배포를 읽고 운영 배포 가능 여부를 확인한다. Git 원격 반영, 빌드 설정 변경, 게시의 승인 범위를 기록한다.
2. 통합 커밋의 로컬 결과와 [법률 검토 기록](LEGAL_RELEASE_REVIEW.md)을 확인한다. 회원은 Pilot을 유지한다.
3. 승인 뒤 한 번의 게시로 묶고 직전 배포로 돌아갈 경로를 확보한다. 게시 후 핵심 경로를 한 차례 점검하고 같은 시간대의 본문 폰트 전송량, RSC, 웹 요청과 함수 실행 비용을 비교한다. 로컬 비교와 운영 실측을 구분해 기록한다.
4. 기본·운영 전용 잔액, 시각, 배포 횟수와 변경에 귀속되는 크레딧 근거를 기록한다. [크레딧 단가](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/)

### 로컬 후보 검증 기록

- ESLint, TypeScript, 313페이지 Next.js 빌드, Netlify 사전 검사 14개 통과. 의존성 감사에서 보고된 취약점은 0건이다.
- 격리 PostgreSQL을 포함한 Vitest 531개 통과. 이번에 수정하지 않은 전투 스키마 전환 리허설 4개는 해당 전용 설정을 사용하지 않아 건너뛰었다. 제한 Writer 검증 39개, Preview 읽기 전용 검증 12개 통과.
- Playwright 147개 통과. 320px 및 375px에서 기존 테스트가 숨겨진 언어 선택 상자의 높이를 읽던 오류는 기준 빌드에서도 재현했다. 모바일 메뉴를 열고 표시된 선택 상자의 높이와 탐색 링크를 검사하도록 테스트를 수정했다.
- 이번 작업은 결제·관측 관리 화면을 읽었다. 운영 사이트에 테스트 요청을 보내지 않았고 운영·Preview·Branch 배포는 모두 0회였다.
