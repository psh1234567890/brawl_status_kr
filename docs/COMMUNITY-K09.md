# K09 · 커뮤니티 프로필과 내 활동

K09 표시 컴포넌트와 A16 서버를 연결한 로컬 검증 기준이다. 화면 단독 테스트는 합성 값만 사용하고 통합 테스트는 별도 PostgreSQL, 테스트 세션, 로컬 사진 저장소를 사용한다.

## A16 연동과 운영 전 확인

- 커뮤니티 게시판에서 가입 완료 회원에게 프로필 편집과 내 활동을 표시한다. 글·댓글 상세의 공개 프로필은 비회원도 볼 수 있다. 패널을 열 때만 데이터를 요청한다. 계정이 바뀌면 이전 컴포넌트를 해제하고 진행 중인 조회와 사진 업로드를 취소한다.
- `GET /api/community/me?locale=ko&tab=profile&page=1`은 세션과 `X-Expected-User-Id`가 일치해야 한다. 아래 다섯 활동 탭도 같은 경로를 사용한다. 글·댓글·북마크·알림은 현재 언어로 20개씩, 차단 목록은 계정 전체로 조회한다. 기존 북마크는 `COMMUNITY_ENGAGEMENT_ENABLED=1`일 때만 읽는다.
- `POST /api/community/me?action=...`은 동일 출처, 가입 완료, 본문 expectedUserId, 회원별 요청 제한을 검사한다. profile은 draft·visibility·revision, block은 publicId·blocked, preferences는 reply·notice, read는 id를 받는다. read에는 현재 locale 쿼리도 보낸다. 사용자 ID는 공개 URL과 공개 응답에 넣지 않는다. GET으로 프로필을 생성하지 않고, 편집이나 알림 설정을 게시 규칙 동의로 간주하지 않는다.
- `GET /api/community/profiles/{publicId}`는 별도 UUID와 공개 닉네임, 사용자가 허용한 값만 반환한다. 닉네임은 12자 이내, 소개는 160자 이내다. 미설정 닉네임은 기존 별칭을 사용한다. 닉네임은 기존 작성 글에도 반영된다. 대표 태그는 형식만 검사하며 로그인·인증·소유권과 관계없다.
- 사진은 기존 업로드 API에 최대 변 192px로 줄인 이미지를 전달한다. 서버에서 메타데이터를 제거하고 본인 소유의 24시간 미만 미사용 사진만 연결한다. 연결 시 최대 256px, 256KiB로 제한한다. 교체나 탈퇴 시 연결을 삭제하고 기존 이미지 정리 작업이 저장소의 남은 바이트를 삭제한다. 사진과 활동 응답은 공유 캐시에 넣지 않는다.
- 차단은 로그인한 본인의 목록·상세·북마크·인기글·도감·맵에서 상대 글과 댓글을 숨긴다. 전체 댓글 수는 공개 기준이다. 양쪽 회원의 직접 댓글·답글과 알림을 제한한다. 로그아웃하면 공개 게시물에 접근할 수 있다. 기존 비회원 임시 차단과 별개다.
- 기본값은 답글 수신, 공지 미수신이다. 본인 글에 달린 댓글과 본인 댓글의 직접 답글, 수신 동의 뒤 고정된 공지만 대상으로 한다. 본인 답글과 비공개 원문은 제외한다. 다시 켜면 이후 이벤트부터 표시한다. 공지는 글 ID마다 읽음 상태를 한 번 기록한다. 외부 발송이나 상시 폴링은 없다.
- 승인 후 적용 순서는 기존 계정 백업 확인 → 0028 계정 마이그레이션 → 대상 런타임 역할 권한과 백업·복원 점검 → 새 코드 배포 → 기능 활성화다. **비활성 상태에서도 새 SQL이 0028 열을 참조**하므로 스키마가 먼저 필요하다. 이전 버전의 사진 정리 작업은 프로필 사진을 초안으로 오인할 수 있어 병행 실행하지 않는다.
- 중지하려면 `COMMUNITY_MEMBERS_ENABLED`를 해제하고 새 스키마 및 사진 보호 코드는 유지한다. 공개 프로필·사진과 새 API는 닫히고 기존 별칭이 복구된다. 전환 전 개인정보 고지, 프로필 악용 신고·처리, 실제 사진 저장소 정리와 복구는 별도 확인한다. 운영 반영과 법적 검토는 이 문서로 승인되지 않는다.

