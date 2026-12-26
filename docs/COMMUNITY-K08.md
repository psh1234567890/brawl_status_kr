# K08 · 게임 정보 첨부와 공유 화면 인계

K08 화면과 A15 서버를 로컬로 통합했다. 실제 운영 반영과 비회원 작성 공개는 별도 검토 대상이다.

## 구현과 권한

- 기존 계정 마이그레이션에 0027을 추가했다. `COMMUNITY_SHARING_ENABLED=1`에서만 신규 카드 기능이 열린다. 기본은 꺼짐이다. 활성화 전에 0027 적용 여부와 기존 백업·복원에서 새 열이 보존되는지 확인한다. 원복은 플래그를 끄고 열을 유지한다. 이전 백업에 새 열이 없으면 복원 후 마이그레이션이 필요하다.
- 전적 화면에서 트로피와 3v3 승리 수를, 전투 상세에서 해당 플레이어 기준 결과와 3인 조합을 선택한다. 맵·브롤러 도감에서 해당 항목을, 보유 브롤러 상세에서 가젯·스타 파워·기어를 선택한다. 조합은 식별 가능한 서로 다른 브롤러 세 명이 같은 팀인 경우에 표시한다. 알 수 없는 전투 결과, 모드 또는 맵 ID는 임의로 복원하지 않는다.
- 현재 검색 화면의 최신 전적 보기는 그 화면의 조회 기능을 다시 호출한다. 공개 카드에는 조회 태그와 최신 전적 링크를 넣지 않는다. 게시할 때는 미리보기의 선택값을 고정한다. 첨부 제거 후 본문을 유지한 채 다시 첨부할 수 있다.
- 가입을 완료한 회원만 기존 `POST /api/community/posts`에 선택적 gameCard 한 장을 포함할 수 있다. 로그인 상태, expectedUserId, Origin과 기존 게시 규칙을 확인한다. 댓글과 비회원 작성 API에서는 gameCard를 거부한다. 기존 사진과 링크의 합산 제한은 그대로다.
- gameCard에는 kind 및 사용자가 선택한 필드만 보낸다. 예를 들어 `{"gameCard":{"kind":"profile","trophies":12345}}`에는 승리 수가 없다. 서버가 알 수 없는 키, 원본 데이터, 시간, 태그, 이름, URL, 중복 ID, 허용되지 않은 결과, 잘못된 장비 조합을 거부한다. 이 제한은 카드에 적용된다. 본문과 사진은 기존 공개 규칙을 따른다.
- 수치와 전투 결과는 올린 사람이 제공한 값이다. 서버에서 계정 소유나 실제 전적을 증명하지 않는다. 가젯과 스타 파워는 공개 도감에서 브롤러와의 조합을 검사한다. 기어는 프로젝트 사전에 있는 ID와 중복·최대 2개를 검사한다. 공개 도감에 없는 브롤러별 기어 장착 자격까지 보증하지 않는다.
- 저장 형식은 community_posts.game_card의 nullable integer[]다. 인덱스 1은 고정 종류 번호, 나머지는 종류별 최대 5개 숫자다. 미선택은 NULL이고 실제 0을 보존한다. 게시물과 같은 INSERT가 실패하면 카드도 남지 않는다. DB의 글 생성 시각을 UTC capturedAt으로 사용한다. 게임에서 경기한 시각, 브라우저에서 미리보기를 연 시각과 다를 수 있다.
- 목록은 카드를 읽지 않는다. 공개 글 상세에서만 post.gameCard와 선택값에 해당하는 도감 명칭을 제공한다. PNG는 미리보기 행만 브라우저에서 그린다. 게시된 글의 링크 복사·이미지 다운로드 직전에 `GET /api/community/posts/{id}/card`를 자격 증명 없이 호출해 공개 상태·시점·전체 선택값을 다시 확인한다. 철회·숨김 후에는 작성자도 이 경로에서 404를 받는다. 이미 내려받은 파일은 회수할 수 없다.

## 로컬 재검사

- communityGameCard.test.ts는 6종의 비어 있지 않은 선택 조합, 민감 정보, 누락값과 0, 잘못된 장비와 입력을 검증한다. community.integration.test.ts와 account-snapshot.integration.test.mjs는 PostgreSQL 제약·기능 끄기·글 상태·계정 삭제·백업 복원을 검사한다.
- e2e/community-sharing.e2e.ts는 별도 루프백 테스트 DB에서 실행한다. 합성 계정과 게스트 UI 테스트 변수를 사용한다. 켠 경우 K07 카탈로그와 비회원 작성 플래그도 함께 켜서 거부 경로를 검사한다. 복사값은 전용 브라우저 탭에서 가로채고 로컬 PNG 파일과 그리기에 쓰인 문자열을 검사한다.
- 합성 6종의 전체 필드 한 건씩을 임시 테이블에 넣고 pg_column_size로 측정했다. 동일한 값에 대해 정수 배열 합계 222B, JSONB 577B다. 정수 배열은 전적 33B, 전투 45B, 맵 33B, 브롤러 29B, 3인 조합 37B, 장비 45B였다. 행 헤더, 페이지 여유, 인덱스와 백업은 포함하지 않는다.

