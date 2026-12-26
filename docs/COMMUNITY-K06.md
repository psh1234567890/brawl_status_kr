# K06 인계 · 인기글, 추천, 북마크와 답글

2026-12-27. K05 화면과 실제 API 연결을 로컬에서 검증했다. 아래는 K06이 합성 데이터로 작업할 수 있는 화면 계약이다. A13의 추천·북마크 저장 및 인기 집계는 아직 구현하지 않았다. 운영 요청을 보내지 않는다.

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
