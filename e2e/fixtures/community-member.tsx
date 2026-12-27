import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityMemberActivity, { type CommunityMemberActivityResult, type CommunityMemberTab } from "../../src/components/community/CommunityMemberActivity";
import type { CommunityMemberActionResult } from "../../src/components/community/CommunityMemberProblem";
import CommunityProfileCard, { type CommunityAvatarSlot } from "../../src/components/community/CommunityProfileCard";
import CommunityProfileEditor, { type CommunityProfileEditorResult } from "../../src/components/community/CommunityProfileEditor";
import { isLocale } from "../../src/i18n/config";

const requested = new URLSearchParams(location.search).get("locale");
const locale = requested && isLocale(requested) ? requested : "en";
const id = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const createdAt = "2026-12-26T05:00:00.000Z";
const publicProfile = { publicId: id(12), nickname: "Public fixture", avatarId: "broken", email: "private@example.invalid",
  oauthPhoto: "https://example.invalid/private.png", authId: "login-only-id" };
const catalog = [{ id: 201, name: "Fixture Brawler" }, { id: 202, name: "SehrLangerBrawlerName".repeat(6) }];
const avatar: CommunityAvatarSlot = (id, fail) => {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={"/avatar/" + id} alt="" onError={fail} />;
};

function profile(scopeVersion: number): CommunityProfileEditorResult {
  return {
    locale, scopeVersion, state: "ready", revision: 4,
    draft: { nickname: scopeVersion ? "Second account" : "Owner fixture", bio: scopeVersion ? "" : "Private bio",
      avatarId: null, favoriteBrawlerId: null, playerTag: scopeVersion ? "" : "#SYNTH123" },
    visibility: { avatar: false, bio: false, favoriteBrawler: false, playerTag: false },
  };
}

function activity(scopeVersion: number, tab: CommunityMemberTab): CommunityMemberActivityResult {
  const base = { locale, scopeVersion, state: "ready", hasMore: false } as const;
  switch (tab) {
    case "posts": return { ...base, tab, hasMore: true, items: [
      { id: id(1), title: scopeVersion ? "Second account post" : "Public strategy", status: "published", createdAt },
      { id: id(2), title: "Own hidden post", status: "hidden", createdAt },
    ] };
    case "bookmarks": return { ...base, tab, items: [
      { id: id(1), title: "Public strategy", status: "published", createdAt },
      { id: id(2), title: "Do not show this bookmark", status: "withdrawn", createdAt },
    ] };
    case "comments": return { ...base, tab, items: [
      { id: id(3), postId: id(1), body: "My visible comment", status: "published", postStatus: "published", createdAt },
      { id: id(4), postId: id(2), body: "Do not surface this comment", status: "published", postStatus: "hidden", createdAt },
      { id: id(5), postId: id(8), body: "Comment without a confirmed source", status: "published", createdAt },
    ] };
    case "blocked": return { ...base, tab, items: [{ publicId: id(6), nickname: "Blocked fixture" }] };
    case "notifications": return { ...base, tab, unreadCount: 1, preferences: { reply: true, notice: false }, items: [
      { id: id(7), postId: id(1), kind: "reply", createdAt, read: false, postStatus: "published" },
      { id: id(8), postId: id(2), kind: "notice", createdAt, read: true },
    ] };
  }
}

async function action(name: string, data: unknown): Promise<CommunityMemberActionResult> {
  const response = await fetch("/action/" + name, { method: "POST", body: JSON.stringify(data) });
  const result = await response.json() as CommunityMemberActionResult;
  document.documentElement.dataset.lastMemberAction = name;
  return result;
}

function Fixture() {
  const [scopeVersion, setScopeVersion] = useState(0);
  const [draft, setDraft] = useState<CommunityProfileEditorResult>(profile(0));
  const [tab, setTab] = useState<CommunityMemberTab>("posts");
  const [items, setItems] = useState<CommunityMemberActivityResult>(activity(0, "posts"));
  const [message, setMessage] = useState("");

  function open(next: CommunityMemberTab) {
    setTab(next);
    setItems(activity(scopeVersion, next));
  }

  return <>
    <nav aria-label="Fixture controls">
      <button onClick={() => setScopeVersion(current => current + 1)}>Switch account</button>
      <button onClick={() => { setDraft(profile(scopeVersion)); open("posts"); }}>Load account</button>
    </nav>
    <CommunityProfileCard locale={locale} publicId={publicProfile.publicId} profile={publicProfile}
      state="ready" renderAvatar={avatar} />
    <CommunityProfileEditor locale={locale} scopeVersion={scopeVersion} result={draft} brawlers={catalog} renderAvatar={avatar}
      onChange={edit => setDraft(current => current.state === "ready" ? { ...current, ...edit } : current)}
      onSave={input => action("save", input)}
      onChooseAvatar={() => setDraft(current => current.state === "ready" ? {
        ...current, draft: { ...current.draft, avatarId: current.draft.avatarId ? "new-broken" : "broken" },
      } : current)}
      onRemoveAvatar={() => setDraft(current => current.state === "ready" ? {
        ...current, draft: { ...current.draft, avatarId: null }, visibility: { ...current.visibility, avatar: false },
      } : current)}
      onCancel={() => setDraft(profile(scopeVersion))} onRetry={() => setMessage("Retry requested")}
      onSignIn={reason => setMessage(reason)} />
    <CommunityMemberActivity locale={locale} scopeVersion={scopeVersion} tab={tab} result={items} onTabChange={open}
      onMore={() => setMessage("More requested")} onUnblock={publicId => action("unblock", { publicId })}
      onRead={notificationId => action("read", { notificationId })}
      onPreferenceChange={preferences => action("preferences", preferences)} onRetry={() => setMessage("Retry requested")} />
    {message && <output>{message}</output>}
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<Fixture />);
