"use client";

import dynamic from "next/dynamic";
import Link from "../AppLink";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode, type FormEvent } from "react";
import CommunityFormActions from "./CommunityFormActions";
import { boardReturn, forgetBoard, rememberBoard } from "./boardReturn";
import { getAccountScope, getAccountSnapshot, useAccount } from "../../hooks/useAccount";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { formatItems } from "../../i18n/formatters";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { privacyReportLabels } from "../../i18n/privacyComplianceMessages";
import { getCommunityFormMessages } from "../../i18n/communityFormMessages";
import { communityImageError, getCommunityImageMessages } from "../../i18n/communityImageMessages";
import { CommunityPhotoPicker, EvidencePhotos } from "./CommunityPhotos";
import { isCommunityId, validateCommunityComment, validateCommunityPost, type CommunityEntry, type CommunityImage, type CommunityStatus } from "../../utils/community";
import CommunityListing, { type CommunityListingFilters, type CommunityListingPost } from "./CommunityListing";
import { categories } from "../../utils/communityFilters";
import { contactWarnings, getCommunityListingMessages, guestLabels, guestVisibility } from "../../i18n/communityListingMessages";
import type { CommunityGuestFormProps, CommunityGuestPayload } from "./CommunityGuestForm";
import type { CommunityPostViewer } from "./CommunityPostActions";
import type { CommunityReportPayload } from "./CommunityGuestActions";
import styles from "./community.module.css";

import type { CommunityPollEditorValue } from "./CommunityPollEditor";
import type { PollResult } from "../../utils/communityParticipation";

const PollEditor = dynamic(() => import("./CommunityPollEditor"));
const Poll = dynamic(() => import("./CommunityPoll"));
const ParticipationPanel = dynamic(() => import("./ParticipationPanel"));
const MemberPanel = dynamic(() => import("./MemberPanel"));
const ProfileLink = dynamic(() => import("./MemberPanel").then(module=>module.ProfileLink));
const GameCardPublished = dynamic(() => import("./GameCardPublished"));
const PostActions = dynamic(() => import("./CommunityPostActions"));
const CommentThread = dynamic(() => import("./CommunityThread"));
const GuestForm = dynamic(() => import("./CommunityGuestForm"));
const GuestActions = dynamic(() => import("./CommunityGuestActions"));

