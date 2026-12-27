# K13 · 내 활동과 성장 화면

K12 a0fc8a4를 병합한 아스트라 브랜치에 공용 타입 src/utils/communityGrowth.ts를 추가했다. 이 인계 커밋을 기준으로 별도 src/components/community/CommunityGrowth.tsx, CSS 모듈, 10개 언어와 합성 테스트를 만든다. API·계정·기존 페이지 및 탭 연결은 아스트라 담당이다. K12 컴포넌트는 수정하지 않는다.

## 표시 컴포넌트 계약

기본 내보내기 CommunityGrowth. props는 다음 타입과 일치시킨다. React key는 부모가 계정 변경 때 교체한다. 이전 기간이나 계정 응답은 표시하지 않는다.

```ts
type Props = {
  locale: Locale;
  period: GrowthPeriod;
  scopeVersion: number;
  result: {scopeVersion:number} & (
    {state:"loading"} | {state:"error";error:string} | {state:"ready";data:GrowthReport}
  );
  onPeriodChange: (period: GrowthPeriod) => void;
  onRetry: () => void;
};
```

GET /api/community/growth?period=day 에 X-Expected-User-Id 헤더를 붙인다. 기간은 day, week, month. communityGrowthEnabled=true이며 가입 완료한 본인에게만 표시한다. 401 로그인, 403 계정 교체, 404 비활성, 428 가입 미완료, 429 잠시 후 재시도, 503 일시 오류. 예시 오류 본문은 `{"error":"COMMUNITY_UNAVAILABLE"}`.

- progress는 커뮤니티 활동이다. 서버가 확인한 공개 승인 글·댓글을 기준으로 한국 시간 하루 최대 1회 10점. nextLevel은 다음 레벨의 누적 점수다. guide는 검토된 공략 작성자, admin은 서버가 확인한 운영자다. 관리자 권한을 부여하는 UI는 없다.
- battles는 계정 기본 태그의 수집된 전적만 보여준다. 소유권 인증이나 계정 활동 보상 근거로 쓰지 않는다. 기본 태그가 없으면 null, 등록됐지만 기록이 없으면 빈 기간을 보이고 모든 값은 미확인이나 0이다. 누락된 경기를 추정하지 않는다.
- 한국 시간 오늘·이번 주·이번 달은 제외한다. 완료된 일 14개, 월요일 시작 주 8개, 달 6개를 앞 절반(previous)과 뒤 절반(recent)으로 비교한다. start 포함 end 미포함 YYYY-MM-DD. 그래프는 트로피 증감이며 실제 총 트로피가 아니다. 미확인(null)과 0을 구분한다.
- wins+defeats+draws가 5 미만이면 winRate와 rank는 null. 승률 단위는 0~100, 무승부는 분모에 포함. deltaPoints는 최근 승률에서 이전 승률을 뺀 %p다. 브롤러·모드는 최근 절반의 기록, 공동 순위 1,1,3. name은 원본 식별명으로 기존 번역 함수를 적용한다. unknown은 결과 누락, missingTrophies는 증감 누락이다.

## 합성 예시

```ts
const stats = {games:5,wins:3,defeats:1,draws:1,unknown:0,winRate:60,trophyChange:9,missingTrophies:0};
const progress = {activeDays:7,points:70,level:2,nextLevel:100,title:"regular",achievements:["first","sevenDays","guide"],badges:["guide"]};
const previous = {...stats,start:"2026-12-14",end:"2026-12-21",wins:2,defeats:2,winRate:40};
const recent = {...stats,start:"2026-12-21",end:"2026-12-28"};
const data = {period:"day",timeZone:"Asia/Seoul",minimum:5,progress,battles:{
  previous,recent,deltaPoints:20,buckets:/* 14개 합성 날짜, 빈 날짜는 아래 값 */ [],
  brawlers:[{...stats,name:"SHELLY",rank:1}],modes:[{...stats,name:"gemGrab",rank:1}]
}};
const empty = {games:0,wins:0,defeats:0,draws:0,unknown:0,winRate:null,trophyChange:null,missingTrophies:0};
```

바로 사용할 수 있는 합성 입력은 빈 날짜 12개와 12월 14일·21일 각각 위 previous, recent의 경기 수치를 넣고 하루 단위 날짜로 바꾼다. 제목·배지·업적은 공용 타입의 모든 경우를 검사한다. 360/390/1280px, 두 테마, 키보드 조작, 동률·음수·0·누락·계정 전환을 검증한다.
