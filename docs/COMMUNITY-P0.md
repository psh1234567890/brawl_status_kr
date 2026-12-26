# 커뮤니티 P0 · K04 / K05 화면 인계

기준 UI 5bc862d. 아래는 로컬 구현용 계약이다. K05는 별도 컴포넌트와 번역·화면 테스트만 담당한다. 화면은 콜백으로 요청을 넘기며 페이지·세션·API 연결은 A12에서 담당한다. 운영 공개 전에는 서버 기능 플래그를 끈다.

## 목록과 상세

기존 /api/community/posts?locale=ko&page=1 에 K04의 category (all/free/question/guide/show/team), sort (latest/byComments), field (title/body/author), query (공백 제거 후 80자 이하), mine=1을 선택해서 붙인다. 인기·추천순은 비활성. 20개 단위 {posts, hasMore}. 기존 CommunityEntry에 아래 필드가 추가된다. 구버전 기본값은 회원, free, false, null이다.

```json
{"id":"11111111-1111-4111-8111-111111111111","postId":"11111111-1111-4111-8111-111111111111","locale":"ko","title":"조합 질문","body":"어떤 조합이 좋나요?","authorType":"guest","alias":"ㅇㅇ #a1b2c3d4","category":"question","pinned":false,"replyTo":null,"images":[],"evidenceUrls":[],"kind":null,"status":"published","revision":0,"isOwner":false,"moderationNote":"","commentCount":1,"filtered":false,"createdAt":"2026-12-26T00:00:00.000Z"}
```

회원 예시는 authorType=member, alias=Loop-0123456789AB, isOwner=true. 비회원은 isOwner=false이며 비회원 표시를 항상 붙인다. 회원 본인의 글만 내 글에 포함한다. 공개 상태 published, 검토 대기 pending, 반려 rejected, 숨김 hidden, 철회 withdrawn. 공개 목록에는 published만 표시한다. 비밀번호로 숨겨진 글이나 관리자 사유를 조회할 수 없다.

## 작성 폼

- K05는 CommunityGuestForm.tsx에 별도 폼을 만들고 locale, mode (post/comment/reply/edit/withdraw), busy, error (문자열 또는 null), onSubmit(payload), onCancel()을 받는다. 편집 초기값 및 replyTo는 별도 props로 전달한다. 최종 타입은 인계 시 기록한다. 세션 불명·로딩·온보딩 미완료를 게스트로 자동 전환하지 않는다.
- 회원은 기존 경로와 expectedUserId를 유지한다. 글에 category, 댓글에 replyTo(원댓글 UUID, 한 단계만)를 선택 추가한다. 회원 첨부는 기존 합산 3개다.
- 비회원은 /api/community/guest 에 POST, PATCH, DELETE. 비밀번호는 전송 시에만 폼에서 읽는다. URL·저장소·로그에 넣지 말고 성공/취소/대상 변경 시 지운다. 게시물마다 별도 비밀번호, 분실 복구 불가. 공개 전 동의를 직접 확인한다.
- 비회원 닉네임 기본 ㅇㅇ, 글자·숫자·밑줄 1~12자. 비밀번호 8~64자. 제목 1~100자, 글 1~4000자, 댓글 1~1000자. 링크·연락처 금지. 비회원 사진은 목표 1장이나 서버의 별도 소유권 검증이 끝날 때까지 0장, 업로드 버튼을 숨긴다. 회원 첨부 유지.
- POST 입력 예시 (password는 예시 대체값). 성공 201 {id, status:"published"}. 답글은 parent가 아닌 replyTo, 댓글은 replyTo 생략.
```json
{"kind":"post","alias":"ㅇㅇ","password":"<입력값>","locale":"ko","category":"question","title":"조합 질문","body":"어떤 조합이 좋나요?","acceptRules":true}
{"kind":"comment","alias":"ㅇㅇ","password":"<입력값>","postId":"11111111-1111-4111-8111-111111111111","replyTo":"22222222-2222-4222-8222-222222222222","body":"저는 이렇게 해요","acceptRules":true}
```
- PATCH {kind,id,password,revision,body,acceptRules:true} 글은 title도 필수. DELETE {kind,id,password,revision}. 성공 시 {status:"published"} 또는 {status:"withdrawn"}. 삭제는 공개 철회다. 변경 후 다시 읽는다.
- 오류는 {error:"코드"}. 400 INVALID_BODY, INVALID_ALIAS, INVALID_PASSWORD, INVALID_TITLE, INVALID_POST_BODY, INVALID_COMMENT_BODY, RULES_REQUIRED, UNSAFE_CONTENT. 403 CROSS_SITE_REQUEST, 404 NOT_FOUND (비밀번호 오류 포함), 409 REVIEW_CONFLICT (새로고침), 429 RATE_LIMITED (Retry-After), 503 COMMUNITY_UNAVAILABLE. 실패 시 입력을 유지하되 비밀번호를 응답에 반영하지 않는다.
- 신고 다이얼로그 입력 {kind,id,reason} 사유 spam/abuse/privacy/other, 성공 예시 {status:"received"}. 차단은 {blocked:true} 상태로 이 글의 별칭을 접고 해제할 수 있게 한다. 운영자 심사 hidden → published 복구, withdrawn 복구 금지. 콜백이 없으면 작동하지 않는 버튼을 노출하지 않는다.

