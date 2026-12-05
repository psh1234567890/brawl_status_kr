# Legal and production release review — 2026-12-04

Status: working draft, NOT legal clearance or authorization for a public account release. Keep ACCOUNTS_MODE=pilot until the unresolved gates below are reviewed. Do not use personal data or secrets as fixtures. Existing users must retain a usable deletion request path.

## Verified implementation and operations

- Production hosting: Netlify; primary PostgreSQL region: Supabase Singapore (previous production project metadata). Reconfirm region and all backup locations before final notice.
- Google OAuth requests openid/email/profile; name and photo are not stored as account profile; provider tokens are stripped in database hooks. 30-day sessions, secure cookies, no session IP/user-agent retention; HMAC rate-limit records still require retention and rights review.
- Production image storage: Netlify Blob with Vercel Blob recovery mirror. Uploads and deletion must cover both stores. No claim that Vercel is fully removed.
- GitHub Actions account backup and deletion manifest verified in disposable PostgreSQL on 2026-12-02, run 46814450454. Last observed scheduled manifest run 47186669811 succeeded. Recheck freshness before release.
- Production Pilot login, sync receipts and a published test post verified; production image/comment/erasure and maintenance execution not yet verified. CI run 46731266959 includes isolated community, erasure, backup restore and restricted writer tests.
- Current retention design: account archive 7 days, deletion manifest 14 days; sessions expire 30 days. Provider-controlled logs, backups and actual expiry execution are separate. Account removal does not automatically remove public game history.

## Legal gates (operator review required; do not mark complete from code alone)

| Gate | Evidence / next action | Status |
| --- | --- | --- |
| PIPA Arts. 15, 16, 22, 28-8 | Establish per-purpose lawful bases and distinguish consent from necessary contract processing; document mandatory/optional fields. For overseas processing identify actual recipient/contact, countries, fields, timing/method, purposes, retention, refusal and consequence; check applicable agreement and safeguards. | Open |
| PIPA Arts. 21, 29, 30, 31, 35–37 | Verify privacy officer/contact designation, access/correction/erasure/restriction and consent withdrawal workflow, deletion deadlines, security/incident plan; confirm when notice revisions need renewed consent or notification. | Open |
| Children | Existing account policy is 16+ self-attestation, not verified age or guardian consent. Assess guest tag collection, 14-under requirements in Korea, and actual jurisdictions (including GDPR where applicable). Do not lower age gate or claim all-country compliance. | Open |
| Data minimization | Public game tags and match histories may identify a person in context; assess lawful basis, purpose and defensible retention before choosing deletion/anonymization scheme. Never bulk delete battle data without measured impact and recovery plan. | Open |
| Provider agreements | Verify actual account plan and applicable processing terms for Supabase, Netlify, GitHub Actions, Vercel Blob, Google and any enabled proxy/CDN. Public DPA alone is not evidence of acceptance or actual processing countries. Vercel DPA and GitHub enterprise subprocessor list may not cover this free plan. | Open |
| Community | Published accusations, evidence links and images may contain third-party personal information or infringe rights. Provide clear private complaints channel, timely removal review and documented handling. Test image redaction/upload and deletion, comments, moderation; do not use real admin for destructive tests. | Open |
| Supercell | Official fan policy restricts new products/content based on game assets, including games. Evaluate each quiz/competitive game, names/assets, official API license and stored battle records. Obtain permission or remove unsupported uses as necessary; do not assume disclaimer or ad exception covers them. | Open |
| Google OAuth | Confirm OAuth branding privacy/terms URLs, correct verified domains, authorized production client, scopes and publishing audience. | Open |
| Ads | Keep AdSense disabled unless eligible operator/account, actual cookie/consent setup, disclosures and applicable laws verified. | Open |
| Maintenance | Confirm runtime gate and restricted writer, run/observe scheduled cleanup, verify image deletion and failure monitoring. Do not claim daily deletion happened from flag alone. | Open |

## Primary sources (checked 2026-12-04)

- Korean PIPA Art. 28-8: https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029334953
- Korean PIPA Art. 30: https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1006185717
- PIPC international transfers: https://pipc.go.kr/np/default/page.do?mCode=D060040000
- PIPC guidance list (2026 privacy notice and privacy officer guidance): https://pipc.go.kr/np/cop/bbs/selectBoardList.do?bbsId=BS217
- Supabase DPA: https://supabase.com/legal/customer-resources/data-processing-addendum
- Vercel DPA: https://vercel.com/legal/dpa
- GitHub subprocessors: https://docs.github.com/en/site-policy/privacy-policies/github-subprocessors
- Google API user data policy: https://developers.google.com/terms/api-services-user-data-policy
- Google OAuth production compliance: https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance
- Supercell fan policy: https://supercell.com/en/fan-content-policy/ko/

## Credit-conscious release

