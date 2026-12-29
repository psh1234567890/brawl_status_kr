# K20 · 문의, 신고, 공지 화면

A28 및 K19 통합 기준 `dbc6ce9`에서 작업했다. 공개 변경 내역은 A28이 확인한 `publishedUpdates`를 사용한다. 목록은 날짜 내림차순이며 각 날짜는 서울 시간대 기준이다.

## 화면 동작

- 문의 이메일을 안내 영역의 첫 카드에 두었다. 주소는 서버에서 렌더링한 슬롯으로 받는다. 이메일 링크는 받는 주소만 넘긴다. 메일 앱에서 사용자가 내용을 확인한 뒤 직접 보낼 수 있다고 안내한다.
- 게시글·댓글 신고, 개인정보·권리침해·삭제 요청, 공지·업데이트로 이동하는 링크를 문의 화면에서 제공한다. 신고 안내에도 문의 이메일로 돌아가는 링크를 둔다.
- 기존 신고 창에서 접수가 실패하면 안내 링크를 표시한다. 신고 사유와 오류 문구, 접수 결과, 기능 설정 조건은 기존 계약을 사용한다. 안내 링크는 현재 게시글 주소나 계정 정보를 전달하지 않는다.
- 개인정보 요청의 기존 본문과 이메일은 서버 슬롯으로 받아 그대로 표시한다. 공지는 공개가 확인된 내용만 표시한다.

## 아스트라 통합

1. `DocumentPageView.tsx`에서 문의 네비게이션과 문의용 섹션 반복을 `ContactGuide`로 연결한다. `copy.sections`의 `email`과 `report` 항목을 각각 `{ title: section.title, body: <DocumentBlocks blocks={section.blocks} /> }`로 넘긴다. `label={copy.title}`과 `locale`을 전달한다. 기존 문의 팁 섹션은 자식으로 렌더링한다. 문의 페이지의 `main`에만 `SupportPresentation.module.css`의 `contactShell`을 추가해 작은 화면의 위쪽 여백과 홈 링크 터치 영역을 조정한다. 문의 화면의 기존 도입 문구는 헤더에서 생략하고, 이메일과 작성 전 안내를 첫 카드에 바로 표시한다.
2. 개인정보 섹션 반복에서는 `section.id === "requests"`인 항목만 `<PrivacyRequestPanel locale={locale} title={section.title}>`으로 감싼다. 기존 `DocumentBlocks`를 자식으로 넘기면 `#requests`와 신고 안내 링크가 포함된다.
3. `src/app/updates/page.tsx`의 `UpdatesPageContent`에서 기존 `PortalLayout` 안의 이력 표시와 문의 링크를 `<PublishedUpdatesList locale={locale} />`로 교체한다. 메타데이터, 기존 경로와 장애 공지는 유지한다.

`CommunityGuestActions`의 실패 시 안내 링크는 이 커밋에 포함되어 있다. 통합 후 `support-a28.e2e.ts`와 `support-presentation.e2e.ts`로 언어 및 경로를, `community-guest-form.e2e.ts`로 신고 오류와 재시도를 확인한다. 실제 메일 수발신과 실기기는 별도 검증 대상이다.

## 검증 범위

- 별도 로컬 미리보기에서 A28 실제 경로에 UI를 연결해 빌드했다. Chromium·Firefox·WebKit으로 10개 언어의 경로와 날짜, 한국어 320·360·390·412·1280px 밝음·어두움, 메일 주소만 포함된 링크와 신고 안내 경로를 확인했다.
- 독립 화면에서는 긴 이메일 주소와 200% 글자 크기, 44px 터치 영역, 키보드 활성화, 503 오류 후 도움말 이동과 신고 재전송 방지를 확인했다. WebKit의 링크 초점 검사는 포커스를 설정한 뒤 Enter로 검증했다.
- 기존 차단이 적용된 뒤 해제 버튼으로 초점이 오지 않는 WebKit 실패가 `dbc6ce9`의 동일 코드에서도 재현됐다. K21 브라우저 검수에서 별도로 확인할 수 있게 기록한다.
