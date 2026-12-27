"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getAccountSnapshot } from "../../hooks/useAccount";
import { localizedHref, type Locale } from "../../i18n/config";
import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { isCommunityId } from "../../utils/community";
import type { MyTierList, RatingsResult, RatingScope, TierList } from "../../utils/communityParticipation";
import type { participationOptions } from "../../server/communityParticipation";
import { communityRequest, useCommunityRead } from "./Community";
import CommunityRatings, { type ParticipationBattleStats } from "./CommunityRatings";
import CommunityTierList, { CommunityPublicTierList } from "./CommunityTierList";
import { ParticipationLoading, ParticipationProblem, ratingScopeKey, type ParticipationSnapshot } from "./CommunityParticipationState";
import styles from "./community.module.css";
import panel from "./CommunityParticipation.module.css";

type Options = Awaited<ReturnType<typeof participationOptions>>;
type Props = { locale: Locale; userId?: string; scopeVersion: number; canWrite: boolean };
type Tab = "rating" | "personal";
function snapshot<T>(read: ReturnType<typeof useCommunityRead<T>>, scopeVersion: number): ParticipationSnapshot<T> {
  if (read.data) return { scopeVersion, state: "ready", data: read.data };
  if (read.error) return { scopeVersion, state: "error", error: read.code ?? "UNAVAILABLE" };
  return { scopeVersion, state: "loading" };
}

