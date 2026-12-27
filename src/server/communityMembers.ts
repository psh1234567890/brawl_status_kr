import "server-only";
import { randomBytes } from "node:crypto";
import { db } from "../db";
import { CommunityError, isCommunityId, redactCommunityText } from "../utils/community";
import { checkPublicText, guestName } from "../utils/communitySafety";
import { isValidPlayerTag, normalizePlayerTag } from "../utils/playerTag";
import { brawlerCatalog } from "./detailCatalog";
import { visibleAuthor } from "./communityVisibility";

function invalid(): never { throw new CommunityError(400, "INVALID_BODY"); }
export function memberId(value: unknown) {
  if (typeof value !== "string" || !isCommunityId(value)) invalid();
  return value;
}
function fields(value: unknown, keys: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value,key))) invalid();
  return value as Record<string, unknown>;
}

export function parseProfile(body: Record<string, unknown>) {
  const { revision } = body;
  const { nickname, bio, avatarId, favoriteBrawlerId, playerTag } = fields(body.draft,
    ["nickname","bio","avatarId","favoriteBrawlerId","playerTag"]);
  const visibility = fields(body.visibility,["avatar","bio","favoriteBrawler","playerTag"]);
  if (Object.values(visibility).some(v => typeof v !== "boolean") ||
      typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0 || revision > 2147483646 ||
      typeof nickname !== "string" || typeof bio !== "string" || typeof playerTag !== "string" ||
      (favoriteBrawlerId !== null && (typeof favoriteBrawlerId !== "number" || !Number.isSafeInteger(favoriteBrawlerId) ||
        favoriteBrawlerId < 1 || favoriteBrawlerId > 2147483647))) invalid();
  const name = nickname.normalize("NFKC").trim().replace(/ +/g," ");
  const about = bio.trim().normalize("NFC");
  if (!name || [...name].length > 12 || [...about].length > 160 || /[\p{Cc}\p{Cf}]/u.test(name + about) ||
      redactCommunityText(about) !== about || (playerTag.trim() && !isValidPlayerTag(playerTag))) invalid();
  try {
    guestName(name.replaceAll(" ",""));
    checkPublicText(about);
  } catch { invalid(); }
  return { revision, name, about, avatar: avatarId === null ? null : memberId(avatarId),
    favoriteBrawlerId, tag: normalizePlayerTag(playerTag) || null, visibility };
}

export async function publicProfile(publicId: string, viewer?: string) {
  const {rows:[row]} = await db.$client.query(`SELECT a.public_id, coalesce(a.nickname,a.alias) AS nickname,
    CASE WHEN a.show_bio THEN a.bio END AS bio,
    CASE WHEN a.show_tag THEN a.player_tag END AS tag,
    CASE WHEN a.show_brawler THEN a.favorite_brawler_id END AS favorite,
    i.id AS avatar FROM public.community_profiles a
    LEFT JOIN public.community_images i ON a.show_avatar AND i.owner_id=a.user_id AND i.is_avatar
    WHERE a.public_id=$1${visibleAuthor("$2","a.user_id")}`,[memberId(publicId),viewer ?? null]);
  if (!row) throw new CommunityError(404,"NOT_FOUND");
  return { publicId:row.public_id, nickname:row.nickname, ...(row.bio && {bio:row.bio}),
    ...(row.avatar && {avatarId:row.avatar}), ...(row.favorite && {favoriteBrawlerId:row.favorite}),
    ...(row.tag && {playerTag:"#"+row.tag}) };
}

export async function ownProfile(userId: string) {
  const {rows:[r]} = await db.$client.query(`SELECT a.public_id,a.nickname,a.bio,a.player_tag,a.favorite_brawler_id,
    a.show_avatar,a.show_bio,a.show_brawler,a.show_tag,a.profile_revision,i.id AS avatar
    FROM public.community_profiles a LEFT JOIN public.community_images i ON i.owner_id=a.user_id AND i.is_avatar
    WHERE a.user_id=$1`,[userId]);
  return { publicId:r?.public_id ?? null, revision:r?.profile_revision ?? 0,
    draft:{nickname:r?.nickname ?? "",bio:r?.bio ?? "",avatarId:r?.avatar ?? null,
      favoriteBrawlerId:r?.favorite_brawler_id ?? null,playerTag:r?.player_tag ? "#"+r.player_tag : ""},
    visibility:{avatar:!!r?.show_avatar,bio:!!r?.show_bio,favoriteBrawler:!!r?.show_brawler,playerTag:!!r?.show_tag} };
}

