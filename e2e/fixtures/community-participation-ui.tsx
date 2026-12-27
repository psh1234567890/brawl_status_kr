import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityPoll from "../../src/components/community/CommunityPoll";
import CommunityPollEditor, { type CommunityPollEditorValue } from "../../src/components/community/CommunityPollEditor";
import CommunityRatings from "../../src/components/community/CommunityRatings";
import CommunityTierList, { CommunityPublicTierList, type CommunityTierListProps } from "../../src/components/community/CommunityTierList";
import type { ParticipationReply, ParticipationViewer } from "../../src/components/community/CommunityParticipationState";
import { isLocale } from "../../src/i18n/config";
import type { MyTierList, PollDraft, PollResult, RatingScope, RatingsResult } from "../../src/utils/communityParticipation";
import "../../src/components/theme.css";

const query = new URLSearchParams(location.search);
const requested = query.get("locale");
const locale = requested && isLocale(requested) ? requested : "en";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = query.get("theme") === "dark" ? "dark" : "light";

const id = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
const images = [1, 2, 3].map(n => ({ id: id(n), name: "Mock attachment " + n }));
const postId = id(80);
const now = Date.now();
const endsAt = new Date(now + 3_600_000).toISOString();
const recent = { season: 7, patch: 2, modeId: 0 };
const past = { season: 6, patch: 1, modeId: 0 };
const brawlers = [{ id: 16000000, name: "Shelly" }, { id: 16000001, name: "Colt" },
  { id: 16000002, name: "VeryLongBrawlerDisplayName".repeat(5) }];
const gears = [{ id: 62000000, name: "Damage gear" }];
const olderLink = id(91);
const newLink = id(92);
const originalRows = { S: [16000000], A: [], B: [], C: [], D: [] };

async function action<T extends object>(name: string, body: unknown): Promise<ParticipationReply<T>> {
  const response = await fetch("/action/" + name, { method: "POST", body: JSON.stringify(body) });
  const data = await response.json() as ParticipationReply<T>;
  document.documentElement.dataset.fixtureResponse = name;
  return data;
}

function Fixture() {
  const [viewer, setViewer] = useState<ParticipationViewer>("member");
  const [scopeVersion, setVersion] = useState(1);
  const [loadedVersion, setLoaded] = useState(1);
  const [pollMode, setPollMode] = useState<"single" | "multiple" | "closed" | "zero">("multiple");
  const [editor, setEditor] = useState<CommunityPollEditorValue>();
  const [editorPoll, setEditorPoll] = useState<PollDraft>();
  const [scope, setScope] = useState<RatingScope>(recent);
  const [target, setTarget] = useState({ brawlerId: 16000000, gearId: 0 });
  const [linkedId, setLinkedId] = useState(olderLink);
  const copy = (href: string) => action<{ copied: true }>("copy", { href });
  const history = scope.season !== recent.season;

  const poll: PollResult = {
    options: ["Center", "Left", "Right"].map((label, n) => ({ label, imageId: images[n].id })),
    maxChoices: pollMode === "single" ? 1 : 2, endsAt, closed: pollMode === "closed",
    participants: pollMode === "zero" ? 0 : 3, counts: pollMode === "zero" ? [0, 0, 0] : [2, 1, 1],
    selected: viewer === "guest" ? [2] : [],
  };
  const ratings: RatingsResult = {
    source: "community", scope, current: !history, minimum: 5,
    items: [{ brawlerId: 16000000, gearId: 0, participants: 5, average: 4.2, tier: "A", balance: { weak: 1, fair: 2, strong: 2 } },
      { brawlerId: 16000000, gearId: 62000000, participants: 2, average: null, tier: null, balance: null }],
    mine: loadedVersion === 1 ? [{ brawlerId: 16000000, gearId: 0, stars: 3, balance: 0 }] : [],
  };
  const tiers: MyTierList = { scope, revision: 1, rows: originalRows, shareId: history ? olderLink : null };
  const saveTier: NonNullable<CommunityTierListProps["onSave"]> = body => action("tier", body);

  function changeAccount() {
    setVersion(version => version + 1);
    setEditor(undefined);
    setEditorPoll(undefined);
  }

  return <>
    <nav aria-label="Fixture controls">
      <button onClick={() => setPollMode("single")}>Single fixture</button>
      <button onClick={() => setPollMode("closed")}>Closed fixture</button>
      <button onClick={() => setPollMode("zero")}>Zero fixture</button>
      <button onClick={() => { setViewer("guest"); changeAccount(); setLoaded(scopeVersion + 1); }}>Guest fixture</button>
      <button onClick={changeAccount}>Switch account</button>
      <button onClick={() => setLoaded(scopeVersion)}>Load account</button>
      <button onClick={() => setScope(past)}>Past scope</button>
      <button onClick={() => setLinkedId(newLink)}>Supply new link</button>
    </nav>
    <section aria-label="Poll editor fixture">
      <CommunityPollEditor locale={locale} scopeVersion={scopeVersion} value={editor} attachments={images} now={now}
        onChange={(value, validation) => {
          setEditor(value);
          setEditorPoll(validation.state === "ready" ? validation.poll : undefined);
        }} />
      {editorPoll && <button onClick={() => void action("create-poll", editorPoll)}>Prepare vote</button>}
    </section>
    <CommunityPoll locale={locale} viewer={viewer} postId={postId + pollMode}
      scopeVersion={scopeVersion} result={{ postId: postId + pollMode, scopeVersion: loadedVersion, state: "ready", data: poll }}
      onVote={selected => action("vote", { selected })} onRetry={() => setLoaded(scopeVersion)} />
    <CommunityRatings locale={locale} scopeVersion={scopeVersion} viewer={viewer} result={{ scopeVersion: loadedVersion, state: "ready", data: ratings }}
      scope={scope} target={target} brawlers={brawlers} gears={gears} onTargetChange={setTarget}
      scopeChoices={[{ scope: recent, name: "Current fixture" }, { scope: past, name: "Past fixture" }]} onScopeChange={setScope}
      battleStats={{ brawlerId: 16000000, modeId: 0, period: "Fixture battle window", samples: 200, winRate: 53, tier: "B" }}
      onRate={input => action("rating", input)} onRetry={() => setLoaded(scopeVersion)} />
    <CommunityTierList locale={locale} viewer={viewer} scopeVersion={scopeVersion} scope={scope} current={!history}
      brawlers={brawlers} result={{ scopeVersion: loadedVersion, state: "ready", data: tiers }}
      shareLink={{ shareId: linkedId, href: "/shared/" + linkedId }} onSave={saveTier} onCopyLink={copy} />
    <CommunityPublicTierList locale={locale} brawlers={brawlers} data={{ scope, rows: originalRows }} />
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
