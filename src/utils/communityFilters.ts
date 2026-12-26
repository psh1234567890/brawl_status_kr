import { CommunityError } from "./community";

export const categories = ["free", "question", "guide", "show", "team"] as const;
export type Category = (typeof categories)[number];

function option<T extends string>(choices: readonly T[], value: unknown): T {
  if (value === undefined) return choices[0];
  const match = choices.find(item => item === value);
  if (!match) throw new CommunityError(400, "INVALID_BODY");
  return match;
}

export function postCategory(value: unknown) {
  return option(categories, value);
}

export function listingFilters(params: URLSearchParams) {
  const field = option(["title","body","author"] as const, params.get("field") ?? undefined);
  const query = (params.get("query") ?? "").trim().normalize(field === "author" ? "NFC" : "NFKC");
  if (query.length > 80 || /[\p{Cc}\p{Cf}]/u.test(query)) throw new CommunityError(400, "INVALID_BODY");
  return {
    category: option(["all", "popular", ...categories] as const, params.get("category") ?? undefined),
    field,
    sort: option(["latest","byComments","recommended"] as const, params.get("sort") ?? undefined),
    query,
  };
}
