export type GrowthPeriod = "day" | "week" | "month";
export type ActivityBadge = "guide" | "admin";
export type ActivityTitle = "rookie" | "regular" | "mentor";
export type ActivityAchievement = "first" | "sevenDays" | "guide";
export type CommunityProgress = {
  activeDays: number;
  points: number;
  level: number;
  nextLevel: number;
  title: ActivityTitle;
  achievements: ActivityAchievement[];
  badges: ActivityBadge[];
};
export type GrowthStats = {
  games: number;
  wins: number;
  defeats: number;
  draws: number;
  unknown: number;
  winRate: number | null;
  trophyChange: number | null;
  missingTrophies: number;
};
export type GrowthBucket = GrowthStats & { start: string; end: string };
export type GrowthGroup = GrowthStats & { name: string; rank: number | null };
export type GrowthReport = {
  period: GrowthPeriod;
  timeZone: "Asia/Seoul";
  minimum: number;
  progress: CommunityProgress;
  battles: null | {
    buckets: GrowthBucket[];
    recent: GrowthBucket;
    previous: GrowthBucket;
    deltaPoints: number | null;
    brawlers: GrowthGroup[];
    modes: GrowthGroup[];
  };
};