## 로컬 구현과 K05 연결 범위

- 목록은 summary=1을 넣으면 제목·상태·분류·고정·작성자 유형·별칭·날짜·댓글 수·사진 ID/크기와 글 ID만 응답한다. 기존 호출은 상세 형식을 유지한다. 정렬은 공지 우선, 선택한 정렬, 최신 시각, 글 ID 순이다. 회원·관리·사진을 포함한 커뮤니티 응답은 private, no-store다.
- 글 테이블 한 행에 map_id, mode_id, brawler_ids 자리를 마련했다. 외부 입력은 아직 허용하지 않는다. 카탈로그 검증과 실제 맵·브롤러 화면 연결은 A14 대상이다.
- 비회원과 신고 경로는 COMMUNITY_GUEST_WRITES=1일 때만 동작한다. 기본 404다. 기능을 끄면 기존 공개 글은 유지되며 비회원 수정·철회도 중단된다. 이 경우 운영자에게 비공개 처리를 요청할 수 있는 통로를 유지해야 한다.
- 실제 로그인 세션, 미완료 회원, 인증 서버 장애는 비회원 쓰기로 전환하지 않는다. 로그인 중에는 비회원 경로 사용을 거절한다. 잘못된 필드는 UNKNOWN_FIELD, 세션 불일치는 ACCOUNT_MISMATCH다. POST /api/community/report는 신고 사유별 비트만 저장하고 공개 응답에서 제외한다. 관리자 심사 이력에는 당시 사유와 신고 항목을 남긴다.
- 비회원 글·댓글마다 Better Auth의 비밀번호 해시를 사용한다. 동일 브라우저의 무작위 세션 쿠키를 글 ID와 함께 서버에서 HMAC 처리해 별칭 뒤에 붙인다. 비회원용 쿠키는 HttpOnly, SameSite=Strict, HTTPS에서 Secure, 경로는 비회원 API로 한정한다. 표시용 구분자는 본인 인증에 쓰지 않는다. 차단은 현재 상세 화면의 같은 구분자를 접는 방식이다. 새 세션이나 쿠키 초기화 뒤 동일인임을 보장하지 않는다.
- 로컬 시험값은 주소당 1분 15회 요청, 1시간 글 4개·댓글 25개, 같은 내용 1분 1회, 10분 비밀번호 검증 주소당 12회·대상당 8회, 1시간 신고 20회다. 서버 프로세스당 해시 작업 2개로 제한했다. 고정 시간 구간을 쓰므로 경계에서 연속 시도가 가능하다. 공유 주소 오차, 차단 악용, 외부 플랫폼의 신뢰 가능한 주소 전달, 서비스 비용과 운영 정책은 공개 전에 확인한다.
- 팀 모집·비회원 텍스트의 연락처 및 링크 필터는 기본적인 패턴만 검사한다. 사진 속 연락처나 우회 표현은 자동 차단을 보장할 수 없다. K05 작성·신고 화면을 연결했다. 비회원 사진 소유권과 보관 정책, 운영 환경 검증이 남았다. 인기·추천 버튼은 활성화하지 않는다.

