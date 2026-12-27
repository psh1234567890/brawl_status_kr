import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { db } from "../db";
import { getCommunityMessages } from "../i18n/communityMessages";
import { hreflangByLocale, localeAlternates, localizedHref, numberLocales, type Locale } from "../i18n/config";
import { isCommunityId, redactCommunityText } from "../utils/community";
import { checkPublicText } from "../utils/communitySafety";

type Candidate = {id:string; locale:Locale; title:string; body:string};
const site = "https://www.brawl-o1.site";
export const indexingEnabled = () => process.env.COMMUNITY_PUBLIC_INDEXING === "1"
  && process.env.NEXT_PUBLIC_BRAWLOOP_STAGING !== "1";

// Only an explicit moderator publication sets reviewed_at. A guest edit resets it.
// Bound the work per request and avoid fetching any identity, replies or attachments.
const candidates = `SELECT id,locale,title,body FROM public.community_posts
  WHERE status='published' AND reviewed_at IS NOT NULL AND report_flags=0
    AND char_length(body) BETWEEN 40 AND 4000 AND char_length(title) BETWEEN 4 AND 100`;

export function searchPreview(row: Candidate) {
  const text = (row.title+" "+row.body).normalize("NFKC");
  if (redactCommunityText(text)!==text || /[\p{Cf}<>]|#[a-z0-9]{3,}|(.)\1{7,}/iu.test(text)) return null;
  try { checkPublicText(text); } catch { return null; }
  const body = row.body.trim().replace(/\s+/g," ");
  const title = row.title.trim().replace(/\s+/g," ");
  if ([...body].length<40 || [...title].length<4 || new Set(body.toLowerCase()).size<10) return null;
  return { title, description:[...body].slice(0,160).join(""), locale:row.locale,
    url:site+localizedHref(row.locale,"/community/"+row.id) };
}

export async function communitySitemap() {
  const result = await db.$client.query<Candidate>(candidates+" ORDER BY reviewed_at DESC,id DESC LIMIT 500");
  return result.rows.map(searchPreview).flatMap(item=>item ? [item.url] : []);
}

// Per-render deduplication only. Do not keep a revoked projection across requests.
export const postPreview = cache(async (id:string) => {
  if (!indexingEnabled() || !isCommunityId(id)) return null;
  const request = await headers();
  // A personalized thread can be blocked. Leave its rendering to the authorized API.
  if (/(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(request.get("cookie") ?? "")) return null;
  try {
    const {rows} = await db.$client.query<Candidate>(candidates+" AND id=$1",[id]);
    return rows[0] ? searchPreview(rows[0]) : null;
  } catch { return null; }
});

export function communityMetadata(locale:Locale, kind:"board"|"write"|"post",
  preview?:Awaited<ReturnType<typeof postPreview>>):Metadata {
  const copy = getCommunityMessages(locale);
  const source = preview?.locale ?? locale;
  const url = preview?.url ?? site+localizedHref(locale,kind==="write" ? "/community/new" : "/community");
  const index = !!preview && source===locale && indexingEnabled();
  const title = preview?.title ?? (kind==="write" ? copy.write : copy.title);
  const description = preview?.description ?? copy.description;
  const socialTitle = title+" | Brawloop";
  // A translated interface does not translate a user's post.
  const alternates = preview ? {canonical:url,languages:{[hreflangByLocale[source]]:url}}
    : kind==="board" ? {canonical:url,languages:localeAlternates("/community")}
    : null;
  return { title, description, alternates,
    robots:{index,follow:false, "max-snippet":index ? 160 : 0},
    openGraph:{title:socialTitle,description,siteName:"Brawloop",url,type:preview ? "article":"website",
      locale:numberLocales[source].replace("-","_"),images:[{url:site+"/favicon.png",width:96,height:96,alt:"Brawloop"}]},
    twitter:{card:"summary",title:socialTitle,description,images:[site+"/favicon.png"]} };
}
