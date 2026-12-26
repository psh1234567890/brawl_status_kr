# K09 · 커뮤니티 프로필과 내 활동

A16 구현 전 화면용 계약이다. K09는 별도 표시 컴포넌트와 CSS 모듈, 10개 언어 문구, 격리 화면 테스트를 담당한다. 로그인 화면, 기존 게시판, 계정 훅, DB 및 API 연결은 A16에서 처리한다. 실제 회원 정보와 이미지 업로드를 사용하지 않는다.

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
