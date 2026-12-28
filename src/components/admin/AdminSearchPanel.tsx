"use client";

import { useId, useMemo, useState } from "react";
import type { RankedSearchTag, SearchPeriod, SearchReport } from "../../types/adminSearch";
import { searchSuccessRate, type SearchCounts } from "../../utils/adminUsageMetrics";
import styles from "./AdminSearchPanel.module.css";

export type AdminSearchPeriod = "today" | "week" | "all";
export type AdminRecentSearchTag = {
  playerTag: string;
  searchCount: string;
  lastSearchedAt: string;
  countries?: Array<{ countryCode: string; searchCount: string }>;
};

export type AdminSearchPanelProps = {
  period: AdminSearchPeriod;
  onPeriodChange: (period: AdminSearchPeriod) => void;
  searchReport?: SearchReport | null;
  legacyCounts?: SearchCounts | null;
  trackingStartedAt?: string | null;
  failureReasons?: Readonly<Record<string, number>>;
  automatedRequests?: number | null;
  recentSearchTags: readonly AdminRecentSearchTag[];
};

const periods = { today: "오늘", week: "최근 7일", all: "전체 누적" } satisfies Record<AdminSearchPeriod, string>;
const periodOptions = ["today", "week", "all"] as const;
const failureLabels = {
  player_search_error_404: "플레이어 없음 (404)",
  player_search_error_429: "외부 API 요청 제한 (429)",
  player_search_error_5xx: "서버·외부 API 오류 (5xx)",
  player_search_error_other: "기타 응답 오류",
};

const number = new Intl.NumberFormat("ko-KR");
const dateTime = new Intl.DateTimeFormat("ko-KR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Seoul" });
const date = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });
const countries = new Intl.DisplayNames(["ko-KR"], { type: "region" });

function count(value: number | null | undefined, unit = "회") {
  return value == null ? "미집계" : number.format(value) + unit;
}

