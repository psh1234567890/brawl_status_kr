import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityCatalogDiscussion, { type CommunityCatalogComment, type CommunityCatalogPost,
  type CommunityCatalogResult, type CommunityCatalogTab, type CommunityCatalogTarget } from "../../src/components/community/CommunityCatalogDiscussion";
import CommunityGuestForm from "../../src/components/community/CommunityGuestForm";
import { isLocale, type Locale } from "../../src/i18n/config";

const params = new URLSearchParams(location.search);
const requestedLocale = params.get("locale");
const initialLocale = requestedLocale && isLocale(requestedLocale) ? requestedLocale : "en";
const map: CommunityCatalogTarget = { kind: "map", mapId: 101, modeId: "gemGrab" };
const otherMode: CommunityCatalogTarget = { kind: "map", mapId: 101, modeId: "hotZone" };
const brawler: CommunityCatalogTarget = { kind: "brawler", brawlerId: 201 };
const firstTab = params.get("kind") === "brawler" ? "setup" : "guide";
type Scope = { locale: Locale; target: CommunityCatalogTarget; tab: CommunityCatalogTab };
const start: Scope = { locale: initialLocale, target: firstTab === "setup" ? brawler : map, tab: firstTab };

const postId = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const long = "TeamzusammenstellungUndKartenstrategie".repeat(5);
function post(n: number, title: string, patchState: CommunityCatalogPost["patchState"] = "unknown",
  status: CommunityCatalogPost["status"] = "published"): CommunityCatalogPost {
  return {
    id: postId(n), title, category: "guide", authorType: n === 1 ? "guest" : "member",
    alias: n === 1 ? "ㅇㅇ #a1b2c3d4" : "Loop-0123456789AB", status, commentCount: 2,
    createdAt: "2024-12-01T00:00:00.000Z", patchState,
  };
}
const initialPosts = [
  post(1, "Central map strategy", "previous"), post(2, long),
  post(3, "Current guide", "current"), post(1, "Central map strategy", "previous"),
  post(4, "Old copy of a hidden guide"), post(4, "Hidden guide", "previous", "hidden"),
  post(5, "Withdrawn guide", "previous", "withdrawn"),
];

function Fixture() {
  const [scope, setScope] = useState<Scope>(start);
  const [result, setResult] = useState<CommunityCatalogResult>({
    ...start, state: "ready", posts: initialPosts, hasMore: true,
  });
  const [activeComment, setActiveComment] = useState<CommunityCatalogComment | null>(null);
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState(true);

  async function load(next: Scope, more = false) {
    const prior = more && result.state === "ready" ? result.posts : [];
    setResult(more && result.state === "ready" ? { ...result, loadingMore: true } : { ...next, state: "loading" });
    const targetId = next.target.kind === "map" ? String(next.target.mapId) + "-" + next.target.modeId : String(next.target.brawlerId);
    const query = new URLSearchParams({ locale: next.locale, target: targetId, tab: next.tab, more: String(more) });
    const response = await fetch("/feed?" + query);
    const data = await response.json() as { title?: string; error?: string };
    if (!response.ok) setResult({ ...next, state: "error", error: data.error ?? "COMMUNITY_UNAVAILABLE" });
    else setResult({ ...next, state: "ready", posts: data.title ? [...prior, post(more ? 8 : 1, data.title)] : prior, hasMore: false });
    document.documentElement.dataset.lastFeed = query.get("target") ?? "";
  }

  function choose(next: Scope) {
    setScope(next);
    if (next.tab !== "recommendation") void load(next);
  }

  function openComment(id: string) {
    setActiveComment(current => current?.activePostId === id && current.tab === scope.tab
      && current.locale === scope.locale && current.target === scope.target ? null : { ...scope, activePostId: id });
  }

  return <>
    <nav aria-label="Fixture controls">
      <button onClick={() => choose({ ...scope, target: map, tab: "guide" })}>Map fixture</button>
      <button onClick={() => choose({ ...scope, target: otherMode, tab: "guide" })}>Different mode</button>
      <button onClick={() => choose({ ...scope, target: brawler, tab: "setup" })}>Brawler fixture</button>
      <button onClick={() => choose({ ...scope, locale: "ja" })}>Japanese locale</button>
      <button onClick={() => setConnected(false)}>Disconnect actions</button>
    </nav>
    <CommunityCatalogDiscussion {...scope} result={result} activeComment={activeComment}
      onTabChange={tab => choose({ ...scope, tab })} renderRecommendation={() => <p>Existing recommendation layout</p>}
      onRetry={() => void load(scope)} onMore={connected ? () => void load(scope, true) : undefined}
      onComment={connected ? openComment : undefined}
      onCompose={connected ? tab => setNotice("Create in " + tab) : undefined}
      onSignIn={reason => setNotice(reason)}
      renderComment={id => <CommunityGuestForm locale={scope.locale} mode="comment" postId={id}
        busy={false} error={null} onCancel={() => setActiveComment(null)}
        onSubmit={async payload => {
          const response = await fetch("/comment", { method: "POST", body: JSON.stringify(payload) });
          const data = await response.json() as { error?: string };
          if (!response.ok) setActiveComment({ ...scope, activePostId: id, error: data.error });
          return response.ok;
        }} />} />
    {notice && <output>{notice}</output>}
  </>;
}

document.documentElement.lang = initialLocale;
createRoot(document.getElementById("root")!).render(<Fixture />);
