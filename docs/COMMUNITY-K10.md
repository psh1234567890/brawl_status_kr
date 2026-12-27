# K10 화면 인계 · A17

기준은 codex/brawloop-community-core 의 ff73c75다. 작업 브랜치에서 이전 K09가 통합됐는지 확인한다.

- K10 담당 파일은 src/components/ThemePicker.tsx (default export), 전용 CSS 모듈과 src/i18n/themeMessages.ts, 테마용 별도 CSS 및 격리 테스트다. 전역 CSS·layout·헤더·메뉴와 저장 로직은 A17이 담당한다. 추가 스타일시트가 필요하면 src/components/theme.css에 두고 경로를 인계한다.
- Props는 `{locale: Locale; value: "system" | "light" | "dark"; onChange: (next: "system" | "light" | "dark") => void}`다. 한 번에 한 가지를 고르는 작은 컨트롤을 만든다. 10개 언어와 키보드를 지원한다. 모바일 메뉴와 데스크톱 헤더에서 같은 컴포넌트를 사용한다.
- 초기값은 system. 첫 페인트 직전에 html에 data-theme="dark" 또는 "light"와 data-theme-preference="system" 또는 "dark" 또는 "light"를 지정한다. 시스템 설정이 바뀌면 system일 때만 반영한다. localStorage 키는 brawloop.theme.v1이다. 읽기 실패 시 system으로 동작하며 쓰기 실패 시 현재 탭에만 적용한다. 별도 계정 API나 쿠키 없이 동작한다.
- 테스트 예시로 기기가 dark이고 값이 system일 때 선택기는 시스템, 화면은 어두운 테마다. light를 선택하면 onChange("light")가 한 번 호출된다. 이후 기기 변경에 영향받지 않는다. 저장 거부·긴 번역·키보드·360/390/1280px·동작 줄이기·이미지 실패를 확인한다.
- 영구 적용 전 대비와 깜빡임을 통합 검증한다. K10 완료 파일과 테스트 결과는 공유 체크리스트에 기록한다.
