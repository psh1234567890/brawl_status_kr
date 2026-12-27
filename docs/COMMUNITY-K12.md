# K12 · 투표·평가·티어 화면 인계

기준 f115912. 아스트라는 API·DB와 후속 화면 연결을 맡는다. 코드몽키는 별도 표시 컴포넌트와 CSS 모듈·10개 언어·합성 화면 테스트를 맡는다. 공용 타입은 src/utils/communityParticipation.ts에 있다. 기존 페이지나 Community.tsx를 직접 수정하지 않는다. 통계 자료와 유저 평가 자료는 서로 다른 입력으로 받는다.

## 공통

- /api/account의 communityParticipationEnabled가 true인 경우에만 노출한다. 로그인 상태 확인 중에는 개인 선택, 이전 계정 정보, 쓰기 버튼을 표시하지 않는다. 읽기는 비회원도 가능하다. 변경 요청에는 온보딩이 끝난 회원의 expectedUserId를 JSON 최상위에 추가한다. 개인 목록 GET은 X-Expected-User-Id 헤더를 붙인다. 같은 출처, no-store. 계정 전환 시 초안·선택을 비우고 늦은 응답을 무시한다.
- 오류 예시 `{"error":"POLL_CLOSED"}`. 400 입력·중복 선택 오류, 401 로그인, 403 계정 불일치·차단, 404 기능 꺼짐·숨김·없는 공유, 409 POLL_CLOSED / ALREADY_VOTED / REVISION_CONFLICT / SCOPE_CHANGED, 428 가입 미완료, 429 잠시 후 재시도, 503 일시 오류. 409는 새로 읽고 자동 덮어쓰기 금지.
- 화면은 locale, 데이터, 로딩·오류·읽기 전용 상태, 제출 콜백을 받아 렌더링한다. K12에서 fetch나 라우팅을 직접 만들지 않는다. 투표 편집·결과, 평가·비교, 개인 편집·공유 읽기 화면을 분리해 인계한다.

## 회원 글 투표

POST /api/community/posts 기존 입력에 선택적으로 poll 추가. 제목은 글 제목이다. 2~6개 선택지, 각 1~60자. maxChoices=1은 단일, 2 이상은 복수. 종료 시각은 현재 이후 최대 30일의 UTC ISO 문자열이다. 아래 시각은 합성 예시이므로 테스트에서는 현재 시각 기준으로 생성한다.

```json
{"poll":{"options":[{"label":"중앙"},{"label":"왼쪽"},{"label":"오른쪽"}],"maxChoices":2,"endsAt":"2027-01-03T12:00:00.000Z"}}
```

이미지형은 모든 선택지에 서로 다른 imageId를 넣고 같은 글의 imageIds에 포함한다(최대 3장). 예시 `{"label":"왼쪽","imageId":"11111111-1111-4111-8111-000000000002"}`. 첨부 이미지 경로만 사용한다. 글 GET /api/community/posts/{id}의 최상위 poll은 없을 수 있다.

```json
{"poll":{"options":[{"label":"중앙"},{"label":"왼쪽"},{"label":"오른쪽"}],"maxChoices":2,"endsAt":"2027-01-03T12:00:00.000Z","closed":false,"participants":3,"counts":[2,1,1],"selected":[0,2]}}
```

PUT /api/community/posts/{id}/vote 입력 `{"selected":[0,2]}` → `{"selected":[0,2]}`. 0부터 시작한다. 계정당 한 번만 제출한다. 같은 표 재전송은 성공이다. 제출 후 글을 다시 읽는다. 참여자 0명이면 0%, 복수 선택은 참여자 수를 분모로 쓰므로 합계가 100%를 넘을 수 있다. 종료 여부는 서버 판정을 우선한다.

## 유저 평가

GET /api/community/ratings?modeId=0 은 현재 시즌·패치 전체 모드 평가다. 특정 모드는 도감의 숫자 ID를 사용한다. 과거 조회에는 season과 patch를 함께 추가한다. 전체 모드는 별도 평가다. 과거와 현재, 서로 다른 모드를 합치지 않는다.

```json
{"source":"community","scope":{"season":7,"patch":2,"modeId":0},"current":true,"minimum":5,"items":[{"brawlerId":16000000,"gearId":0,"participants":5,"average":4.2,"tier":"A","balance":{"weak":1,"fair":2,"strong":2}},{"brawlerId":16000000,"gearId":62000000,"participants":2,"average":null,"tier":null,"balance":null}],"mine":[{"brawlerId":16000000,"gearId":0,"stars":4,"balance":0}]}
```

PUT /api/community/ratings 입력 `{"scope":{"season":7,"patch":2,"modeId":0},"rating":{"brawlerId":16000000,"gearId":0,"stars":4,"balance":0}}` → `{"saved":true}`. 별점은 정수 1~5. gearId=0은 브롤러 자체이며 balance 필수(-1 약함, 0 적당, 1 강함). 기어는 62000000~62000018, balance 생략. 같은 대상의 재평가는 교체한다. 5계정 미만은 표본 부족 표시. S/A/B/C/D 평균 경계 4.5/3.5/2.5/1.5. 기존 전투 통계는 별도 출처·기간·표본을 유지하고 합산하지 않는다.

## 개인 티어리스트

GET /api/community/tiers?modeId=0 로 본인의 현재 목록 조회. season과 patch를 함께 지정할 수 있다. 최초는 revision=0, 모든 행이 비며 shareId=null.

```json
{"scope":{"season":7,"patch":2,"modeId":0},"revision":1,"rows":{"S":[16000000],"A":[16000001],"B":[],"C":[],"D":[]},"shareId":null}
```

PUT /api/community/tiers는 scope, revision, rows, shared(boolean), expectedUserId를 받는다. 반환은 위 GET과 동일하다. 행 간 중복 없이 최대 256개, 순서를 보존한다. 최초는 비공개. 공유는 사용자가 명시적으로 선택한다. 저장하면 기존 공유 주소가 폐기된다. 과거 목록은 공유 해제만 허용한다. GET /api/community/tiers?shareId={uuid}는 scope와 rows만 반환한다. 공개 화면 주소는 후속 연결에서 정한다. 공유 콜백으로 전달받은 주소만 복사한다.
