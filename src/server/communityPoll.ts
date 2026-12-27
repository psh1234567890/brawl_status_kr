import "server-only";
import { db } from "../db";
import { CommunityError, isCommunityId, redactCommunityText } from "../utils/community";
import type { PollDraft, PollResult } from "../utils/communityParticipation";
import { checkPublicText } from "../utils/communitySafety";
import { visibleAuthor } from "./communityVisibility";

export const participationEnabled = () => process.env.COMMUNITY_PARTICIPATION_ENABLED === "1";
export function invalid(): never { throw new CommunityError(400, "INVALID_BODY"); }

export function fields(value: unknown, keys: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !keys.includes(key))) invalid();
  return value as Record<string, unknown>;
}

export function parsePoll(value: unknown, imageIds: string[], now = Date.now()): PollDraft | undefined {
  if (value === undefined) return;
  if (!participationEnabled()) throw new CommunityError(403, "FORBIDDEN");
  const { options, maxChoices, endsAt } = fields(value, ["options", "maxChoices", "endsAt"]);
  if (!Array.isArray(options) || options.length < 2 || options.length > 6 ||
      typeof maxChoices !== "number" || !Number.isInteger(maxChoices) || maxChoices < 1 || maxChoices > options.length ||
      typeof endsAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(endsAt)) invalid();
  const end = Date.parse(endsAt);
  if (!Number.isFinite(end) || new Date(end).toISOString() !== endsAt || end <= now || end - now > 30 * 86400000) invalid();
  const labels = new Set<string>();
  const images = new Set<string>();
  const choices = options.map(option => {
    const { label, imageId } = fields(option, ["label", "imageId"]);
    if (typeof label !== "string" || /[\p{Cc}\p{Cf}]/u.test(label)) invalid();
    const text = label.trim().normalize("NFKC").replace(/\s+/gu, " ");
    const key = text.toLowerCase();
    if (!text || [...text].length > 60 || labels.has(key) || redactCommunityText(text) !== text) invalid();
    labels.add(key);
    if (imageId === undefined) return { label: text };
    if (typeof imageId !== "string" || !isCommunityId(imageId) || images.has(imageId.toLowerCase()) ||
        !imageIds.includes(imageId)) invalid();
    images.add(imageId.toLowerCase());
    return { label: text, imageId: imageId.toLowerCase() };
  });
  if (images.size && images.size !== choices.length) invalid();
  checkPublicText(...labels);
  return { options: choices, maxChoices, endsAt };
}

export function ballot(selected: unknown, poll: PollDraft) {
  if (!Array.isArray(selected) || !selected.length || selected.length > poll.maxChoices) invalid();
  let mask = 0;
  for (const index of selected) {
    if (!Number.isInteger(index) || index < 0 || index >= poll.options.length || (mask & (1 << index))) invalid();
    mask |= 1 << index;
  }
  return mask;
}

function indexes(poll: PollDraft, mask: number) {
  return poll.options.flatMap((_, i) => mask & (1 << i) ? [i] : []);
}

// Six fixed counters, no per-voter payload and no ballot query on ordinary posts.
export const pollFields = `p.poll, CASE WHEN p.poll IS NOT NULL AND p.status='published' THEN
  (SELECT json_build_object('participants', count(*), 'mine', max(v.choices) FILTER (WHERE v.user_id=$2::uuid),
    'counts', ARRAY[${[1,2,4,8,16,32].map(bit => "count(*) FILTER (WHERE (v.choices & " + bit + ") <> 0)").join(",")}])
   FROM public.community_ballots v WHERE v.post_id=p.id) END AS tally`;
export type PollColumns = {
  poll?: PollDraft;
  tally?: { participants: number; counts: number[]; mine: number | null };
};

export function pollView({ poll, tally }: PollColumns): PollResult | undefined {
  if (!poll || !tally) return;
  return { ...poll, closed: Date.parse(poll.endsAt) <= Date.now(), participants: tally.participants,
    counts: tally.counts.slice(0, poll.options.length), selected: indexes(poll, tally.mine ?? 0) };
}

export async function vote(userId: string, postId: string, selected: unknown) {
  if (!isCommunityId(postId)) throw new CommunityError(404, "NOT_FOUND");
  const client = await db.$client.connect();
  try {
    await client.query("BEGIN");
    // Shared locks admit concurrent voters, but serialize with withdrawal and moderation.
    const { rows } = await client.query<{ poll: PollDraft }>(`
      SELECT p.poll FROM public.community_posts p
      WHERE p.id=$1 AND p.status='published' AND p.poll IS NOT NULL
      ${visibleAuthor("$2", "p.author_id", true)} FOR SHARE OF p`,
      process.env.COMMUNITY_MEMBERS_ENABLED === "1" ? [postId, userId] : [postId]);
    if (!rows.length) throw new CommunityError(404, "NOT_FOUND");
    const { poll } = rows[0];
    const mask = ballot(selected, poll);
    const saved = await client.query(`
      INSERT INTO public.community_ballots(post_id,user_id,choices)
      SELECT $1,$2,$3 WHERE clock_timestamp() < $4::timestamptz
      ON CONFLICT DO NOTHING`, [postId, userId, mask, poll.endsAt]);
    if (!saved.rowCount) {
      const previous = await client.query("SELECT choices FROM public.community_ballots WHERE post_id=$1 AND user_id=$2",
        [postId,userId]);
      if (!previous.rowCount) throw new CommunityError(409, "POLL_CLOSED");
      if (previous.rows[0].choices !== mask) throw new CommunityError(409, "ALREADY_VOTED");
    }
    await client.query("COMMIT");
    return { selected: indexes(poll, mask) };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