Work in clean isolated worktree. Avoid production builds during review, use local tests and GitHub CI. Confirm Netlify plan and usage before any build. Review and merge only when release gates are satisfied; consolidate policy, safety, performance and account configuration into a single reviewed production deploy. Keep existing production deploy locked during preparation. Do not alter billing plan or buy credits. Verify actual production flags, login, sync, guest restrictions, and maintenance outcome after publication. If any unresolved legal gate prevents release, keep Pilot; do not present this draft as compliance certification.

### Cost and QA evidence

- Last user-confirmed balance: 46 of 300 credits, 2026-12-04 11:52 KST. Live billing balance was not available through the integration.
- Production observability for approximately 24 hours ending at that time: WOFF2 173,104,595 bytes across 86 requests, JavaScript 73,381,929 bytes, RSC 31,559,010 bytes across 6,370 requests. RSC includes both user navigation and potential prefetch; attribution requires measurement.
- Remove the 2,057,688-byte remote body font from CSS and use the existing system font stack; retain the wordmark font and original licensed font assets. At 20 credits/GB, avoiding the measured WOFF2 volume would save approximately 3.46 credits/day if traffic is unchanged. Actual savings and visual variation must be checked after deployment.
- Local Vitest: 507 passed, 22 skipped (database integration fixtures not configured). ESLint passed. TypeScript passed after Next route type generation. Fixture-only production build: 313 static pages generated. Focused mobile Chromium regression passed for the private report link, privacy section, overflow and absence of the heavy font request. No production secrets or external browser requests were needed for that regression.
- Existing untracked credential-like file was excluded locally in Git without inspecting contents; no matching tracked entry or commit in local refs. This is not a full secret-history audit, and the file should be moved to a secure store by the operator.

## Incident response and data request procedure

Receive reports through existing private contact, not public GitHub issues. Record minimum necessary information, verify request authority proportionately, restrict staff access, document purpose and resolution, assess applicable legal response/notification deadlines with an advisor. Contain incident, preserve relevant evidence securely, rotate affected credentials if compromised, and determine notification obligations. Remove temporary evidence when no longer needed. Do not publish real personal data in review documents.

## Provider inventory follow-up (2026-12-04)

This is a working evidence register, not a public transfer notice. An overseas provider's DPA or a US business address alone does not establish the Korean legal basis or the actual processing country.

| Provider | Verified purpose / evidence | Remaining confirmation |
| --- | --- | --- |
| Supabase | Operational PostgreSQL in Singapore (ap-southeast-1). The published DPA states that the primary database and its backups are stored in the selected region. | Applicable agreement, backup retention on actual plan, support/telemetry/subprocessor locations, recipient contact. |
| Netlify | Hosting, request handling, scheduled cleanup and private community image storage; provider docs describe a single-region Blob origin with worldwide edge caching. | Actual function and Blob regions, cache/log retention and applicable subprocessors. Trust Center lists the documents but the account-specific answers are unverified. |
| Vercel | Private image recovery mirror; Blob supports regional store creation. | Actual store region, applicable terms, retention and deletion behavior. Do not remove mirror before an approved migration and restore test. |
| GitHub | Encrypted account snapshots and deletion manifests through Actions. | Artifact processing countries and applicable terms, including access and expiry guarantees. |
| Google | OAuth authentication with basic profile/email/identity scopes. | Provider role, actual countries, current consent screen and applicable privacy/processing terms. |

Evidence:
- https://supabase.com/legal/customer-resources/data-processing-addendum
- https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq
- https://docs.netlify.com/build/data-and-storage/netlify-blobs/
- https://www.netlify.com/legal/subprocessors/
- https://vercel.com/docs/vercel-blob/manage-blob-storage

Supercell's official fan policy (updated 2023-09-27) distinguishes fan guides and discussion from new games made with its assets, even free games. Existing disclaimer and noncommercial operation do not independently authorize a game. Keep the review gate open; obtain rights clarification or redesign affected features before treating them as compliant. See https://supercell.com/en/fan-content-policy/.

### Comparable fan sites and API license follow-up

- Brawlify's public About page identifies its stats, match history and Creator Code. Its privacy policy identifies Tribe Gaming and describes processing of public game data. This is a useful comparison, not proof of any particular private license or violation.
- Supercell's 2023 community-sites announcement explicitly permits approved premium features for qualifying Creator Program sites. Do not infer that Brawloop has the same approval.
- Brawlify CDN's README requires compliance with Supercell's policy. Availability of CDN files does not authorize every downstream use.
- Review quiz and silhouette routes separately from guides, statistics and factual comparisons. Ask the rights holder whether the actual quiz formats and image transformations are covered. Keep the existing code and data intact pending a decision; do not infer permission from another site's longevity.
- The official Brawl Stars developer portal is a client-rendered page; the specific API agreement text and any data retention clauses were not retrievable in the public web inspection. Review the actual developer account's accepted terms before changing battle-record retention. Do not assume an API key alone establishes a perpetual data license.
- Sources: https://brawlify.com/about ; https://brawlify.com/about/privacy-policy ; https://github.com/Brawlify/CDN ; https://supercell.com/en/news/next-step-community-sites/ ; https://developer.brawlstars.com/

