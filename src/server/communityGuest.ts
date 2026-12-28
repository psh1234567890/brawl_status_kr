import "server-only";
import { catalogInsert, parseCatalogLink } from "./communityCatalog";
import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { db } from "../db";
import { CommunityError, isCommunityId, validateCommunityComment, validateCommunityPost } from "../utils/community";
import { postCategory } from "../utils/communityFilters";
import { checkPublicText, guestName, reportReasons } from "../utils/communitySafety";
import { lockCommentParent } from "./community";
import { hashAccountRateLimitSubject } from "./accountRateLimit";
import { assertAllowedKeys } from "./account";

type Input = Record<string, unknown>;
function idOf(value: unknown) {
  if (typeof value !== "string" || !isCommunityId(value)) throw new CommunityError(400, "INVALID_BODY");
  return value.toLowerCase();
}

function tableFor(kind: unknown) {
  if (kind === "post") return "community_posts";
  if (kind === "comment") return "community_comments";
  throw new CommunityError(400, "INVALID_BODY");
}

export function parseGuestInput(body: Input, method: string) {
  const table = tableFor(body.kind);
  const post = table === "community_posts";
  const creating = method === "POST";
  const removing = method === "DELETE";
  assertAllowedKeys(body, ["kind", "password",
    ...(creating ? ["alias", ...(post ? ["locale", "category", "catalog"] : ["postId", "replyTo"])] : ["id","revision"]),
    ...(removing ? [] : ["acceptRules","body", ...(post ? ["title"] : [])])]);
  const password = body.password;
  if (typeof password !== "string" || password.trim().length < 8 || password.length > 64 || password.includes("\0")) {
    throw new CommunityError(400, "INVALID_PASSWORD");
  }
  const id = creating ? randomUUID() : idOf(body.id);
  if (!creating && (!Number.isSafeInteger(body.revision) || Number(body.revision) < 0)) throw new CommunityError(400, "INVALID_BODY");
  const postId = post ? id : creating ? idOf(body.postId) : undefined;
  const base = { id, table, password, post, postId, revision: body.revision };
  if (removing) return { ...base, action: "withdraw" as const };
  const content = post ? validateCommunityPost({ ...body, locale: creating ? body.locale : "ko" })
    : validateCommunityComment({ ...body, kind: "opinion" });
  const title = "title" in content ? content.title : "";
  if (title.length > 100 || title.includes("\n")) throw new CommunityError(400, "INVALID_TITLE");
  if (content.body.length > (post ? 4000 : 1000)) throw new CommunityError(400, post ? "INVALID_POST_BODY" : "INVALID_COMMENT_BODY");
  checkPublicText(title, content.body);
  if (!creating) return { ...base, action: "edit" as const, title, body: content.body };
  return { ...base, action: "create" as const, alias: guestName(body.alias), title, body: content.body,
    category: postCategory(body.category), catalog: parseCatalogLink(body.catalog), locale: body.locale, replyTo: body.replyTo === undefined ? undefined : idOf(body.replyTo) };
}

type Mutation = ReturnType<typeof parseGuestInput>;
let hashing = 0;
async function withHashBudget<T>(job: () => Promise<T>) {
  if (hashing >= 2) throw new CommunityError(503, "COMMUNITY_UNAVAILABLE");
  hashing++;
  try { return await job(); } finally { hashing--; }
}

export async function mutateGuest(input: Mutation, browserId: string) {
  const { id, postId, table, password } = input;
  if (input.action === "create") {
    // The identifier is scoped to this thread and never grants write permission.
    const suffix = hashAccountRateLimitSubject("community-thread:" + postId, browserId).slice(0, 8);
    const alias = input.alias + " #" + suffix;
    const link = await catalogInsert(input.catalog, 8);
    const hash = await withHashBudget(() => hashPassword(password));
    if (input.post) {
      await db.$client.query(`INSERT INTO public.community_posts
        (id, guest_alias, guest_hash, locale, category, title, body, evidence_urls, status${link.columns})
        VALUES ($1,$2,$3,$4,$5,$6,$7,'[]','published'${link.placeholders})`, [id, alias, hash, input.locale, input.category, input.title, input.body, ...link.values]);
    } else {
      const client = await db.$client.connect();
      try {
        await client.query("BEGIN");
        await lockCommentParent(client, postId!, input.replyTo);
        await client.query(`INSERT INTO public.community_comments
          (id, guest_alias, guest_hash, post_id, reply_to, kind, body, evidence_urls, status)
          VALUES ($1,$2,$3,$4,$5,'opinion',$6,'[]','published')`, [id, alias, hash, postId, input.replyTo ?? null, input.body]);
        await client.query("COMMIT");
      } catch (error) { await client.query("ROLLBACK").catch(() => undefined); throw error; }
      finally { client.release(); }
    }
    return { id, status: "published" };
  }

  const { rows } = await db.$client.query(`SELECT guest_hash FROM public.${table}
    WHERE id = $1 AND author_id IS NULL AND status = 'published'`, [id]);
  if (!rows.length || !await withHashBudget(() => verifyPassword({ hash: rows[0].guest_hash, password }))) {
    throw new CommunityError(404, "NOT_FOUND");
  }
  const edit = input.action === "edit";
  const change = edit ? "body = $3" + (input.post ? ", title = $4, pinned = false, pinned_at = NULL, reviewed_at = NULL" : "") : "status = 'withdrawn'";
  const params = [id, input.revision, ...(edit ? [input.body, ...(input.post ? [input.title] : [])] : [])];
  const updated = await db.$client.query(`UPDATE public.${table} SET ${change}, review_revision = review_revision + 1
    WHERE id = $1 AND review_revision = $2 AND author_id IS NULL AND status = 'published'
    ${edit && !input.post ? "AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id AND p.status = 'published')" : ""}
    RETURNING status`, params);
  if (!updated.rowCount) throw new CommunityError(409, "REVIEW_CONFLICT");
  return { status: updated.rows[0].status };
}

export async function reportContent(body: Input) {
  assertAllowedKeys(body, ["kind","id","reason"]);
  const table = tableFor(body.kind);
  if (typeof body.reason !== "string" || !Object.hasOwn(reportReasons, body.reason)) throw new CommunityError(400, "INVALID_BODY");
  const flag = reportReasons[body.reason as keyof typeof reportReasons];
  const visible = body.kind === "comment"
    ? "AND EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id AND p.status = 'published')" : "";
  // A second report for the same reason has the same receipt, without another row version.
  const result = await db.$client.query(`WITH changed AS (
    UPDATE public.${table} SET report_flags = report_flags | $2::smallint
    WHERE id = $1 AND status = 'published' AND (report_flags & $2::smallint) = 0
    ${visible}
    RETURNING 1
  ) SELECT 1 FROM changed UNION ALL
    SELECT 1 FROM public.${table} WHERE id = $1 AND status = 'published'
    ${visible}
    LIMIT 1`, [idOf(body.id), flag]);
  if (!result.rowCount) throw new CommunityError(404, "NOT_FOUND");
  return { status: "received" };
}