### 크기 재현용 SQL

합성 로컬 DB 전용이다. 전체 행 비용과 별도로 열의 크기만 비교한다. 필드 순서와 코드 값은 src/server/communityGameCard.ts를 따른다.

```sql
BEGIN;
CREATE TEMP TABLE card_samples (kind text, packed integer[], raw jsonb);
INSERT INTO card_samples VALUES
  ('profile', ARRAY[1,12345,200], '{"kind":"profile","trophies":12345,"victories":200}'),
  ('battle', ARRAY[2,15000000,7,16000001,0,-8], '{"kind":"battle","mapId":15000000,"modeId":"7","brawlerId":16000001,"result":"victory","trophyChange":-8}'),
  ('map', ARRAY[3,15000001,7], '{"kind":"map","mapId":15000001,"modeId":"7"}'),
  ('brawler', ARRAY[4,16000001], '{"kind":"brawler","brawlerId":16000001}'),
  ('team', ARRAY[5,16000000,16000001,16000002], '{"kind":"team","brawlerIds":[16000000,16000001,16000002]}'),
  ('build', ARRAY[6,16000001,23000001,23000002,62000002,62000001], '{"kind":"build","brawlerId":16000001,"gadgetId":23000001,"starPowerId":23000002,"gearIds":[62000002,62000001]}');
SELECT kind, sum(pg_column_size(packed)) AS packed_bytes, sum(pg_column_size(raw)) AS jsonb_bytes
FROM card_samples GROUP BY ROLLUP(kind);
ROLLBACK;
```

## K08 표시 계약 이력

## 입력

- locale과 카드 한 장, state(loading / ready / saving / error), 선택 가능한 필드와 선택된 필드 목록, 오류 코드, 콜백을 받는다. 카드에는 표시할 수 있는 정보만 담는다. 참가자 원본 목록, 실명, 사용자 태그, 세션, 인증 정보, 원본 경기 ID, 원본 JSON, 외부 이미지 URL을 표시 컴포넌트에 넣지 않는다.
- kind는 profile / battle / map / brawler / team / build 중 하나다. capturedAt은 UTC 저장 시점이다. profile은 trophies와 victories, battle은 modeId, mapId, result, brawlerId, trophyChange, map은 mapId와 modeId, brawler는 brawlerId, team은 brawlerIds 세 개, build는 brawlerId와 gadgetId, starPowerId, gearIds를 사용한다. 표시 이름은 별도 현지화한 labels로 전달한다. 서버 저장 형식은 A15에서 검증 후 정한다.
- 최신 전적 이동은 카드와 분리한 선택적 onOpenLatest()로 처리한다. 최신 조회로 저장 시점의 수치를 바꾸지 않는다. 다른 참가자 이름과 태그는 이미지·대체 텍스트·복사 결과에도 포함하지 않는다.

## 합성 입력 예시

```json
{
  "locale":"ko",
  "state":"ready",
  "card":{"kind":"battle","capturedAt":"2026-12-26T05:00:00.000Z","modeId":"7","mapId":101,"brawlerId":201,"result":"victory","trophyChange":8},
  "labels":{"mode":"예시 모드","map":"예시 맵","brawler":"예시 브롤러"},
  "availableFields":["mapId","brawlerId","trophyChange"],
  "selectedFields":["mapId","brawlerId"]
}
```

## 동작과 검증

- onFieldsChange(fields), onAttach(), onRemove(), onCopyLink(), onSaveImage(), onSharePost(), onOpenLatest(), onRetry()를 지원한다. 실제 게시·저장·복사·이미지 생성을 합성 콜백으로 대체한다. 콜백이 없으면 해당 동작을 숨긴다. 선택한 필드만 미리보기·이미지·공유 대상에 포함한다. 링크는 공개가 확인된 항목에만 제공한다.
- 성공 응답 예시는 `{"status":"saved"}`다. 400 INVALID_BODY는 잘못된 정보, 401 LOGIN_REQUIRED와 428 ONBOARDING_REQUIRED는 계정 안내, 403 FORBIDDEN은 권한 부족, 404 NOT_FOUND는 숨김·철회된 항목 제거, 413 TOO_LARGE는 크기 초과, 429 RATE_LIMITED는 대기, 503 COMMUNITY_UNAVAILABLE은 재시도다. 저장 실패 시 선택을 보존하고 중복 동작을 막는다.
- 360·390·1280px, 긴 번역, 키보드, 숨김 직후 이전 카드 제거, 계정 교체 시 초기화, 이미지 실패, 저장과 최신 조회 구분을 검증한다. 실제 외부 공유와 업로드는 실행하지 않는다. 결과와 최종 props를 공유 체크리스트 K08에 남긴다.