### Maintenance verification

- Add isolated unit tests for expiry predicates, an absent safety ledger, a missing account schema, failed blob deletion retries and a pre-expired execution deadline. Skip image cleanup when the account schema is absent. No production deletion or maintenance invocation is performed by these tests.

Additional cost reduction: disable automatic Next.js Link prefetch for the secondary home shortcuts, footer documents and individual community board rows. Keep primary navigation prefetch unchanged. This targets speculative requests only; actual navigation remains enabled. Measure RSC request counts after deployment; the prior total RSC traffic is not a measured prefetch total. Source: https://nextjs.org/docs/app/guides/prefetching.

## 2026-12-05 통합 검토

- 운영 Supabase 프로젝트 API에서 싱가포르(`ap-southeast-1`)를 재확인했다. Netlify 운영 배포 메타데이터의 Functions 리전은 `cmh`(미국 오하이오)였다. Netlify Blob의 오하이오 정보는 인계 기록에 있으며 이번 조회에서 저장소 리전은 재확인하지 못했다. Vercel Blob, GitHub Actions 아티팩트와 Google OAuth의 처리 국가, 하위 처리업체와 보관 기간은 계정 적용 조건을 확인해야 한다. [Netlify Functions 리전](https://docs.netlify.com/build/functions/configuration/)
- 최신 운영 계정 아카이브는 12월 5일 격리 DB에서 복원됐고 삭제 기록 재적용과 복원 세션 제거를 확인했다. 통합 브랜치에서도 별도의 합성 데이터 백업·복원으로 검증했다. [운영 백업 복원 결과](https://github.com/psh1234567890/brawl_status_kr/actions/runs/47456113471)
- 게시 배포의 `account-maintenance` 예약은 매일 13:17 KST다. 통합 빌드의 로컬 유지보수 API를 격리 DB와 이미지 파일로 시험했다. 인증 없는 호출은 401이었고 만료 세션·인증 기록·동기화 영수증·요청 제한·오래된 이미지가 제거됐다. 활성 데이터는 유지됐다. 새 운영 배포의 예약 완료 로그와 실제 Blob 두 곳의 정리 결과는 별도로 확인해야 한다.
- 개인정보 처리의 법적 근거, 실제 이용 약관과 이전 수탁 계약, 공개 동의 문구와 회원 전체 공개는 별도 검토 사항이다. [개인정보 보호법 제28조의8](https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1029334953) · [Google OAuth 운영 정책](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance)

### Supercell 문의 및 Creator Program 준비

공식 정책은 팬 가이드·통계 등 게임을 소개하고 설명하는 콘텐츠와 게임 자산으로 만드는 새 게임을 구분한다. 전적 검색, 메타 통계와 도감은 API 사용 조건 및 이미지·상표 출처를 점검한다. 캐릭터 추측·실루엣·능력 퀴즈, 맵 퀴즈, 트로피 비교와 출시 순서 게임은 이미지·가공 자산·캐릭터 이름·게임 방식의 허용 범위를 각각 문의한다. 공개 일반 신청 요건은 만 16세 이상과 YouTube 100, Twitch 25, TikTok 1,000 이상의 팔로워 중 하나다. 웹사이트 개발자 전용 요건과 예외는 공개 안내에서 확인되지 않았다. [Fan Content Policy](https://supercell.com/en/fan-content-policy/) · [팬 사이트 안내](https://supercell.com/en/news/next-step-community-sites/) · [Creator Program](https://creators.supercell.com/)

신청 자료에는 [Brawloop 운영 주소](https://www.brawl-o1.site), [공개 소스](https://github.com/psh1234567890/brawl_status_kr), 공개 기능과 한국어를 포함한 10개 언어 지원을 넣는다. 이용 규모는 측정 기간과 공개 가능 여부를 확인한 집계만 추가한다.

> Hello Supercell Creator Program team,
>
> Brawloop is an unofficial Brawl Stars fan site that provides player lookup, battle and map statistics, and reference pages. It also has six fan-made quizzes and comparison games. Could you point us to the application route and eligibility requirements for community-site developers? We would also appreciate guidance on using supplied or third-party Brawl Stars assets in the existing quizzes, particularly silhouette transformations, character and map art, and comparison rounds. Are any of these uses eligible for written approval?

기능별 전환이 필요하면 기존 미니게임 목록의 ID를 기준으로 공개 목록·홈·다국어 직접 URL·사이트맵과 세션 생성·점수 제출·공개 랭킹을 함께 제어한다. 대회와 계정 백업·삭제 경로는 이미 저장된 기록을 일관되게 처리해야 한다. 현재 게임 공개 범위와 이용자 기록은 기존 설정을 사용한다.
