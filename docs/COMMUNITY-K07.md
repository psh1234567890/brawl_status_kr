# K07 · 맵과 브롤러에서 같은 게시글 보기

K07 화면과 A14 서버를 로컬로 통합했다. 운영 적용 전에는 별도 승인이 필요하다.

## API와 운영 조건

- 기본 꺼짐이다. 격리 DB에서 계정 마이그레이션 0026을 적용한 뒤 `COMMUNITY_CATALOG_ENABLED=1`로 탭을 연다. 비회원 글·댓글은 별도 `COMMUNITY_GUEST_WRITES` 설정과 A10 공개 검토를 따른다. 원복은 카탈로그 플래그를 끄고 열과 데이터를 유지한다. 기존 글에는 맵·브롤러·패치를 추정해 넣지 않는다.
- `COMMUNITY_PATCH_NUMBER`는 서버에서 관리하는 양의 정수다. 신뢰할 수 있는 패치 기준이 확인될 때만 순서대로 올린다. 미설정, 누락, 역행은 unknown이다. 작성 당시 번호를 저장하고 클라이언트가 보낸 패치 번호는 거부한다.
- 맵과 브롤러의 정적 상세 페이지는 게시글을 담지 않는다. 맵의 기본 추천 탭은 해당 맵 이름을 기존 추천 페이지에 넘긴다. 게시판 탭을 선택하면 `GET /api/community/catalog?locale=ko&mapId=101&modeId=7&tab=guide&page=1` 또는 `GET /api/community/catalog?locale=ko&brawlerId=201&tab=discussion&page=1`로 공개 글을 최신순 12건씩 가져온다. 13번째 행으로 다음 페이지 여부를 판정한다. 한 번 로드한 화면에 운영자가 숨긴 글은 다음 조회나 404 응답에서 제외한다. 별도 주기적 갱신은 없다.
- 기존 회원 POST /api/community/posts 또는 비회원 POST /api/community/guest의 글 요청에 선택적으로 아래 catalog를 포함한다. 기존 권한·검증을 유지한다. 모드 식별자는 Brawlify gameMode.id의 10진 문자열이다. 글 작성 시 서버가 맵·모드 조합과 브롤러의 존재를 다시 확인한다. 맵 글쓰기 화면은 관련 브롤러 한 명을 선택할 수 있고 API는 중복 없이 최대 6명을 허용한다. 조합 탭과 팀원 모집 카테고리는 별개다.

```json
{"catalog":{"mapId":101,"modeId":"7","mapTopic":"guide","brawlerIds":[201],"brawlerTopic":"discussion"}}
```

- 브롤러 목록은 맵 글쓰기 폼을 열 때만 GET /api/community/catalog/brawlers?locale=ko로 읽는다. 댓글은 기존 글 ID에 작성한다. 삭제·숨김·철회는 원래 게시글의 상태로 결정한다. 별도 글 사본을 저장하지 않는다.
- 합성 데이터 검증에는 communityCatalog.test.ts와 e2e/community-catalog-flow.e2e.ts를 사용한다. 후자는 로컬 전용 DB, 게스트 UI 테스트 설정, 위 플래그와 패치 번호 2, 프로덕션 빌드의 정적 경로가 필요하다.

## 입력과 동작

- locale은 기존 Locale이다. target은 맵이면 `{ kind: "map", mapId: 101, modeId: "7" }`, 브롤러면 `{ kind: "brawler", brawlerId: 201 }`이다. 표시 이름과 번역은 식별자에 쓰지 않는다. 같은 맵과 모드가 재등장해도 글을 복제하지 않는다.
- 맵 탭은 recommendation / team / guide / opinion, 브롤러 탭은 setup / discussion / counter다. 선택 값 tab과 onTabChange(tab)을 쓴다. 기존 추천 화면은 renderRecommendation() 자리로 전달한다. 목록 상태는 loading / ready / error, onRetry(), hasMore, onMore()를 받는다. 빈 결과에 임의 추천이나 글을 만들지 않는다.
- 글 목록에는 아래 예시처럼 공개된 글의 요약과 patchState를 전달한다. current는 현재 패치, previous는 이전 패치, unknown은 기준 정보가 없는 경우다. 날짜나 시즌으로 임의 판정하지 않는다. 이전 패치 표시는 텍스트를 포함한다. 언어가 바뀌면 이전 결과를 비우고 새 응답을 기다린다.
- 글 제목은 기존 localizedHref(locale, "/community/" + id)와 AppLink, prefetch=false를 쓴다. 맵에서 댓글을 달 때는 선택한 글의 id를 onComment(id)에 넘기고 activePostId와 renderComment(id)로 기존 폼을 끼운다. 글이 없으면 onCompose(tab)으로 첫 글을 작성할 수 있다. 콜백이 없으면 해당 동작은 숨긴다. 로그인·가입·비회원 작성 여부는 상위 컴포넌트가 결정한다. 같은 글은 모든 화면에서 같은 id로 이동한다.

## 합성 응답 예시

```json
{
  "locale": "ko",
  "target": { "kind": "map", "mapId": 101, "modeId": "7" },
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
