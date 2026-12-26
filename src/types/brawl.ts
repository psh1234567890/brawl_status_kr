export type BattleOutcome = "victory" | "defeat" | "draw";

export interface BrawlAbility {
  id: number;
  name: string;
}

export interface BrawlGear {
  id: number;
  name: string;
}

export interface BrawlerSkin {
  id: number;
  name: string;
}

export interface PlayerOwnedSkin {
  id?: number;
  name: string;
  brawlerName: string;
  source: "official" | "brawlace";
}

export interface Brawler {
  id: number;
  name: string;
  power: number;
  trophies: number;
  highestTrophies: number;
  gadgets?: BrawlAbility[];
  starPowers?: BrawlAbility[];
  hyperCharges?: BrawlAbility[];
  gears?: BrawlGear[];
  skin?: BrawlerSkin;
  skins?: BrawlerSkin[];
  buffies?: {
    gadget?: boolean;
    starPower?: boolean;
    hyperCharge?: boolean;
  };
}

export interface BattleBrawler {
  id?: number;
  name?: string;
  power?: number;
  trophies?: number;
}

export interface BattlePlayer {
  tag: string;
  name?: string;
  brawler?: BattleBrawler;
  brawlers?: BattleBrawler[];
}

export interface BattleLogItem {
  battleTime: string;
  event: {
    id?: number;
    mode?: string;
    map?: string;
  };
  battle: {
    result?: string;
    rank?: number;
    trophyChange?: number;
    duration?: number;
    type?: string;
    teams?: BattlePlayer[][];
    players?: BattlePlayer[];
    starPlayer?: BattlePlayer;
  };
}

export interface BattleLogResponse {
  items: BattleLogItem[];
  dataFreshness?: PublicDataFreshness;
  storageStatus?: "saved" | "unavailable" | "skipped-stale";
}

export interface PublicDataFreshness {
  status: "live" | "cached" | "stale";
  fetchedAt: string;
}

export interface PlayerData {
  dataFreshness?: PublicDataFreshness;
  tag: string;
  name: string;
  nameColor?: string;
  icon?: { id: number };
  club?: { tag?: string; name: string };
  trophies: number;
  highestTrophies: number;
  expLevel: number;
  "3vs3Victories": number;
  soloVictories: number;
  duoVictories: number;
  highestAllTimeRankedRankName?: string;
  highestAllTimeRankedElo?: number;
  rankedRankName?: string;
  rankedElo?: number;
  bestRoboRumbleTime?: number;
  bestTimeAsBigBrawler?: number;
  isQualifiedFromChampionshipChallenge?: boolean;
  brawlers: Brawler[];
}

export interface BrawlerStat {
  name: string;
  plays: number;
  wins: number;
  winRate: number;
}

export interface PlayerDbStats {
  totalGames: number;
  brawlers: BrawlerStat[];
}

export interface PlayerHistoryBucket {
  name: string;
  plays: number;
  wins: number;
  winRate: number;
  trophyDelta: number;
}

export interface PlayerHistoryDay {
  day: string;
  plays: number;
  wins: number;
  defeats: number;
  draws: number;
  trophyDelta: number;
}

export interface PlayerHistoryResponse {
  totalTrackedGames: number;
  trackedDays: number;
  totalTrophyDelta: number;
  daily: PlayerHistoryDay[];
  topModes: PlayerHistoryBucket[];
  topMaps: PlayerHistoryBucket[];
}

export interface PlayerSearchSummary {
  stats: PlayerDbStats;
  history: PlayerHistoryResponse;
}

export interface PlayerSkinInventoryResponse {
  tag: string;
  source: "official" | "brawlace" | "mixed";
  coverage: "equipped" | "owned";
  supplementalStatus: "disabled" | "ready" | "stale" | "unavailable";
  supplementalCachedAt?: string;
  skins: PlayerOwnedSkin[];
  byBrawler: Record<string, PlayerOwnedSkin[]>;
}

export type PlayerSkinInventoryStatus = "idle" | "loading" | "ready" | "error";

export interface ClubMember {
  tag: string;
  name: string;
  nameColor?: string;
  role: string;
  trophies: number;
  icon?: { id: number };
}

export interface ClubData {
  tag: string;
  name: string;
  description?: string;
  type?: string;
  badgeId?: number;
  requiredTrophies?: number;
  trophies: number;
  members?: ClubMember[];
}

export interface ClubSearchResponse {
  club: ClubData;
  members: ClubMember[];
}

export interface RankingItem {
  tag?: string;
  name: string;
  nameColor?: string;
  trophies: number;
  rank: number;
  memberCount?: number;
  club?: { tag?: string; name?: string };
  icon?: { id: number };
  badgeId?: number;
}

export interface RankingsResponse {
  items: RankingItem[];
}

export interface RecentBattleSummary {
  wins: number;
  defeats: number;
  draws: number;
  total: number;
  winRate: number;
  bestMode: string;
  maxModeWins: number;
  streakCount: number;
}
