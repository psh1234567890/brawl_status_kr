# K06 인계 · 인기글, 추천, 북마크와 답글

2026-12-27. K06 화면과 A13 서버를 로컬 통합했다. 운영 반영은 별도 승인 대상이다.

## 로컬 통합과 운영 전 확인

- 기본값은 꺼짐이다. `COMMUNITY_ENGAGEMENT_ENABLED=1`이면 계정 상태 응답에 기능 플래그가 실린다. 비회원 작성과 신고는 별도 `COMMUNITY_GUEST_WRITES`로 제어한다. 비회원 작성 공개 전 A10 점검이 남아 있다.
- 홈이 해당 영역에 가까워지면 `GET /api/community/popular?locale=ko&period=week`를 자격 증명 없이 호출한다. 최근 24시간·7일·30일에 남아 있는 추천의 수로 공개 글을 정렬한다. 동점일 때 글 생성 시각, ID 내림차순이다. 프로세스별로 언어·기간마다 후보 ID 최대 5개만 30초 보관한다. 새 후보의 순위 반영에 이 시간이 걸릴 수 있다. 공개 여부와 추천 수는 매 요청 다시 확인하고 후보가 빠지면 전체 집계를 갱신한다. 이미 열어 둔 화면에 변경을 실시간 전송하지 않는다.
- 게시판 인기 탭은 최근 7일 추천이 있는 글을 기본 추천순으로 보여준다. 일반 추천순과 상세는 누적 추천 수를 쓴다. 게시판은 공지 우선이다. `GET /api/community/bookmarks?locale=ko`는 본인이 저장한 공개 글만 반환한다. 커뮤니티 응답은 no-store다.
- 상세 GET에 engagement가 포함된다. 별도 조회가 필요할 때만 `GET /api/community/posts/{id}/actions`를 사용한다. 같은 경로에 PUT으로 expectedUserId 및 recommended 또는 bookmarked 중 하나의 목표값을 전달한다. 서버가 세션, 가입 완료와 공개 상태를 확인한다. 계정별로 각 동작은 한 번만 저장된다. 회원 본인 글 추천은 차단한다. 비회원 작성자와 나중에 로그인한 계정은 연결하지 않는다.
- `PUT /api/admin/community/pin`은 관리자 세션과 expectedUserId, id, revision, pinned, note를 요구한다. 공개 글의 최신 검토 버전만 허용하고 처리 사유를 남긴다. 409면 새로고침한다.
- 운영 적용 전 기존 스냅샷과 복구 절차, 0025 마이그레이션, 실행·백업 역할 권한 및 새 스냅샷의 community_post_actions 포함을 별도 환경에서 확인한다. 구버전 백업 도구로 새 데이터를 덮어쓰지 않는다. 문제 시 기능 플래그를 끄고 새 테이블과 기존 데이터를 보존한다. 공지 고정은 기존 pinned 열을 쓰므로 필요시 비활성화 전에 관리자 화면에서 해제한다.
- 로컬 검증은 격리 DB의 community.integration 테스트와 e2e/community-actions.e2e.ts, community-guest-flow.e2e.ts를 사용한다. 운영 계정과 DB로 실행하지 않는다.

## 화면 분담

- 코드몽키는 별도 컴포넌트, CSS 모듈, 10개 언어 문구와 화면 테스트를 맡는다. 기존 K05 폼·동작은 유지하고 HomePage.tsx와 Community.tsx의 연결은 아스트라가 맡는다.
- 홈은 locale, period, posts, state, onPeriodChange, onRetry를 받는다. period는 day / week / month, state는 loading / ready / error. 최대 5건이며 3건 미만이면 있는 것만 보여준다. 0건일 때 가짜 글이나 숫자를 만들지 않는다. 링크는 AppLink와 localizedHref를 쓰며 prefetch는 끈다.
- 상세는 publicPost, viewer, busy, onRecommend, onBookmark, onSignIn을 받는다. 공개 데이터와 내 상태를 별도 props로 둔다. 추천과 북마크는 각각 목표 상태 true/false를 콜백에 넘긴다. 처리 중 중복 클릭은 차단한다. 성공 응답의 값을 표시하고 실패하면 기존 값을 유지한다. 콜백이 없으면 작동하지 않는 버튼은 표시하지 않는다.

## 합성 데이터

공개 인기글 예시

```json
{"locale":"ko","period":"week","posts":[{"id":"11111111-1111-4111-8111-111111111111","title":"이 맵은 어떤 조합이 좋을까요?","category":"question","authorType":"guest","alias":"ㅇㅇ #a1b2c3d4","pinned":false,"status":"published","commentCount":3,"recommendationCount":12,"images":[],"createdAt":"2026-12-26T05:00:00.000Z"}]}
```

개인 응답과 변경 결과 예시

```json
{"viewer":{"state":"member","isOwner":false,"recommended":false,"bookmarked":true}}
{"recommended":true,"recommendationCount":13}
{"bookmarked":false}
{"error":"RATE_LIMITED"}
```

- 화면 테스트 기본 가정은 로그인과 가입을 완료한 회원만 추천·북마크 허용, 자기 글 추천 불가다. 회원 별칭 예시는 Loop-0123456789AB. viewer.state는 loading / guest / member / error다. 비회원이 볼 때 내 추천·저장 여부를 추정하지 않는다. 비회원 작성·수정 권한은 별도의 K05 흐름을 유지한다.
- 401 LOGIN_REQUIRED와 428 ONBOARDING_REQUIRED는 로그인·가입 안내, 403 SELF_RECOMMENDATION은 본인 글 안내, 404 NOT_FOUND는 비공개 처리된 항목 제거, 429 RATE_LIMITED는 대기, 503 COMMUNITY_UNAVAILABLE은 재시도다. 화면에 비밀번호나 계정 식별자를 전달하지 않는다.
- 답글은 기존 replyTo가 원댓글 UUID다. 원댓글이 목록에 없으면 숨김·철회·다른 페이지 가능성을 고려해 작성자나 본문을 임의로 복원하지 않는다. 한 단계만 허용한다. 비회원 표시는 authorType으로 판정한다. 글 안의 별칭으로 다른 글 작성자를 연결하지 않는다.
- 360·390·1280px, 긴 번역, 키보드, 느린 응답·실패, 두 번 클릭, 계정 변경, 숨김 직후 목록 제외 사례를 검증한다. 최종 props와 커밋을 공유 체크리스트 K06 행에 기록한다.
