import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityGuestForm from "../../src/components/community/CommunityGuestForm";
import CommunityPopularPosts, { type CommunityPopularPeriod, type CommunityPopularPost } from "../../src/components/community/CommunityPopularPosts";
import CommunityPostActions, { type CommunityPostActionsProps, type CommunityPostViewer } from "../../src/components/community/CommunityPostActions";
import CommunityThread from "../../src/components/community/CommunityThread";
import { isLocale } from "../../src/i18n/config";
import type { CommunityEntry } from "../../src/utils/community";

const selectedLocale = new URLSearchParams(location.search).get("locale");
const locale = selectedLocale && isLocale(selectedLocale) ? selectedLocale : "en";
const id = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const initialMember = { state: "member", recommended: false, bookmarked: true, isOwner: false } as const;
const postId = id(1);
const date = "2026-12-26T05:00:00.000Z";

function post(n: number, title: string, status: CommunityEntry["status"] = "published"): CommunityPopularPost {
  return {
    id: id(n), title, status, category: "question", authorType: n === 1 ? "guest" : "member",
    alias: n === 1 ? "ㅇㅇ #a1b2c3d4" : "Loop-0123456789AB", pinned: n === 1,
    createdAt: date, commentCount: 3, recommendationCount: 12, images: [],
  };
}

const posts = [
  post(1, "Opening map question"), post(7, "Hidden headline", "hidden"),
  post(2, "Second headline"), post(3, "Third headline"), post(4, "Fourth headline"),
  post(8, "Withdrawn headline", "withdrawn"), post(5, "Fifth headline"), post(6, "Sixth headline"),
];
const longText = "StrategienFürDieKartenrotation".repeat(5);
function comment(n: number, body: string, parent?: number, status: CommunityEntry["status"] = "published"): CommunityEntry {
  return {
    id: id(n), postId, title: "", body, replyTo: parent ? id(parent) : null, locale, status,
    authorType: n === 21 ? "guest" : "member", alias: n === 21 ? "ㅇㅇ #a1b2c3d4" : "Alias-" + n,
    createdAt: date, kind: "opinion", images: [], evidenceUrls: [], isOwner: false, revision: 0,
    moderationNote: "", commentCount: 0, filtered: false,
  };
}

const entries = [
  comment(20, "Visible first comment"),
  comment(21, "Visible guest reply", 20),
  comment(22, "Previously hidden root", undefined, "hidden"),
  comment(23, "Reply to an unavailable comment", 22),
  comment(24, "Reply to a different page", 35),
  comment(25, "Unexpected reply to another reply", 21),
  comment(26, "Withdrawn reply", 20, "withdrawn"),
  { ...comment(27, "Reply from another post", 20), postId: id(2) },
];

type Recommend = NonNullable<CommunityPostActionsProps["onRecommend"]>;
type Bookmark = NonNullable<CommunityPostActionsProps["onBookmark"]>;
async function request<T>(action: string, next: boolean): Promise<T> {
  const response = await fetch("/" + action, { method: "POST", body: JSON.stringify({ next }) });
  const result = await response.json() as T;
  document.documentElement.dataset.fixtureResponse = action;
  return result;
}

function Fixture() {
  const [period, setPeriod] = useState<CommunityPopularPeriod>("week");
  const [listState, setListState] = useState<"loading" | "ready" | "error">("ready");
  const [layout, setLayout] = useState<"normal" | "short" | "empty">("normal");
  const [viewer, setViewer] = useState<CommunityPostViewer>(initialMember);
  const [viewerVersion, setViewerVersion] = useState(0);
  const [removed, setRemoved] = useState(false);
  const [count, setCount] = useState(12);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [loginRequested, setLoginRequested] = useState(false);
  const [includeActions, setIncludeActions] = useState(true);
  const visible = (layout === "empty" ? [] : layout === "short" ? [post(1, longText)] : posts)
    .map(row => removed && row.id === postId ? { ...row, status: "hidden" as const } : row);

  function changeViewer(next: CommunityPostViewer) {
    setViewer(next);
    setViewerVersion(version => version + 1);
  }

  return <>
    <nav aria-label="Fixture controls">
      <button onClick={() => setListState("ready")}>Show ready</button>
      <button onClick={() => setListState("error")}>Show list error</button>
      <button onClick={() => setLayout("short")}>Short list</button>
      <button onClick={() => setLayout("empty")}>Empty list</button>
      <button onClick={() => changeViewer({ state: "guest" })}>Guest viewer</button>
      <button onClick={() => changeViewer({ state: "error" })}>Viewer error</button>
      <button onClick={() => changeViewer({ ...initialMember, isOwner: true })}>Owner viewer</button>
      <button onClick={() => changeViewer({ ...initialMember, bookmarked: false })}>Switch member</button>
      <button onClick={() => setIncludeActions(false)}>Disconnect actions</button>
      <button onClick={() => setCount(41)}>Refresh public count</button>
      <button onClick={() => setBlocked(true)}>Block root comment</button>
    </nav>
    <CommunityPopularPosts locale={locale} period={period} state={listState} posts={visible}
      onPeriodChange={next => { setPeriod(next); setListState("loading"); }}
      onRetry={() => setListState("ready")} />
    <section aria-label="Detail actions">
      {removed ? <p role="status">Post hidden</p> : <CommunityPostActions
        locale={locale} viewer={viewer} viewerVersion={viewerVersion} busy={false}
        publicPost={{ id: postId, status: "published", recommendationCount: count }}
        onRecommend={includeActions ? (next => request<Awaited<ReturnType<Recommend>>>("recommend", next)) : undefined}
        onBookmark={includeActions ? (next => request<Awaited<ReturnType<Bookmark>>>("bookmark", next)) : undefined}
        onSignIn={() => setLoginRequested(true)} onUnavailable={() => setRemoved(true)} />}
      {loginRequested && <p role="status">Sign in requested</p>}
    </section>
    <section aria-label="Thread fixture">
      <CommunityThread locale={locale} postId={postId} entries={entries} blockedIds={blocked ? [id(20)] : []}
        activeReplyTo={replyTo} onReply={parent => setReplyTo(current => current === parent ? null : parent)}
        renderReply={parent => <CommunityGuestForm locale={locale} mode="reply" postId={postId} replyTo={parent}
          busy={false} error={null} onCancel={() => setReplyTo(null)}
          onSubmit={async payload => { await request("reply", "replyTo" in payload && payload.replyTo === id(20)); return true; }} />}
        renderBlocked={() => <button onClick={() => setBlocked(false)}>Unblock root comment</button>} />
    </section>
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<Fixture />);