export default function ParticipationPanel(props: Props) {
  const { locale, canWrite, userId } = props;
  const copy = getParticipationMessages(locale);
  const [tab, setTab] = useState<Tab>();
  const [share, setShare] = useState("");
  useEffect(() => {
    const sync = () => {
      const id = location.hash.startsWith("#tiers=") ? location.hash.slice(7) : "";
      setShare(isCommunityId(id) ? id : "");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const options = useCommunityRead<Options>(tab || share ? "/api/community/participation?locale=" + locale : null,
    "options", canWrite && tab ? userId : undefined);
  const shared = useCommunityRead<TierList>(share ? "/api/community/tiers?shareId=" + share : null, "share");
  const router = useRouter();
  const onSignIn = () => router.push(localizedHref(locale, "/account"));
  return <>
    {share && <CommunityPublicTierList locale={locale} data={shared.data} error={shared.code}
      modeName={options.data?.modes.find(m => m.id === shared.data?.scope.modeId)?.name}
      brawlers={options.data?.brawlers ?? []} onRetry={shared.refresh} onSignIn={onSignIn} />}
    <div className={panel.group}>
      {(["rating", "personal"] as const).map(name => <button type="button" key={name}
        aria-pressed={tab === name} className={tab === name ? styles.primary : styles.secondary}
        onClick={() => setTab(tab === name ? undefined : name)}>{copy[name]}</button>)}
    </div>
    {tab === "rating" && options.data?.brawlers.length === 0
      ? <ParticipationProblem locale={locale} error="COMMUNITY_UNAVAILABLE" onRetry={options.refresh} />
      : tab && (options.data ? <Scopes {...props} key={tab} options={options.data} tab={tab} onSignIn={onSignIn} reload={options.refresh} />
      : options.error ? <ParticipationProblem locale={locale} error={options.code ?? "UNAVAILABLE"} onRetry={options.refresh} onSignIn={onSignIn} />
        : <ParticipationLoading locale={locale} />)}
  </>;
}

function Scopes({ options, tab, reload, ...props }: Props & { options: Options; tab: Tab; onSignIn: () => void; reload: () => void }) {
  const { locale, canWrite } = props;
  const copy = getParticipationMessages(locale);
  const [scope, setScope] = useState(options.current);
  const modes = new Map(options.modes.map(m => [m.id, m.name]));
  modes.set(0, copy.allModes);
  const scopes = new Map<string, RatingScope>();
  for (const item of [options.current, ...options.modes.map(m => ({ ...options.current, modeId: m.id })), ...options.history]) {
    scopes.set(ratingScopeKey(item), item);
  }
  const choices = Array.from(scopes.values(), s => ({ scope: s,
    name: [copy.season + " " + s.season, copy.patch + " " + s.patch, modes.get(s.modeId) ?? s.modeId].join(" · ") }));
  return <>
    {tab === "personal" && canWrite && <label className={panel.field}>
      <span>{copy.season} · {copy.patch} · {copy.mode}</span>
      <select value={ratingScopeKey(scope)} onChange={event => setScope(scopes.get(event.target.value) ?? options.current)}>
        {choices.map(c => <option key={ratingScopeKey(c.scope)} value={ratingScopeKey(c.scope)}>{c.name}</option>)}
      </select>
    </label>}
    <Editor key={ratingScopeKey(scope)} {...props} options={options} tab={tab} scope={scope}
      modeName={modes.get(scope.modeId)} choices={choices} setScope={setScope} reload={reload} />
  </>;
}

function Editor({ locale, userId, canWrite, scopeVersion, options, tab, scope, modeName, choices, setScope, onSignIn, reload }: Props & {
  options: Options; tab: Tab; scope: RatingScope; modeName?: string; choices: { scope: RatingScope; name: string }[];
  setScope: (scope: RatingScope) => void; onSignIn: () => void; reload: () => void;
}) {
  const params = new URLSearchParams({ season: String(scope.season), patch: String(scope.patch), modeId: String(scope.modeId) });
  const [target, setTarget] = useState({ brawlerId: options.brawlers[0]?.id ?? 0, gearId: 0 });
  const [saved, setSaved] = useState<MyTierList>();
  const ratings = useCommunityRead<RatingsResult & { stats?: ParticipationBattleStats[] }>(
    tab === "rating" ? "/api/community/ratings?" + params + "&statsLocale=" + locale : null, "rating", userId);
  const tiers = useCommunityRead<MyTierList>(tab === "personal" && canWrite ? "/api/community/tiers?" + params : null, "tiers", userId);
  const viewer = userId ? canWrite ? "member" : "readonly" : "guest";
  const common = { locale, scopeVersion, viewer, scope, modeName, brawlers: options.brawlers, onSignIn } as const;
  async function save<T>(path: string, input: object) {
    if (!userId || getAccountSnapshot().account?.id !== userId) return { error: "ACCOUNT_MISMATCH" };
    try {
      return await communityRequest<T>("/api/community/" + path, "PUT", { ...input, expectedUserId: userId });
    } catch (e) {
      const error = e instanceof Error ? e.message : "UNAVAILABLE";
      if (error === "SCOPE_CHANGED") reload();
      if (error === "REVISION_CONFLICT") { setSaved(undefined); tiers.refresh(); }
      return { error };
    }
  }

  if (tab === "rating") return <CommunityRatings {...common} gears={options.gears} scopeChoices={choices} onScopeChange={setScope}
    result={snapshot(ratings, scopeVersion)} onRetry={ratings.refresh} target={target} onTargetChange={setTarget}
    battleStats={!target.gearId ? ratings.data?.stats?.find(s => s.brawlerId === target.brawlerId) : undefined}
    onRate={async input => {
      const result = await save<{ saved: true }>("ratings", input);
      if ("saved" in result) ratings.refresh();
      return result;
    }} />;

  const latest = saved && tiers.data && saved.revision > tiers.data.revision ? saved : tiers.data;
  const shareId = latest?.shareId;
  const shareLink = shareId && isCommunityId(shareId)
    ? { shareId, href: new URL(localizedHref(locale, "/community") + "#tiers=" + shareId, window.location.origin).href } : undefined;
  return <CommunityTierList {...common} current={options.brawlers.length > 0 && scope.patch === options.current.patch && scope.season === options.current.season}
    result={snapshot({ ...tiers, data: latest }, scopeVersion)} onRetry={tiers.refresh} shareLink={shareLink}
    onSave={async input => {
      const result = await save<MyTierList>("tiers", input);
      if ("revision" in result) setSaved(result);
      return result;
    }} onCopyLink={async href => {
      if (!shareLink || href !== shareLink.href || getAccountSnapshot().account?.id !== userId) return { error: "ACCOUNT_MISMATCH" };
      await navigator.clipboard.writeText(href);
      return { copied: true };
    }} />;
}