## 적용과 원복 순서

1. 격리 PostgreSQL 16의 비어 있는 테스트 DB와 합성 데이터가 있는 이전 스키마에서 scripts/migrate-accounts.mjs를 실행한다. 마지막 두 버전은 0023_community_authors, 0024_community_review_reason이다. 재실행 시 체크섬을 확인한다.
2. 기존 글은 회원·자유·미고정 상태를 유지한다. 작성자 FK와 계정 삭제 연쇄, 사진 소유권, RLS를 유지한다. 백업은 기존 회원 스냅샷의 두 테이블에 비회원 정보도 포함하므로 접근 제한과 암호화를 유지한다. 합성 복원에서 답글 관계와 해시, 신고 비트, 탈퇴자 삭제 재적용을 확인했다.
3. 운영 적용에는 별도 승인이 필요하다. 적용 전 검증된 암호화 백업과 복원 리허설, 건수·통계 비교가 필요하다. DB 변경 후 기능이 꺼진 앱을 먼저 검증한다. 비회원 최초 공개 전에는 삭제 요청·신고·보존기간과 개인정보 안내를 별도로 검토한다.
4. 문제 발생 시 비회원 쓰기를 끄고 현재 스키마를 유지한다. 새 글이 없을 때에만 이전 앱으로 바로 돌아간다. 구버전은 비회원 글을 표시하지 못하므로 비회원 데이터가 있으면 호환 읽기 경로를 유지하고 수정본을 적용한다. 컬럼 삭제, 원장 변경, 과거 백업으로 운영 DB 덮어쓰기는 하지 않는다. 복원은 격리 DB에서 삭제 원장 반영과 세션 폐기를 먼저 검증한다.

## 2026-12-26 로컬 검증 기록

기준 f777e39, K01~K04 통합 후보. Node 24, Next.js 16.4.6, PostgreSQL 16. 운영용 빌드에서 테스트용 데이터를 사용했다. 휴대폰은 Chromium 화면 크기를 조정해 확인했다. 실기기·운영 서버 측정은 하지 않았다.

| 단일 HTTP 요청 | 기준 바이트 | 후보 바이트 | 기준 p50 / p90 ms | 후보 p50 / p90 ms |
|---|---:|---:|---:|---:|
| 홈 HTML | 49,821 | 50,955 | 30.42 / 31.74 | 30.26 / 31.42 |
| 모의 전적 검색 | 138 | 138 | 15.19 / 16.81 | 15.23 / 16.31 |
| 계정 | 444 | 444 | 15.20 / 16.14 | 15.25 / 16.08 |
| 목록 기존 형식 | 22,999 | 24,399 | 14.37 / 16.36 | 15.04 / 16.03 |
| 목록 화면이 받는 형식 | 22,999 | 4,739 | 14.37 / 16.36 | 15.11 / 16.47 |