export async function communityRequest<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal, expectedUserId?: string): Promise<T> {
  const response = await fetch(url, { method, credentials: "same-origin", cache: "no-store", signal,
    ...(expectedUserId ? { headers: { "X-Expected-User-Id": expectedUserId } } : {}),
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.error === "string" ? data.error : "UNAVAILABLE");
  return data as T;
}
export function useCommunityRead<T>(url: string | null, scope: string, expectedUserId?: string) {
  const [revision, setRevision] = useState(0);
  const key = `${scope}:${expectedUserId ?? ""}:${url}:${revision}`;
  const [state, setState] = useState<{ key: string; data?: T; error?: boolean; code?: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    void communityRequest<T>(url, "GET", undefined, controller.signal, expectedUserId)
      .then(data => { if (!controller.signal.aborted) setState({ key, data }); })
      .catch(error => { if (!controller.signal.aborted) setState({ key, error: true, code: error instanceof Error ? error.message : "UNAVAILABLE" }); });
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) setRevision(value => value + 1);
    };
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restore);
    };
  }, [url, key, expectedUserId]);
  // Account changes hide the previous account's pending content immediately.
  return { data: state?.key === key ? state.data : undefined, error: state?.key === key && state.error,
    code: state?.key === key ? state.code : undefined,
    initial: revision === 0 && state === null,
    loading: url !== null && state?.key !== key, refresh: () => setRevision(value => value + 1) };
}
export function CommunityRules({ locale }: { locale: Locale }) {
  const copy = getCommunityMessages(locale);
  return <div className={styles.rules}>
    <Link className={styles.reportLink} prefetch={false} href={localizedHref(locale, "/privacy") + "#requests"}>{privacyReportLabels[locale]}</Link>
    <details><summary>{copy.rulesTitle}</summary><p>{copy.rulesBody}</p><p>{copy.publicNotice}</p><p>{copy.privacy}</p></details>
  </div>;
}
export function CommunityGate({ locale }: { locale: Locale }) {
  const copy = getCommunityMessages(locale);
  const account = useAccount();
  if (account.status === "guest" && account.communityGuestEnabled) {
    return <Link className={styles.secondary} href={localizedHref(locale, "/account")}>{copy.login}</Link>;
  }
  return <div className={styles.login}><p>{account.status === "loading" ? copy.loading : copy.loginNotice}</p>
    {account.status !== "loading" && <Link className={styles.primary} href={localizedHref(locale, "/account")}>{account.status === "account" ? copy.onboarding : copy.login}</Link>}</div>;
}
function EntryMeta({ entry, locale, badges = true }: { entry: CommunityEntry; locale: Locale; badges?: boolean }) {
  const copy = getCommunityMessages(locale);
  return <div className={styles.meta}><span>{badges && entry.authorType === "guest" && `[${guestLabels[locale]}] `}{entry.alias}</span><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(numberLocales[locale], { dateStyle: "medium", timeStyle: "short" })}</time>
    {badges && entry.status !== "published" && <span className={styles.status}>{copy[entry.status]}</span>}{entry.kind === "correction" && <strong>{copy.correction}</strong>}</div>;
}
export function EvidenceLinks({ urls, locale }: { urls: string[]; locale: Locale }) {
  const copy = getCommunityMessages(locale);
  return <div className={styles.evidence}>{urls.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer nofollow ugc">{copy.evidenceLabel} {index + 1} ({new URL(url).hostname})</a>)}</div>;
}
function errorMessage(error: unknown, locale: Locale) {
  const copy = getCommunityMessages(locale);
  const hints = getCommunityFormMessages(locale);
  const code = error instanceof Error ? error.message : "";
  if (code.endsWith("_CHARACTERS")) return hints.characters;
  if (code === "UNSAFE_CONTENT") return contactWarnings[locale];
  if (code === "INVALID_TITLE") return hints.titleHint;
  if (code === "INVALID_POST_BODY") return hints.bodyHint;
  if (code === "INVALID_COMMENT_BODY") return hints.commentHint;
  if (code === "LOGIN_REQUIRED" || code === "ACCOUNT_MISMATCH") return copy.loginNotice;
  if (code === "ONBOARDING_REQUIRED") return copy.onboarding;
  if (code === "EVIDENCE_REQUIRED" || code === "INVALID_EVIDENCE") return copy.evidenceHint;
  if (code === "RULES_REQUIRED") return copy.acceptRules;
  if (["INVALID_IMAGES", "TOO_MANY_EVIDENCE", "IMAGE_EXPIRED"].includes(code)) return communityImageError(code, locale);
  if (code === "RATE_LIMITED") return copy.postingLimit;
  return copy.error;
}
export function CommunityBoard({ locale }: { locale: Locale }) {
  const account = useAccount();
  const userId = account.status === "account" ? account.account?.id : undefined;
  return <Board participation={!!account.communityParticipationEnabled && (account.status === "guest" || account.status === "account")} key={JSON.stringify([locale,userId])} locale={locale} userId={userId} members={!!account.communityMembersEnabled}
    growth={account.communityGrowthEnabled === true && !account.deletionIntentActive}
    ranking={!!account.communityEngagementEnabled && (account.status === "guest" || account.status === "account")}
    canBookmark={!!account.account?.onboardingComplete} />;
}

function Board({ locale, userId, ranking, canBookmark, members, participation, growth }: { growth: boolean; participation: boolean; members:boolean; locale: Locale; userId?: string; ranking: boolean; canBookmark: boolean }) {
  const [back] = useState(() => boardReturn(locale, getAccountScope(), ranking, canBookmark));
  const [filters, setFilters] = useState<CommunityListingFilters>(back?.filters ?? {
    category: "all", sort: "latest", field: "title", query: "", mine: false, page: 1,
  });
  // Board remounts when the account changes. Never reuse another account's draft search.
  const scopeVersion = getAccountScope();
  const restored = useRef(false);
  if ((!ranking && (filters.category === "popular" || filters.sort === "recommended")) || (filters.bookmarks && (!canBookmark || !ranking))) {
    setFilters({ category: "all", sort: "latest", field: "title", query: "", mine: false, page: 1 });
  }
  const params = new URLSearchParams({ locale, page: String(filters.page), summary: "1",
    category: filters.category, sort: filters.sort, field: filters.field, query: filters.query });
  if (userId && filters.mine) params.set("mine", "1");
  const result = useCommunityRead<{ posts: CommunityListingPost[]; hasMore: boolean }>(
    (filters.bookmarks ? "/api/community/bookmarks?" : "/api/community/posts?") + params,
    userId ?? "public");
  useEffect(() => { forgetBoard(); }, []);
  useEffect(() => {
    if (restored.current || !back || back.filters !== filters || !result.data || back.scope !== scopeVersion) return;
    const frame = requestAnimationFrame(() => {
      restored.current = true;
      window.scrollTo({ top: back.y, behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [back, filters, result.data, scopeVersion]);
  return <section className={styles.content} onClickCapture={event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    if (!link || link.origin !== window.location.origin || link.target === "_blank") return;
    const prefix = localizedHref(locale, "/community") + "/";
    if (link.pathname.startsWith(prefix) && isCommunityId(link.pathname.slice(prefix.length))) {
      rememberBoard(locale, scopeVersion, filters);
    }
  }}>
    {(members || growth) && canBookmark && userId && <MemberPanel key={JSON.stringify([userId, members, growth])}
      members={members} growth={growth} scopeVersion={scopeVersion} userId={userId} locale={locale} refresh={result.refresh} />}
    {participation && <ParticipationPanel key={userId ?? "guest"} locale={locale} userId={userId} scopeVersion={scopeVersion} canWrite={canBookmark} />}
    <CommunityListing rankingEnabled={ranking} showBookmarks={canBookmark} key={filters.mine || filters.bookmarks ? userId : "public"} locale={locale} filters={filters} posts={result.data?.posts ?? []}
      status={result.loading ? "loading" : result.error ? "error" : "ready"}
      hasMore={!!result.data?.hasMore} canShowMine={!!userId} onChange={setFilters} onRetry={result.refresh} />
    {!userId && <CommunityGate locale={locale} />}
    <CommunityRules locale={locale} />
  </section>;
}
export function CommunityNewPost({ locale }: { locale: Locale }) {
  const account = useAccount();
  const router = useRouter();
  return <section className={styles.content}>
    {account.status === "account" && account.account?.onboardingComplete
      ? <CommunityForm key={account.account.id} locale={locale} userId={account.account.id} onSubmitted={id => { if (isCommunityId(id)) router.push(localizedHref(locale, `/community/${id}`)); }} />
      : account.status === "guest" && account.communityGuestEnabled
        ? <GuestEditor locale={locale} form={{ mode: "post" }} onCancel={() => router.replace(localizedHref(locale, "/community"))}
            onSaved={id => router.replace(localizedHref(locale, "/community/" + id))} />
        : <CommunityGate locale={locale} />}
  </section>;
}
export type CatalogFields = {
  catalog?: { mapId?: number; modeId?: string; mapTopic?: string; brawlerIds?: number[]; brawlerTopic?: string };
  onMissing?: () => void;
};

export function CommunityForm({ locale, userId, postId, replyTo, onSubmitted, catalog, onMissing, gameCard }: CatalogFields & { gameCard?: import("../../utils/communityGameCard").GameCard; locale: Locale; userId: string; postId?: string; replyTo?: string; onSubmitted: (id: string) => void }) {
  const copy = getCommunityMessages(locale);
  const hints = getCommunityFormMessages(locale);
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invalidField, setInvalidField] = useState("");
  const [images, setImages] = useState<CommunityImage[]>([]);
  const [uploading, setUploading] = useState(false);
  const participation = useAccount().communityParticipationEnabled === true && !postId;
  const [poll, setPoll] = useState<CommunityPollEditorValue>();
  const [now] = useState(() => Date.now());
  const [photoReset, setPhotoReset] = useState(0);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (busy || uploading) return;
    setError(""); setInvalidField("");
    const body = { expectedUserId: userId, body: String(data.get("body") ?? ""),
      imageIds: images.map(image => image.id), evidenceUrls: String(data.get("evidence") ?? "").split(/\r?\n/).map(value => value.trim()).filter(Boolean), acceptRules: true,
      ...(postId ? { kind: "opinion", replyTo } : { title: data.get("title"), category: data.get("category"), locale, catalog, gameCard }) };
    try {
      if (postId) validateCommunityComment(body); else validateCommunityPost(body);
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      const field = code.startsWith("INVALID_TITLE") ? "title" : code.startsWith("INVALID_POST_BODY") || code.startsWith("INVALID_COMMENT_BODY") ? "body"
        : code.includes("EVIDENCE") ? "evidence" : "body";
      setInvalidField(field); setError(errorMessage(cause, locale));
      const control = form.elements.namedItem(field);
      if (control instanceof HTMLElement) {
        const disclosure = control.closest("details");
        if (disclosure) disclosure.open = true;
        control.focus();
      }
      return;
    }
    setBusy(true);
    try {
      let draft;
      if (participation && poll?.enabled) {
        const { validatePollEditor } = await import("./CommunityPollEditor");
        const validated = validatePollEditor(poll, body.imageIds, Date.now());
        if (validated.state === "invalid") {
          const { getParticipationMessages } = await import("../../i18n/communityParticipationMessages");
          setError(getParticipationMessages(locale)[validated.reason]);
          return;
        }
        if (validated.state === "ready") draft = validated.poll;
      }
      if (getAccountSnapshot().account?.id !== userId) throw new Error("ACCOUNT_MISMATCH");
      const result = await communityRequest<{ id: string }>(postId ? `/api/community/posts/${postId}/comments` : "/api/community/posts", "POST", draft ? { ...body, poll: draft } : body);
      if (getAccountSnapshot().account?.id !== userId) return;
      if (!isCommunityId(result.id)) throw new Error("UNAVAILABLE");
      form.reset(); setImages([]); setPoll(undefined); setPhotoReset(value => value + 1); onSubmitted(result.id);
    } catch (cause) {
      if (cause instanceof Error && cause.message === "NOT_FOUND" && onMissing) onMissing();
      else setError(errorMessage(cause, locale));
    }
    finally { setBusy(false); }
  }
  const labels = getCommunityListingMessages(locale);
  const photos = <CommunityPhotoPicker key={photoReset} locale={locale} userId={userId} disabled={busy} onChange={setImages} onBusy={setUploading} />;
  const links = <label className={styles.field}>{copy.evidenceLabel}<textarea className={styles.linksInput} name="evidence" maxLength={3002} spellCheck={false} autoCapitalize="off" placeholder="https://…" aria-invalid={invalidField === "evidence"} aria-describedby={`${formId}-evidence-hint${invalidField === "evidence" ? ` ${formId}-error` : ""}`} /><small id={`${formId}-evidence-hint`}>{copy.evidenceHint}</small></label>;
  return <form className={`${styles.form} ${postId ? styles.commentForm : styles.postForm}`} noValidate onSubmit={event => void submit(event)}>
    {!postId && <label className={styles.field}>{labels.category}<select name="category" defaultValue={catalog?.mapTopic === "guide" || catalog?.brawlerTopic === "setup" ? "guide" : "free"}>
      {categories.map(value => <option key={value} value={value}>{labels[value]}</option>)}
    </select></label>}
    {!postId && <label className={styles.field}>{copy.titleLabel}<input name="title" required placeholder={hints.titleHint} aria-describedby={invalidField === "title" ? `${formId}-error` : undefined} aria-invalid={invalidField === "title"} /></label>}
    {!postId && photos}
    {participation && <PollEditor locale={locale} value={poll} scopeVersion={photoReset} now={now}
      attachments={images.map((image, index) => ({ id: image.id, name: String(index + 1) }))}
      busy={busy || uploading} onChange={setPoll} />}
    <label className={styles.field}>{postId ? copy.commentLabel : copy.bodyLabel}<textarea name="body" required placeholder={postId ? hints.commentHint : hints.bodyHint} rows={postId ? 3 : 10} aria-describedby={invalidField === "body" ? `${formId}-error` : undefined} aria-invalid={invalidField === "body"} /></label>
    <details className={styles.optionalAttachments}><summary>{postId ? copy.attachments : copy.evidenceLabel}</summary>{postId && photos}{links}</details>
    <p className={styles.agreement}>{copy.agreement}</p>
    <CommunityRules locale={locale} />
    {error && <p id={`${formId}-error`} role="alert" className={styles.error}>{error}</p>}
    <CommunityFormActions className={styles.formActions}>{!postId && !catalog && !gameCard && <Link href={localizedHref(locale, "/community")} className={styles.secondary}>{copy.back}</Link>}
      <button className={styles.primary} type="submit" disabled={busy || uploading}>{uploading ? getCommunityImageMessages(locale).uploading : busy ? copy.loading : postId ? copy.submitComment : copy.submitPost}</button></CommunityFormActions>
  </form>;
}
function WithdrawButton({ entry, kind, userId, locale, onDone }: { entry: CommunityEntry; kind: "post" | "comment"; userId: string; locale: Locale; onDone: () => void }) {
  const copy = getCommunityMessages(locale);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function withdraw() {
    setBusy(true); setError("");
    try { await communityRequest(`/api/community/${kind === "post" ? "posts" : "comments"}/${entry.id}`, "DELETE", { expectedUserId: userId }); onDone(); }
    catch (cause) { setError(errorMessage(cause, locale)); }
    finally { setBusy(false); }
  }
  return <><button className={styles.secondary} disabled={busy} onClick={() => void withdraw()}>{copy.withdraw}</button>{error && <p role="alert" className={styles.error}>{error}</p>}</>;
}
type GuestMode<T = CommunityGuestFormProps> = T extends CommunityGuestFormProps
  ? Omit<T, "locale" | "busy" | "error" | "onSubmit" | "onCancel"> : never;

export function GuestEditor({ locale, form, onSaved, onCancel, catalog, onMissing }: CatalogFields & {
  locale: Locale; form: GuestMode; onSaved: (id: string) => void; onCancel: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  async function submit(payload: CommunityGuestPayload) {
    const session = getAccountSnapshot();
    if (session.status !== "guest" || !(session.communityGuestEnabled ||
      (form.mode === "withdraw" && session.communityGuestWithdrawalEnabled))) {
      setError("ACCOUNT_MISMATCH");
      return false;
    }
    setError(null);
    const method = form.mode === "edit" ? "PATCH" : form.mode === "withdraw" ? "DELETE" : "POST";
    try {
      const result = await communityRequest<{ id?: string; status: string }>("/api/community/guest", method, catalog ? { ...payload, catalog } : payload);
      const id = "target" in form ? form.target.id : result.id;
      if (!id || !isCommunityId(id) || result.status !== (method === "DELETE" ? "withdrawn" : "published")) {
        throw new Error("COMMUNITY_UNAVAILABLE");
      }
      if (getAccountSnapshot().status === "guest") onSaved(id);
      return true;
    } catch (cause) {
      if (cause instanceof Error && cause.message === "NOT_FOUND" && onMissing) onMissing();
      else setError(cause instanceof Error ? cause.message : "COMMUNITY_UNAVAILABLE");
      return false;
    }
  }
  return <>
    <GuestForm {...form} locale={locale} busy={false} error={error} onSubmit={submit} onCancel={onCancel} />
    <Link className={styles.reportLink} prefetch={false} href={localizedHref(locale, "/privacy") + "#requests"}>{privacyReportLabels[locale]}</Link>
  </>;
}

async function reportEntry(payload: CommunityReportPayload) {
  try {
    const response = await communityRequest<{ status: "received" }>("/api/community/report", "POST", payload);
    if (response.status !== "received") throw new Error("COMMUNITY_UNAVAILABLE");
    return response;
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : "COMMUNITY_UNAVAILABLE" };
  }
}

type PostPreview = {title:string;description:string};
export function CommunityPost({ id, locale, preview }: { id: string; locale: Locale; preview?:PostPreview }) {
  const account = useAccount();
  const memberId = account.status === "account" ? account.account?.id : undefined;
  const guest = account.status === "guest" && account.communityGuestEnabled === true;
  const canWrite = !!memberId && !!account.account?.onboardingComplete;
  const canWithdraw = guest || (account.status === "guest" && account.communityGuestWithdrawalEnabled === true);
  const canReport = (account.status === "guest" || canWrite) &&
    (account.communityReportsEnabled === true || account.communityGuestEnabled === true);
  const scope = memberId ?? account.status;
  const [session, setSession] = useState({ scope, version: 0 });
  if (session.scope !== scope) setSession({ scope, version: session.version + 1 });
  return <Thread key={JSON.stringify([id, locale, scope, guest, canReport, canWithdraw])} id={id} locale={locale}
    preview={!memberId ? preview : undefined} scope={scope} viewerVersion={session.version} userId={memberId} guest={guest} canReport={canReport} canWithdraw={canWithdraw} canWrite={canWrite} />;
}

function Thread({ id, locale, scope, viewerVersion, userId, guest, canReport, canWithdraw, canWrite, preview }: {
  preview?: PostPreview;
  id: string; locale: Locale; scope: string; viewerVersion: number; userId?: string; guest: boolean; canReport: boolean; canWithdraw: boolean; canWrite: boolean;
}) {
  const copy = getCommunityMessages(locale);
  const labels = getCommunityGuestMessages(locale);
  const router = useRouter();
  const [muted, setMuted] = useState<ReadonlySet<string>>(() => new Set());
  const [editing, setEditing] = useState<{ id: string; mode: "reply" | "edit" | "withdraw" } | null>(null);
  const [commentPage, setCommentPage] = useState(1);
  const [sent, setSent] = useState(false);
  const participation = useAccount().communityParticipationEnabled;
  const result = useCommunityRead<{ poll?: PollResult; post: CommunityEntry; comments: CommunityEntry[]; hasMoreComments: boolean;
    engagement?: { viewer: CommunityPostViewer; recommendationCount: number } }>(
    `/api/community/posts/${id}?commentPage=${commentPage}`, scope, participation ? userId : undefined);
  const post = result.data?.post;
  const engagement = result.data?.engagement;
  const grouped = !!engagement && post?.status === "published";
  const comments = result.data?.comments ?? [];
  const threadKey = (entry: CommunityEntry) => entry.alias.match(/#[a-f0-9]{8}$/)?.[0] ?? entry.alias;
  async function changeAction<T>(values: { recommended: boolean } | { bookmarked: boolean }): Promise<T | { error: string }> {
    if (!userId || getAccountSnapshot().account?.id !== userId) return { error: "ACCOUNT_MISMATCH" };
    try {
      return await communityRequest<T>("/api/community/posts/" + id + "/actions", "PUT", { expectedUserId: userId, ...values });
    } catch (error) { return { error: error instanceof Error ? error.message : "COMMUNITY_UNAVAILABLE" }; }
  }
  const aliases = new Map(result.data?.comments.map(item => [item.id, item.alias]));
  function refresh(newComment = false) {
    setEditing(null);
    setSent(newComment);
    if (newComment) setCommentPage(1);
    result.refresh();
  }
  function page(next: number) {
    setEditing(null);
    setCommentPage(next);
    setSent(false);
  }
  function entryContent(entry: CommunityEntry, kind: "post" | "comment", children?: ReactNode) {
    const isGuest = entry.authorType === "guest";
    const enabled = canReport || (canWithdraw && isGuest);
    const author = threadKey(entry);
    const nested = grouped && kind === "comment" && entry.status === "published";
    const blocked = isGuest && muted.has(author);
    const published = post?.status === "published" && entry.status === "published";
    const active = editing?.id === entry.id ? editing.mode : null;
    const target = { kind, id: entry.id, revision: entry.revision };
    function changeBlock({ blocked }: { blocked: boolean }) {
      setEditing(null);
      setMuted(previous => {
        const next = new Set(previous);
        if (blocked) next.add(author); else next.delete(author);
        return next;
      });
    }
    const content = <>
      {kind === "post" && <h2>{entry.title}</h2>}
      {!nested && <EntryMeta entry={entry} locale={locale} badges={!enabled} />}
      {scope !== "loading" && published && entry.publicId && <ProfileLink key={entry.publicId} publicId={entry.publicId} locale={locale}
        userId={canWrite && !entry.isOwner ? userId : undefined}
        refresh={()=>kind==="post" ? router.replace(localizedHref(locale,"/community")) : refresh()} />}
      {nested && entry.kind === "correction" && <strong>{copy.correction}</strong>}
      {!nested && entry.replyTo && <p className={styles.notice}>↳ {aliases.get(entry.replyTo) ?? copy.comments}</p>}
      {children}
      <EvidencePhotos images={entry.images} locale={locale} />
      <div className={styles.body}>{entry.body}</div>
      <EvidenceLinks urls={entry.evidenceUrls} locale={locale} />
      {entry.filtered && <p className={styles.notice}>{copy.filtered}</p>}
      {entry.moderationNote && <p className={styles.notice}>{entry.moderationNote}</p>}
      {entry.isOwner && userId && entry.status !== "withdrawn" &&
        <WithdrawButton entry={entry} kind={kind} userId={userId} locale={locale} onDone={() => refresh()} />}
    </>;
    if (!enabled) return <>
      {!blocked && content}
      {isGuest && <button className={styles.secondary} type="button" onClick={() => changeBlock({ blocked: !blocked })}>
        {guestVisibility[locale][blocked ? 1 : 0]}
      </button>}
    </>;
    const allowReply = (guest || canWrite) && !nested && published && kind === "comment" && !entry.replyTo;
    const allowEdit = guest && published && isGuest;
    const allowWithdrawal = canWithdraw && published && isGuest;
    const cancel = () => setEditing(null);
    return <>
      <GuestActions locale={locale} hideBadge={nested} entry={{ ...target, authorType: entry.authorType ?? "member", status: entry.status }}
        blocked={blocked} onBlockChange={isGuest ? changeBlock : undefined}
        onReport={canReport && published && !entry.isOwner ? reportEntry : undefined}
        onEdit={allowEdit ? () => setEditing({ id: entry.id, mode: "edit" }) : undefined}
        onWithdraw={allowWithdrawal ? () => setEditing({ id: entry.id, mode: "withdraw" }) : undefined}>
        {content}
        {allowReply && <button type="button" className={styles.secondary} aria-expanded={active === "reply"}
          onClick={() => setEditing(active === "reply" ? null : { id: entry.id, mode: "reply" })}>{labels.reply}</button>}
      </GuestActions>
      {!blocked && ((allowEdit && active === "edit") || (allowWithdrawal && active === "withdraw")) &&
        <GuestEditor key={active} locale={locale} form={active === "edit"
          ? { mode: active, target, initial: { title: entry.title, body: entry.body } }
          : { mode: active, target }} onCancel={cancel} onSaved={() => {
            if (active === "withdraw" && kind === "post") router.replace(localizedHref(locale, "/community"));
            else refresh();
          }} />}
      {!blocked && allowReply && active === "reply" && (guest
        ? <GuestEditor locale={locale} form={{ mode: "reply", postId: id, replyTo: entry.id }}
            onCancel={cancel} onSaved={() => refresh(true)} />
        : userId && <CommunityForm locale={locale} userId={userId} postId={id} replyTo={entry.id} onSubmitted={() => refresh(true)} />)}
    </>;
  }
  return <section className={styles.content}>
    <Link className={styles.secondary} href={localizedHref(locale, "/community")}>{copy.back}</Link>
    {result.initial && result.loading && preview && <article className={styles.postArticle}>
      <h2>{preview.title}</h2><p>{preview.description}</p>
    </article>}
    {result.loading && <p role="status" className={styles.notice}>{copy.loading}</p>}
    {result.error && <p role="alert" className={styles.error}>{copy.unavailable}</p>}
    {post && <><article className={styles.postArticle}>
      {entryContent(post, "post", post.isOwner && post.status === "published" && <p role="status" className={styles.success}>{copy.postSent}</p>)}
      {participation && result.data?.poll && post.status === "published" &&
        <Poll locale={locale} postId={id} scopeVersion={viewerVersion} viewer={canWrite ? "member" : scope === "guest" ? "guest" : "readonly"}
          result={{ state: "ready", postId: id, scopeVersion: viewerVersion, data: result.data.poll }}
          onSignIn={() => router.push(localizedHref(locale, "/account"))} onRetry={result.refresh}
          onVote={async selected => {
            if (!userId || getAccountSnapshot().account?.id !== userId) return { error: "ACCOUNT_MISMATCH" };
            try {
              const saved = await communityRequest<{ selected: number[] }>("/api/community/posts/" + id + "/vote", "PUT", { expectedUserId: userId, selected });
              result.refresh();
              return saved;
            } catch (error) {
              const code = error instanceof Error ? error.message : "UNAVAILABLE";
              if (["POLL_CLOSED", "ALREADY_VOTED", "NOT_FOUND"].includes(code)) result.refresh();
              return { error: code };
            }
          }} />}
      {post.gameCard && <GameCardPublished locale={locale} card={post.gameCard} labels={post.gameCardLabels}
        id={post.id} onUnavailable={() => refresh()} />}
      {engagement && !(post.authorType === "guest" && muted.has(threadKey(post))) &&
        <PostActions locale={locale} viewerVersion={viewerVersion} busy={false}
          publicPost={{ id, status: post.status, recommendationCount: engagement.recommendationCount }}
          viewer={userId && canWrite && engagement.viewer.state === "member" ? engagement.viewer : { state: "guest" }}
          onRecommend={recommended => changeAction<{ recommended: boolean; recommendationCount: number }>({ recommended })}
          onBookmark={bookmarked => changeAction<{ bookmarked: boolean }>({ bookmarked })}
          onSignIn={() => router.push(localizedHref(locale, "/account"))}
          onUnavailable={() => refresh()} />}
    </article><section className={styles.comments} aria-label={copy.comments}><h2>{copy.comments} {formatItems(locale, post.commentCount)}</h2>
      {grouped && <CommentThread locale={locale} postId={id} entries={comments}
        blockedIds={comments.filter(c => c.authorType === "guest" && muted.has(threadKey(c))).map(c => c.id)}
        activeReplyTo={editing?.mode === "reply" ? editing.id : null}
        onReply={guest || canWrite ? parentId => setEditing(editing?.mode === "reply" && editing.id === parentId
          ? null : { id: parentId, mode: "reply" }) : undefined}
        renderComment={entry => entryContent(entry, "comment")}
        renderBlocked={commentId => <button type="button" className={styles.secondary} onClick={() => {
          const entry = comments.find(c => c.id === commentId);
          if (entry) setMuted(previous => { const next = new Set(previous); next.delete(threadKey(entry)); return next; });
        }}>{labels.unblock}</button>}
        renderReply={parentId => guest
          ? <GuestEditor locale={locale} form={{ mode:"reply", postId:id, replyTo:parentId }} onCancel={() => setEditing(null)} onSaved={() => refresh(true)} />
          : userId && <CommunityForm locale={locale} userId={userId} postId={id} replyTo={parentId} onSubmitted={() => refresh(true)} />} />}
      {comments.filter(c => !grouped || c.status !== "published").map(comment => <article key={comment.id} className={styles.comment} data-kind={comment.kind}>
        {entryContent(comment, "comment")}
      </article>)}
      <div className={styles.pager}>
        {commentPage > 1 && <button className={styles.secondary} onClick={() => page(commentPage - 1)}>{copy.previous}</button>}
        {result.data?.hasMoreComments && <button className={styles.secondary} onClick={() => page(commentPage + 1)}>{copy.more}</button>}
      </div>
      {sent && <p role="status" className={styles.success}>{copy.commentSent}</p>}
      {post.status === "published" && (canWrite && userId
        ? <CommunityForm locale={locale} userId={userId} postId={id} onSubmitted={() => refresh(true)} />
        : guest ? !editing && <GuestEditor locale={locale} form={{ mode: "comment", postId: id }}
            onCancel={() => setSent(false)} onSaved={() => refresh(true)} />
        : <CommunityGate locale={locale} />)}
    </section></>}
  </section>;
}

export type CommunityAdminEntry = CommunityEntry & { reportFlags?: number; rawTitle: string; rawBody: string; parentBody?: string; parentEvidenceUrls?: string[]; parentImages?: CommunityImage[]; parentStatus?: CommunityStatus };
export function CommunityModeration() {
  const account = useAccount();
  const userId = account.account?.id;
  const [status, setStatus] = useState<CommunityStatus>("published");
  const [page, setPage] = useState(1);
  const result = useCommunityRead<{ posts: CommunityAdminEntry[]; comments: CommunityAdminEntry[]; hasMore: boolean }>(userId ? `/api/admin/community?status=${status}&page=${page}` : null, userId ?? account.status);
  return <section className={styles.content}><p className={styles.notice}>게시 기준, 개인정보 노출, 욕설·공격 유도와 정정 요청을 확인한 뒤 처리하세요. 일반 글에는 증거 자료가 필요하지 않습니다.</p>
    {!userId && <CommunityGate locale="ko" />}
    {userId && <><label className={styles.field}>검토 상태<select value={status} onChange={event => { setStatus(event.target.value as CommunityStatus); setPage(1); }}>{(["pending", "published", "rejected", "hidden"] as const).map(value => <option key={value} value={value}>{getCommunityMessages("ko")[value]}</option>)}</select></label>
      {result.error && <p role="alert">접근할 수 없거나 커뮤니티를 불러오지 못했습니다.</p>}{result.loading && <p role="status">불러오는 중…</p>}
      {result.data && result.data.posts.length + result.data.comments.length === 0 && <p className={styles.notice}>해당 상태의 글·댓글이 없습니다.</p>}
      {result.data?.posts.map(entry => <ModerationEntry key={entry.id} entry={entry} kind="post" userId={userId} onDone={result.refresh} />)}
      {result.data?.comments.map(entry => <ModerationEntry key={entry.id} entry={entry} kind="comment" userId={userId} onDone={result.refresh} />)}
      <div className={styles.pager}>{page > 1 && <button className={styles.secondary} onClick={() => setPage(value => value - 1)}>이전</button>}{result.data?.hasMore && <button className={styles.secondary} onClick={() => setPage(value => value + 1)}>다음</button>}</div></>}
  </section>;
}
function ModerationEntry({ entry, kind, userId, onDone }: { entry: CommunityAdminEntry; kind: "post" | "comment"; userId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError("");
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter instanceof HTMLButtonElement && submitter.name === "pin") {
      try {
        await communityRequest("/api/admin/community/pin", "PUT", { expectedUserId: userId, id: entry.id,
          revision: entry.revision, pinned: !entry.pinned, note: data.get("note") });
        onDone();
      } catch { setError("공지 상태가 바뀌었거나 권한이 없습니다. 새로고침 후 확인하세요."); }
      finally { setBusy(false); }
      return;
    }
    try { await communityRequest("/api/admin/community", "PATCH", { expectedUserId: userId, kind, id: entry.id, revision: entry.revision, status: data.get("status"), note: data.get("note") }); onDone(); }
    catch { setError("처리하지 못했습니다. 다른 운영자의 변경이나 상위 글의 공개 상태를 확인하고 새로고침하세요."); }
    finally { setBusy(false); }
  }
  const account = useAccount();
  const allowPin = account.communityEngagementEnabled && kind === "post" && entry.status === "published";
  return <article className={styles.adminEntry}><EntryMeta entry={entry} locale="ko" /><h2>{kind === "post" ? "글" : entry.kind === "correction" ? "반론·정정 댓글" : "댓글"}: {entry.rawTitle}</h2>
    {!!entry.reportFlags && <p role="status">신고 사유 {["도배", "욕설", "개인정보", "기타"].filter((_, i) => (entry.reportFlags ?? 0) & (1 << i)).join(", ")}</p>}
    <p className={styles.body}>{entry.rawBody}</p><EvidencePhotos images={entry.images} locale="ko" /><EvidenceLinks urls={entry.evidenceUrls} locale="ko" />
    {kind === "comment" && <details className={styles.rules}><summary>원글과 증거 확인</summary><p className={styles.body}>{entry.parentBody}</p><EvidencePhotos images={entry.parentImages ?? []} locale="ko" /><EvidenceLinks urls={entry.parentEvidenceUrls ?? []} locale="ko" /></details>}
    {(kind === "post" ? entry.status : entry.parentStatus) === "published" && <Link href={`/community/${entry.postId}`} className={styles.secondary}>공개 글 열기</Link>}
    <form onSubmit={event => void submit(event)}><label className={styles.field}>처리<select name="status" defaultValue={entry.status === "published" ? "hidden" : "published"}><option value="published">공개 승인</option><option value="rejected">반려</option><option value="hidden">공개 중단</option></select></label>
      <label className={styles.field}>검토 사유<input name="note" required minLength={2} maxLength={1000} /></label><button className={styles.primary} disabled={busy}>처리</button>
      {allowPin && <button type="submit" name="pin" className={styles.secondary} disabled={busy}>{entry.pinned ? "공지 해제" : "공지 고정"}</button>}
    </form>
    {error && <p role="alert" className={styles.error}>{error}</p>}
  </article>;
}
