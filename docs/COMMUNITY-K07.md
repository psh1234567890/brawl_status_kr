# K07 · 맵과 브롤러에서 같은 게시글 보기

이 문서는 A14 구현 전 표시 계약이다. 코드몽키는 별도 표시 컴포넌트와 CSS 모듈, 10개 언어 번역, 합성 데이터 테스트를 맡는다. API, DB, 기존 페이지·폼 연결과 정적 캐시 검증은 아스트라가 맡는다. 테스트에서는 실제 계정이나 외부 요청을 사용하지 않는다.

## 입력과 동작

- locale은 기존 Locale이다. target은 맵이면 `{ kind: "map", mapId: 101, modeId: "gemGrab" }`, 브롤러면 `{ kind: "brawler", brawlerId: 201 }`이다. 표시 이름과 번역은 식별자에 쓰지 않는다. 같은 맵과 모드가 재등장해도 글을 복제하지 않는다.
- 맵 탭은 recommendation / team / guide / opinion, 브롤러 탭은 setup / discussion / counter다. 선택 값 tab과 onTabChange(tab)을 쓴다. 기존 추천 화면은 renderRecommendation() 자리로 전달한다. 목록 상태는 loading / ready / error, onRetry(), hasMore, onMore()를 받는다. 빈 결과에 임의 추천이나 글을 만들지 않는다.
- 글 목록에는 아래 예시처럼 공개된 글의 요약과 patchState를 전달한다. current는 현재 패치, previous는 이전 패치, unknown은 기준 정보가 없는 경우다. 날짜나 시즌으로 임의 판정하지 않는다. 이전 패치 표시는 텍스트를 포함한다. 언어가 바뀌면 이전 결과를 비우고 새 응답을 기다린다.
- 글 제목은 기존 localizedHref(locale, "/community/" + id)와 AppLink, prefetch=false를 쓴다. 맵에서 댓글을 달 때는 선택한 글의 id를 onComment(id)에 넘기고 activePostId와 renderComment(id)로 기존 폼을 끼운다. 글이 없으면 onCompose(tab)으로 첫 글을 작성할 수 있다. 콜백이 없으면 해당 동작은 숨긴다. 로그인·가입·비회원 작성 여부는 상위 컴포넌트가 결정한다. 같은 글은 모든 화면에서 같은 id로 이동한다.

## 합성 응답 예시

```json
{
  "locale": "ko",
  "target": { "kind": "map", "mapId": 101, "modeId": "gemGrab" },
  "tab": "guide",
  "posts": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "title": "중앙을 지키기 좋은 조합은?",
      "category": "guide",
      "authorType": "guest",
      "alias": "ㅇㅇ #a1b2c3d4",
      "status": "published",
      "commentCount": 2,
      "createdAt": "2026-12-26T05:00:00.000Z",
      "patchState": "previous"
    }
  ],
  "hasMore": false
}
```

- 빈 응답은 posts가 빈 배열이고 hasMore가 false다. 400 INVALID_BODY는 잘못된 대상, 404 NOT_FOUND는 더 이상 볼 수 없는 글로 처리한다. 404를 받으면 폼을 닫고 해당 글을 목록에서 제거한다. 429 RATE_LIMITED는 대기, 503 COMMUNITY_UNAVAILABLE은 수동 재시도다. 401 LOGIN_REQUIRED와 428 ONBOARDING_REQUIRED는 기존 계정 안내를 사용한다.
- 360·390·1280px, 탭 키보드 이동, 긴 제목과 번역, 대상 변경 도중 늦은 응답, 빈 목록, 원글 숨김, 댓글 폼 열기와 닫기를 확인한다. 비활성 탭의 데이터를 미리 요청하지 않는다. 최종 컴포넌트 경로·props·테스트 결과를 공유 체크리스트 K07에 적는다.