function databaseDate(value: string) {
  // The older usage response can contain PostgreSQL timestamps with a short offset.
  return new Date(value.replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T").replace(/(T[^ ]+[+-]\d{2})$/, "$1:00"));
}

function DateRange({ value }: { value: SearchPeriod }) {
  return <><time dateTime={value.startDay}>{value.startDay}</time>
    {value.startDay !== value.endDay && <> ~ <time dateTime={value.endDay}>{value.endDay}</time></>}
    {" · 한국 시간 기준"}</>;
}

export default function AdminSearchPanel({
  period, onPeriodChange, searchReport, legacyCounts, trackingStartedAt, failureReasons, automatedRequests, recentSearchTags,
}: AdminSearchPanelProps) {
  const heading = useId();
  const current = period === "all" ? undefined : period === "today" ? searchReport?.today : searchReport?.last7Days;
  const matched = current?.status === "matched";
  const requests = current ? current.requests : legacyCounts?.searches ?? null;
  const successes = current ? current.successes : legacyCounts?.successfulSearches ?? null;
  const failures = current ? current.failures
    : requests !== null && successes !== null ? Math.max(0, requests - successes) : null;
  const successRate = requests !== null && successes !== null
    ? searchSuccessRate({ searches: requests, successfulSearches: successes }) : null;
  const started = trackingStartedAt ? databaseDate(trackingStartedAt) : null;
  const timeRange = period === "today" ? "오늘 00:00부터 현재까지 · 한국 시간 기준"
    : period === "week" ? "오늘을 포함한 최근 7일 · 한국 시간 기준"
      : started && Number.isFinite(started.getTime()) ? date.format(started) + "부터 누적 · 한국 시간 기준"
        : "수집 시작 이후 누적 · 한국 시간 기준";

  return <div className={styles.panel}>
    <section className={styles.card} aria-labelledby={heading}>
      <h2 id={heading}>플레이어 검색 요약</h2>
      <div className={styles.periods} role="group" aria-label="집계 기간 선택">
        {periodOptions.map(value => (
          <button key={value} type="button" aria-pressed={period === value} onClick={() => onPeriodChange(value)}>{periods[value]}</button>
        ))}
      </div>
      <p className={styles.note}>{current ? <DateRange value={current} /> : timeRange}</p>
      {current?.status === "unavailable" && <p className={styles.notice} role="status">이 기간은 검색 집계 기록이 없습니다.</p>}
      {current?.status === "mismatch" && <p className={styles.notice} role="status">
        시간대별 성공 검색과 태그 기록이 일치하지 않습니다. 태그 기록에서 관측한 검색은 {count(current.observedTagSearches)}입니다.
      </p>}
      {!current && period !== "all" && <p className={styles.note}>기존 검색 요약을 표시합니다. 신규 태그 지표는 미집계입니다.</p>}
      <dl className={styles.metrics}>
        <Metric label="전체 검색 요청" value={count(requests)} />
        <Metric label="성공" value={count(successes)} />
        <Metric label="실패" value={count(failures)} />
        <Metric label="성공률" value={successRate === null ? requests === 0 ? "해당 없음" : "미집계" : successRate.toFixed(1) + "%"} />
        <Metric label="고유 태그" value={count(matched ? current.distinctTags : null, "개")} />
        <Metric label="반복 성공" value={count(matched ? current.repeatSuccesses : null)} />
      </dl>
      <p className={styles.note}>전체 검색 요청은 성공과 실패의 합계입니다. 반복 성공은 성공에서 고유 태그 수를 뺀 값입니다. 고유 태그는 검색 대상의 종류 수이며 여러 사람이 같은 태그를 검색할 수 있습니다.</p>
      {failures !== null && failures > 0 && <FailureBreakdown counts={failureReasons} total={failures} />}
      <details className={styles.details}>
        <summary>검색 집계 기준</summary>
        <p className={styles.note}>유효한 프로필 조회를 집계하며 캐시 적중이나 같은 태그의 재요청도 포함합니다. 입력 오류, 자체 요청 제한, 기록 저장, 수집 거부와 배포 점검은 제외합니다.</p>
      </details>
    </section>

    <Automation requests={automatedRequests}
      frequentTags={matched ? current.highFrequencyTags : null} threshold={searchReport?.highFrequencyPerHour} />

    <div className={styles.columns}>
      <Ranking period={period} rows={matched ? current.topTags : null} limit={searchReport?.rankingLimit ?? 20} />
      <RecentSearches items={recentSearchTags} week={searchReport?.last7Days} limit={searchReport?.recentLimit ?? 200} />
    </div>
  </div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className={styles.metric}><dt>{label}</dt><dd>{value}</dd></div>;
}

function FailureBreakdown({ counts, total }: { counts?: Readonly<Record<string, number>>; total: number }) {
  const classified = Object.entries(failureLabels)
    .map(([key, label]) => ({ label, value: counts?.[key] ?? 0 }))
    .filter(item => item.value > 0);
  const remainder = total - classified.reduce((sum, item) => sum + item.value, 0);
  return <details className={styles.details}>
    <summary>검색 실패 원인</summary>
    {remainder < 0 ? <p className={styles.note}>실패 원인 합계를 확인할 수 없습니다.</p> : <dl className={styles.metrics}>
      {classified.map(item => <Metric key={item.label} label={item.label} value={count(item.value)} />)}
      {remainder > 0 && <Metric label="이전 기록·미분류" value={count(remainder)} />}
    </dl>}
  </details>;
}

function Ranking({ period, rows, limit }: { period: AdminSearchPeriod; rows: RankedSearchTag[] | null; limit: number }) {
  const heading = useId();
  return <section className={styles.card} aria-labelledby={heading}>
    <h2 id={heading}>태그별 검색 횟수 순위</h2>
    {period !== "all" && <p className={styles.note}>{periods[period]} · 해당 기간 전체 태그 중 상위 {number.format(limit)}개</p>}
    {period === "all" ? <p className={styles.empty}>누적 태그 순위는 미집계입니다.</p>
      : rows === null ? <p className={styles.empty}>이 기간의 태그 순위는 미집계입니다.</p>
      : rows.length === 0 ? <p className={styles.empty}>이 기간에 성공한 태그 검색이 없습니다.</p>
      : <div className={styles.scroll} role="region" aria-label="기간별 태그 순위 목록" tabIndex={0}><ol className={styles.rows} role="list">
        {rows.map((row, index) => (
          <li className={styles.rankRow} key={row.playerTag}>
            <span className={styles.ordinal}>{number.format(index + 1)}위</span>
            <bdi className={styles.tag}>#{row.playerTag}</bdi>
            <strong className={styles.total}><span className={styles.hidden}>검색 횟수 </span>{count(row.searchCount)}</strong>
            <span className={styles.peak}>시간당 최대 {count(row.peakHourlyCount)}</span>
          </li>
        ))}
      </ol></div>}
  </section>;
}

function RecentSearches({ items, week, limit }: {
  items: readonly AdminRecentSearchTag[];
  week?: SearchPeriod;
  limit: number;
}) {
  const heading = useId();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<"recent" | "count">("recent");
  const normalized = filter.trim().replace(/^#/, "").toUpperCase();
  const filtered = useMemo(() => {
    const rows = items.filter(row => row.playerTag.toUpperCase().includes(normalized));
    // The API has already sorted the fixed-size recent list by last search time.
    return sort === "recent" ? rows : rows.sort((a, b) => Number(b.searchCount) - Number(a.searchCount)
      || a.playerTag.localeCompare(b.playerTag));
  }, [items, normalized, sort]);

  return <section className={styles.card} aria-labelledby={heading}>
    <h2 id={heading}>최근 검색된 플레이어 태그</h2>
    <p className={styles.note}>최근 7일 · 마지막 검색 기준 최대 {number.format(limit)}개 · 집계 기간 선택과 별개</p>
    {week && <p className={styles.note}><DateRange value={week} /></p>}
    {week?.status === "mismatch" && <p className={styles.notice} role="status">최근 7일 태그 기록은 일부 누락되었거나 일치하지 않을 수 있습니다.</p>}
    {items.length > 0 && <><div className={styles.filters}>
      <label>태그 검색 (최근 목록)
        <input type="search" value={filter} maxLength={48} onChange={event => setFilter(event.currentTarget.value)} />
      </label>
      <label>최근 목록 정렬
        <select value={sort} onChange={event => setSort(event.currentTarget.value === "count" ? "count" : "recent")}>
          <option value="recent">마지막 검색순</option>
          <option value="count">목록 내 횟수순</option>
        </select>
      </label>
    </div>
    <p className={styles.note} role="status">{number.format(filtered.length)}개 표시</p></>}
    {items.length === 0 ? <p className={styles.empty}>{week?.status === "unavailable"
      ? "최근 태그 기록은 미집계입니다." : "표시할 최근 태그 기록이 없습니다."}</p>
      : filtered.length === 0 ? <p className={styles.empty}>검색 조건에 맞는 최근 태그가 없습니다.</p>
      : <div className={styles.scroll} role="region" aria-label="최근 검색된 플레이어 태그 목록" tabIndex={0}>
        <ul className={styles.rows} role="list">
          {filtered.map(row => <RecentRow key={row.playerTag} row={row} />)}
        </ul>
      </div>}
    <p className={styles.note}>국가는 검색이 들어온 접속 위치의 추정치입니다. 검색자 IP와 사이트 계정 정보는 저장하지 않습니다.</p>
  </section>;
}

function RecentRow({ row }: { row: AdminRecentSearchTag }) {
  const at = databaseDate(row.lastSearchedAt);
  const known = row.countries ?? [];
  const total = Number(row.searchCount);
  const unclassified = Math.max(0, total - known.reduce((sum, item) => sum + Number(item.searchCount), 0));
  return <li className={styles.recentRow}>
    <bdi className={styles.tag}>#{row.playerTag}</bdi>
    <strong className={styles.total}><span className={styles.hidden}>검색 횟수 </span>{count(total)}</strong>
    <span className={styles.lastSearch}>마지막 검색 {Number.isFinite(at.getTime())
      ? <time dateTime={at.toISOString()}>{dateTime.format(at)}</time> : "미확인"}</span>
    <div className={styles.countries}>
      {known.map(item => (
        <span key={item.countryCode}>{countryName(item.countryCode)} {count(Number(item.searchCount))}</span>
      ))}
      {unclassified > 0 && <span>이전 기록·미분류 {count(unclassified)}</span>}
    </div>
  </li>;
}

function countryName(code: string) {
  if (code === "ZZ" || !/^[A-Z]{2}$/.test(code)) return "국가 미확인";
  return code === "KR" ? "한국" : countries.of(code) ?? code;
}

function Automation({ requests, frequentTags, threshold }: {
  requests?: number | null;
  frequentTags: number | null;
  threshold?: number;
}) {
  const heading = useId();
  return <section className={styles.card} aria-labelledby={heading}>
    <h2 id={heading}>자동화·조회 패턴</h2>
    <dl className={styles.metrics}>
      <Metric label="식별된 자동화 요청" value={count(requests, "건")} />
      <Metric label={threshold === undefined ? "시간당 다빈도 태그" : "한 시간에 " + number.format(threshold) + "회 이상 조회된 태그"}
        value={count(frequentTags, "개")} />
    </dl>
    <p className={styles.note}>식별된 자동화 요청은 일반 검색과 별도로 집계하며, 이용 통계 이벤트 요청도 포함합니다.</p>
    <p className={styles.note}>다빈도 태그는 검토용입니다. 인기 선수나 공유 링크에서도 발생할 수 있으므로 일반 검색 합계를 그대로 표시합니다.</p>
  </section>;
}
