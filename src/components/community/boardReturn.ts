import type { CommunityListingFilters } from "./CommunityListing";
import type { Locale } from "../../i18n/config";

// The history entry only carries a random key. Keep at most one search in this tab's JS heap.
type Position = { key: string; locale: Locale; scope: number; filters: CommunityListingFilters; y: number };
let saved: Position | undefined;

export function rememberBoard(locale: Locale, scope: number, filters: CommunityListingFilters) {
  if (!window.crypto?.randomUUID) return;
  const key = window.crypto.randomUUID();
  window.history.replaceState({ ...window.history.state, brawloopBoard: key }, "");
  saved = { key, locale, scope, filters, y: window.scrollY };
}

export function boardReturn(locale: Locale, scope: number, ranking: boolean, canBookmark: boolean) {
  if (!saved || typeof window === "undefined" || window.history.state?.brawloopBoard !== saved.key ||
    saved.locale !== locale || saved.scope !== scope) return;
  const { category, sort, bookmarks } = saved.filters;
  if ((!ranking && (category === "popular" || sort === "recommended")) ||
    (bookmarks && (!ranking || !canBookmark))) return;
  return saved;
}

export function forgetBoard() {
  saved = undefined;
}
