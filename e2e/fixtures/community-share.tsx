import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityShareCard, { type CommunityShareActionResult, type CommunityShareResult } from "../../src/components/community/CommunityShareCard";
import type { CommunityShareCardData, CommunityShareField, CommunityShareLabels, CommunityShareSelection } from "../../src/components/community/communityShareCardModel";
import { isLocale } from "../../src/i18n/config";

const selectedLocale = new URLSearchParams(location.search).get("locale");
const locale = selectedLocale && isLocale(selectedLocale) ? selectedLocale : "en";
const capturedAt = "2026-12-26T05:00:00.000Z";
type Kind = CommunityShareCardData["kind"];
const cards = {
  profile: { kind: "profile", trophies: 12345, victories: 91, capturedAt },
  battle: { kind: "battle", modeId: "7", mapId: 101, brawlerId: 201, result: "victory", trophyChange: 8, capturedAt },
  map: { kind: "map", mapId: 101, modeId: "7", capturedAt },
  brawler: { kind: "brawler", brawlerId: 201, capturedAt },
  team: { kind: "team", brawlerIds: [201, 202, 203], capturedAt },
  build: { kind: "build", brawlerId: 201, gadgetId: 12, starPowerId: 13, gearIds: [21, 22], capturedAt },
} satisfies Record<Kind, CommunityShareCardData>;
const fieldSets: Record<Kind, CommunityShareField[]> = {
  profile: ["trophies", "victories"],
  battle: ["mapId", "brawlerId", "trophyChange", "modeId", "result", "trophies"],
  map: ["mapId", "modeId"],
  brawler: ["brawlerId"],
  team: ["brawlerIds"],
  build: ["brawlerId", "gadgetId", "starPowerId", "gearIds"],
};
const labels = {
  map: "Crystal Cavern", mode: "Private demo mode", brawler: "Demo Brawler",
  team: ["First Brawler", "Second Brawler", "Third Brawler"],
  gadget: "Demo Gadget", starPower: "Demo Star Power",
  gears: ["VeryLongEquipmentNameForLayoutVerification".repeat(3), "Shield Gear"],
  externalImageUrl: "https://external.invalid/private-image.png",
} satisfies CommunityShareLabels & { externalImageUrl: string };

function snapshot(kind: Kind, scopeVersion: number): CommunityShareResult {
  const card = { ...cards[kind], participants: ["Private participant #SECRET123"],
    matchId: "private-match-id", token: "secret-session-token" };
  return {
    locale, scopeVersion, state: "ready", card, labels, availableFields: fieldSets[kind],
    selectedFields: kind === "battle" ? ["mapId", "brawlerId", "trophies"] : fieldSets[kind],
  };
}

async function action(name: string, selection?: CommunityShareSelection): Promise<CommunityShareActionResult> {
  const response = await fetch("/action/" + name, {
    method: "POST", body: selection ? JSON.stringify(selection) : undefined,
  });
  const result = await response.json() as CommunityShareActionResult;
  document.documentElement.dataset.fixtureResponse = name;
  return result;
}

function Fixture() {
  const [scopeVersion, setScopeVersion] = useState(0);
  const [result, setResult] = useState<CommunityShareResult>(snapshot("battle", 0));
  const [notice, setNotice] = useState("");
  const [enabled, setEnabled] = useState(true);

  function select(kind: Kind) {
    const next = scopeVersion + 1;
    setScopeVersion(next);
    setResult(snapshot(kind, next));
    setNotice("");
  }

  return <>
    <nav aria-label="Fixture controls">
      {Object.keys(cards).map(kind => <button key={kind} onClick={() => select(kind as Kind)}>Show {kind}</button>)}
      <button onClick={() => {
        const next = scopeVersion + 1;
        setScopeVersion(next);
        setResult({
          scopeVersion: next, locale, state: "ready", card: { kind: "battle", mapId: 101, capturedAt },
          labels, availableFields: fieldSets.battle, selectedFields: ["mapId"],
        });
      }}>Show published subset</button>
      <button onClick={() => setScopeVersion(version => version + 1)}>Switch account</button>
      <button onClick={() => setResult(snapshot("profile", scopeVersion))}>Load new account</button>
      <button onClick={() => setResult(current => current.state === "ready" ? {
        ...current, confirmedPublicFields: current.selectedFields.filter(field => field !== "trophies"),
      } : current)}>Confirm public link</button>
      <button onClick={() => setEnabled(false)}>Disconnect actions</button>
    </nav>
    <CommunityShareCard locale={locale} scopeVersion={scopeVersion} result={result}
      onFieldsChange={enabled ? fields => setResult(current => current.state === "ready" ? { ...current, selectedFields: fields } : current) : undefined}
      onAttach={enabled ? selected => action("attach", selected) : undefined}
      onRemove={enabled ? () => action("remove") : undefined}
      onCopyLink={enabled ? selected => action("copy", selected) : undefined}
      onSaveImage={enabled ? selected => action("image", selected) : undefined}
      onSharePost={enabled ? selected => action("share", selected) : undefined}
      onOpenLatest={enabled ? () => setNotice("Latest record opened") : undefined}
      onRetry={() => setNotice("Retry requested")}
      onSignIn={reason => setNotice(reason)}
      onUnavailable={() => setNotice("Current card removed")} />
    {notice && <output>{notice}</output>}
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<Fixture />);
