import "server-only";
import type { Locale } from "../i18n/config";
import { CommunityError } from "../utils/community";

const days = { day: 1, week: 7, month: 30 } as const;
export type Period = keyof typeof days;
export function periodOf(value: string | null): Period {
  if (value === null) return "week";
  if (!Object.hasOwn(days, value)) throw new CommunityError(400, "INVALID_BODY");
  return value as Period;
}

// Bounded by supported locales × 3 periods. Never cache content, aliases or viewer state.
const candidates = new Map<string, { ids: string[]; expires: number }>();
export function invalidateRankings(locale?: Locale) {
  if (!locale) return candidates.clear();
  for (const period of Object.keys(days)) candidates.delete(locale + ":" + period);
}

export async function rankedPosts<T extends { id: string }>(locale: Locale, period: Period,
  load: (days: number, ids?: string[]) => Promise<T[]>, personalized = false) {
  if (personalized) return load(days[period]);
  const key = locale + ":" + period;
  const cached = candidates.get(key);
  const now = Date.now();
  if (cached && cached.expires > now) {
    // Recheck publication and current votes on every read, including other instances' changes.
    const visible = await load(days[period], cached.ids);
    if (visible.length === cached.ids.length) return visible;
  }
  const posts = await load(days[period]);
  if (posts.length) candidates.set(key, { ids: posts.map(post => post.id), expires: now + 30_000 });
  else candidates.delete(key);
  return posts;
}
