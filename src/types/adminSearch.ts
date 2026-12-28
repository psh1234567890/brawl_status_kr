/** Private /api/admin/usage. Counts describe observed requests, never unique people. */
export type RankedSearchTag = { playerTag: string; searchCount: number; peakHourlyCount: number };
export type SearchPeriod = {
  startDay: string;
  endDay: string;
  status: "matched" | "mismatch" | "unavailable";
  requests: number | null;
  successes: number | null;
  failures: number | null;
  observedTagSearches: number;
  distinctTags: number | null;
  repeatSuccesses: number | null;
  highFrequencyTags: number | null;
  topTags: RankedSearchTag[] | null;
};

export type SearchReport = {
  timeZone: "Asia/Seoul";
  recentLimit: number;
  rankingLimit: number;
  highFrequencyPerHour: number;
  today: SearchPeriod;
  last7Days: SearchPeriod;
};
