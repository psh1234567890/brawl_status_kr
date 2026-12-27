import "server-only";

// Only interpolate server-owned SQL expressions. A block hides content for the
// viewer, but doesn't turn a published post into a private one.
export function visibleAuthor(viewer: string, author: string, mutual = false) {
  if (process.env.COMMUNITY_MEMBERS_ENABLED !== "1") return "";
  const reverse = mutual ? ` OR (b.user_id=${author} AND b.blocked_id=${viewer})` : "";
  return ` AND NOT EXISTS (SELECT FROM public.community_blocks b WHERE
    (b.user_id=${viewer} AND b.blocked_id=${author})${reverse})`;
}

export function memberAlias(guest: string) {
  return process.env.COMMUNITY_MEMBERS_ENABLED === "1"
    ? `coalesce(a.nickname,a.alias,${guest})` : `coalesce(a.alias,${guest})`;
}