const ensureProfile = `INSERT INTO public.community_profiles(user_id,alias,rules_version,accepted_at)
  VALUES ($1,$2,NULL,NULL) ON CONFLICT (user_id) DO NOTHING`;
const alias = () => "Loop-" + randomBytes(6).toString("hex").toUpperCase();

export async function saveProfile(userId: string, input: ReturnType<typeof parseProfile>) {
  const {revision,name,about,avatar,favoriteBrawlerId,tag,visibility:v} = input;
  if (favoriteBrawlerId && !(await brawlerCatalog.read()).byId.has(String(favoriteBrawlerId))) invalid();
  const client = await db.$client.connect();
  try {
    await client.query("BEGIN");
    await client.query(ensureProfile,[userId,alias()]);
    const updated = await client.query(`UPDATE public.community_profiles SET nickname=$3,bio=$4,
      favorite_brawler_id=$5,player_tag=$6,show_avatar=$7,show_bio=$8,show_brawler=$9,show_tag=$10,
      profile_revision=profile_revision+1 WHERE user_id=$1 AND profile_revision=$2 RETURNING public_id`,
      [userId,revision,name,about,favoriteBrawlerId,tag,!!avatar && v.avatar,!!about && v.bio,
        !!favoriteBrawlerId && v.favoriteBrawler,!!tag && v.playerTag]);
    if (!updated.rowCount) throw new CommunityError(409,"REVISION_CONFLICT");
    // The profile update serializes replacements. Rollback preserves the previous avatar on failure.
    await client.query("DELETE FROM public.community_images WHERE owner_id=$1 AND is_avatar AND id IS DISTINCT FROM $2::uuid",[userId,avatar]);
    if (avatar) {
      const bound = await client.query(`UPDATE public.community_images SET is_avatar=true WHERE id=$1 AND owner_id=$2
        AND ready AND post_id IS NULL AND comment_id IS NULL AND width<=256 AND height<=256 AND byte_size<=262144
        AND (is_avatar OR created_at > now()-interval '24 hours')`,[avatar,userId]);
      if (!bound.rowCount) invalid();
    }
    await client.query("COMMIT");
    return { revision:revision+1, publicId:updated.rows[0].public_id };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((error as {code?: string}).code === "23505") invalid();
    throw error;
  } finally { client.release(); }
}

export async function setBlock(userId: string, body: Record<string, unknown>) {
  if (typeof body.blocked !== "boolean") invalid();
  const id = memberId(body.publicId);
  const target = await db.$client.query("SELECT user_id FROM public.community_profiles WHERE public_id=$1 AND user_id<>$2",[id,userId]);
  if (!target.rowCount) throw new CommunityError(404,"NOT_FOUND");
  await db.$client.query(body.blocked
    ? "INSERT INTO public.community_blocks(user_id,blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING"
    : "DELETE FROM public.community_blocks WHERE user_id=$1 AND blocked_id=$2",[userId,target.rows[0].user_id]);
  return { blocked:body.blocked };
}

export async function setPreferences(userId: string, body: Record<string, unknown>) {
  const { reply,notice } = body;
  if (typeof reply !== "boolean" || typeof notice !== "boolean") invalid();
  // Re-enabling a category starts from now. Re-saving an enabled one retains its history.
  await db.$client.query(`INSERT INTO public.community_profiles AS a(user_id,alias,rules_version,accepted_at,reply_since,notice_since)
    VALUES ($1,$2,NULL,NULL,CASE WHEN $3 THEN now() END,CASE WHEN $4 THEN now() END)
    ON CONFLICT (user_id) DO UPDATE SET reply_since=CASE WHEN $3 THEN coalesce(a.reply_since,now()) END,
      notice_since=CASE WHEN $4 THEN coalesce(a.notice_since,now()) END`,[userId,alias(),reply,notice]);
  return { reply,notice };
}