## 공개 프로필

아래는 공개를 선택한 필드만 포함하는 합성 응답이다. 비공개 필드는 값과 존재 여부를 추측하지 않는다. publicId는 공개 프로필 전용 식별자다. 로그인 ID, 이메일, OAuth 사진과 별개다. 대표 브롤러와 대표 플레이어 태그에 소유 인증 표시를 붙이지 않는다.

```json
{
  "publicId":"11111111-1111-4111-8111-111111111111",
  "nickname":"예시 사용자",
  "avatarId":null,
  "bio":"맵 공략을 좋아해요.",
  "favoriteBrawlerId":201
}
```

- 상태는 loading / ready / saving / error다. 사진은 상위에서 전달한 이미지 슬롯 또는 기본 아이콘으로 표시한다. 임의 외부 URL과 계정 원본 사진을 사용하지 않는다.
- 내 프로필 편집기는 공개 프로필과 별도 데이터다. locale, scopeVersion, draft, visibility, revision, busy, error를 받는다. visibility는 bio, avatar, favoriteBrawler, playerTag별 boolean이다. 신규 선택 항목은 기본 비공개다. onChange, onSave, onChooseAvatar, onRemoveAvatar, onCancel, onRetry로 연동한다. 공개 미리보기에는 허용된 값만 표시한다.

## 내 활동과 알림

- 탭은 posts / comments / bookmarks / blocked / notifications다. 상위가 선택 탭과 목록을 제어한다. onTabChange, onMore, onUnblock, onRead, onPreferenceChange 콜백으로 표현한다. 계정 전환 시 편집 값·사진·알림과 이전 계정 응답을 폐기한다.
- 목록은 items, hasMore, loadingMore를 받는다. 글과 북마크에는 기존 커뮤니티 요약 타입, 댓글에는 id, postId, body, createdAt, status를 사용한다. 공개 글 링크는 AppLink와 localizedHref, prefetch=false다. 비공개나 철회된 원글의 본문·작성자·사진을 임의로 재구성하지 않는다.
- 차단 항목은 publicId와 nickname만 받는다. 알림은 서비스 안에서만 표시한다. 외부 전송, 웹 푸시 권한 요청은 없다. unreadCount, preferences와 목록 예시는 아래와 같다.

```json
{
  "unreadCount":1,
  "preferences":{"reply":true,"notice":false},
  "items":[{"id":"22222222-2222-4222-8222-222222222222","kind":"reply","postId":"33333333-3333-4333-8333-333333333333","createdAt":"2026-12-26T05:00:00.000Z","read":false}],
  "hasMore":false
}
```

- 400 INVALID_BODY는 필드 오류, 401 LOGIN_REQUIRED와 428 ONBOARDING_REQUIRED는 계정 안내, 403 FORBIDDEN은 권한 부족이다. 404 NOT_FOUND는 항목을 제거하고, 409 REVISION_CONFLICT는 서버 정보 재확인을 안내한다. 413 TOO_LARGE, 429 RATE_LIMITED, 503 COMMUNITY_UNAVAILABLE도 구분한다. 실패 시 같은 계정의 편집 내용을 유지한다.
- 360·390·1280px, 긴 번역, 한글 조합 입력, 키보드, 사진 실패, 비공개 전환, 중복 클릭, 늦은 응답·계정 교체, 비어 있는 목록을 확인한다. 최종 파일·props·테스트 결과를 공유 체크리스트 K09에 기록한다.