- 로컬에서 경로별 1회 예열, 20회 순차 GET, 압축을 푼 응답 본문 평균, 정렬 후 10·18번째 값이다. 검색은 외부 API 대역을 썼다. 첫 페이지 20건, 합성 본문은 글마다 800자다. 전체 페이지 리소스나 Netlify 청구량과는 다르다.
- 합성 계정 1개·글 30개·댓글 0개 유지. 로컬 DB 9,346,071 → 9,444,375바이트. 운영 DB 350,000,000바이트 충족 여부, 실제 전투 행 수, 함수 호출 및 월 크레딧은 검증하지 않았다.
- tsc, ESLint, Next 빌드(2,805개), Vitest 636개, Chromium 93개 통과. 비회원 기능을 끄고 켠 두 환경을 따로 확인했다. 복원된 전투 데이터와 전용 컨테이너를 요구하는 인덱스·압축 5개는 실행하지 않았다.
- 병렬 빌드 중 시간 초과 3건과 요청 제한 테스트 1건이 실패했다. 제한 시간과 단언을 바꾸지 않고 빌드 종료 후 Vitest 작업자 3개로 전체 통과했다. 해당 DB 테스트 파일도 따로 3회 통과했다. 최초 회원 사진 테스트의 503은 격리용 CI 플래그 설정 후 해소했다.

## 2026-12-27 K05와 A12 통합 검증

- 코드몽키의 bad0d36을 아스트라의 edcb9cb에 로컬 병합했다. 새 글과 상세 화면을 실제 비회원 쓰기·신고 API에 연결했다. 별칭 차단과 해제는 해당 상세 화면에서만 적용된다. 회원의 기존 글쓰기·사진 첨부·철회를 유지한다.
- 기존 /api/account 응답에서 communityGuestEnabled가 true이고 세션이 guest인 경우에만 비회원 작성 화면을 표시한다. 기능이 꺼져 있으면 응답 필드는 생략한다. 가입 완료 회원의 답글은 기존 회원 경로와 expectedUserId를 쓴다. 실제 권한은 서버에서 다시 확인한다.
- 격리 DB에서 기능을 켜고 360px Chromium으로 글·댓글·답글·신고·비밀번호 오류·수정·철회를 확인했다. 잘못된 비밀번호 입력 후 본문 유지, 성공 및 계정 오류 전환 후 비밀번호 초기화, 비회원 글에 회원 답글 등록, 미가입 회원의 비회원 쓰기 차단을 확인했다.
- 타입 검사·lint·운영용 빌드(2,805개), Vitest 636개, Chromium 101개 통과. Chromium은 기본 UI·격리 화면 92개, 기능 끔 5개, 기능 켬 API 1개, 기능 켬 통합 화면 3개를 합산했다. 각 모드에서 반대 모드 전용 사례는 따로 실행했다. 전용 복원·압축 환경이 필요한 Vitest 5개는 제외했다.
- 재현하려면 각 API 그룹에 별도의 빈 로컬 *_test DB를 사용한다. CI의 계정·이미지 테스트 설정과 scripts/migrate-accounts.mjs를 적용한 뒤 e2e/community.e2e.ts와 community-guests.e2e.ts는 기본값으로, community-guests.e2e.ts는 COMMUNITY_GUEST_WRITES=1로 다시 실행한다. community-guest-flow.e2e.ts는 여기에 COMMUNITY_GUEST_UI_TEST=1을 추가한다. 같은 주소의 쓰기 제한을 공유하므로 API와 화면 시험은 서로 다른 DB에서 실행한다.
- 기능 끔, 합성 데이터 1계정·30글·0댓글, DB 9,444,375바이트 유지. 동일 예열 후 경로별 20회 응답 크기와 p50/p90(ms)는 홈 51,203B 31.13/31.64, 모의 검색 138B 15.51/16.24, 계정 444B 15.79/16.55, 기존 목록 24,399B 14.84/16.96, 요약 목록 4,739B 15.52/16.47이다. 직전 후보 대비 홈 HTML이 248B 늘었다. 운영 비용은 측정하지 않았다.
- 운영 설정·배포·실제 DB를 변경하지 않았다. 비회원 사진은 계속 비활성이다. 실제 모바일 기기, 운영 환경의 주소 전달·비용, 신고 대응 및 개인정보 검토를 마치기 전에는 기능을 켜지 않는다.
