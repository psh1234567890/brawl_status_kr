# K08 · 게임 정보 첨부와 공유 화면 인계

A15 서버 구현 전 화면용 계약이다. 코드몽키는 별도 표시 컴포넌트, CSS 모듈, 10개 언어 문구와 합성 데이터 테스트를 맡는다. 아스트라가 데이터 조회, 저장·검증, 원래 페이지와 폼 연결을 맡는다. 기존 전적 화면, 작성 폼, API와 공용 타입은 이 단계에서 수정하지 않는다.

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
