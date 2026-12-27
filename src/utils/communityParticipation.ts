export type PollOption = { label: string; imageId?: string };
export type PollDraft = { options: PollOption[]; maxChoices: number; endsAt: string };
export type PollResult = PollDraft & {
  closed: boolean;
  participants: number;
  counts: number[];
  selected: number[];
};
export type RatingScope = { season: number; patch: number; modeId: number };
export type CommunityRating = {
  brawlerId: number;
  gearId: number;
  stars: number;
  balance?: -1 | 0 | 1;
};
export const tierNames = ["S", "A", "B", "C", "D"] as const;
export type Tier = typeof tierNames[number];
export type TierRows = Record<Tier, number[]>;
export type RatingSummary = {
  brawlerId: number;
  gearId: number;
  participants: number;
  average: number | null;
  tier: Tier | null;
  balance: { weak: number; fair: number; strong: number } | null;
};
export type RatingsResult = {
  source: "community";
  scope: RatingScope;
  current: boolean;
  minimum: number;
  items: RatingSummary[];
  mine: CommunityRating[];
};
export type TierList = { scope: RatingScope; rows: TierRows };
export type MyTierList = TierList & { revision: number; shareId: string | null };
