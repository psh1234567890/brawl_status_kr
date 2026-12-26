"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { localizedHref, type Locale } from "../../i18n/config";
import { getComponentMessages } from "../../i18n/componentMessages";
import { getAccountSnapshot } from "../../hooks/useAccount";
import { translateAbilityName, translateGearName } from "../../utils/brawlTranslations";
import { selectedGameCard, type GameCard } from "../../utils/communityGameCard";
import CommunityShareCard from "./CommunityShareCard";
import type { CommunityShareField } from "./communityShareCardModel";
import { CommunityForm } from "./Community";
import { saveCardImage } from "./GameCardImage";
import type { GameSource } from "./GameCardSlot";
import styles from "./community.module.css";

type Props = {
  locale: Locale; source: GameSource; userId?: string; capturedAt: string; onOpenLatest?: () => void;
};

export default function GameCardEditor({ source, ...props }: Props) {
  const { locale } = props;
  const [gadget, setGadget] = useState("");
  const [power, setPower] = useState("");
  const [gears, setGears] = useState<number[]>([]);
  const [attached, setAttached] = useState<GameCard>();
  const [composing, compose] = useState(false);
  const equipment = source.equipment;
  const copy = getComponentMessages(locale).brawlerDetails;
  const router = useRouter();
  const labels = { ...source.labels };
  let card = source.card;
  if (equipment && card.kind === "build") {
    const g = equipment.gadgets?.find(item => String(item.id) === gadget);
    const s = equipment.starPowers?.find(item => String(item.id) === power);
    card = { kind:"build", brawlerId:card.brawlerId, ...(g && { gadgetId:g.id }), ...(s && { starPowerId:s.id }),
      ...(gears.length && { gearIds:gears }) };
    if (g) labels.gadget = translateAbilityName(g.id,g.name,locale);
    if (s) labels.starPower = translateAbilityName(s.id,s.name,locale);
    labels.gears = gears.map(id => translateGearName(id,equipment.gears?.find(item => item.id === id)?.name ?? String(id),locale));
  }
  return <>
    {equipment && <fieldset className="grid min-w-0 gap-3" disabled={!!attached}>
      {!!equipment.gadgets?.length && <label className={styles.field}>{copy.gadgets}
        <select value={gadget} onChange={e => setGadget(e.target.value)}><option value="">—</option>
          {equipment.gadgets.map(g => <option key={g.id} value={g.id}>{translateAbilityName(g.id,g.name,locale)}</option>)}
        </select>
      </label>}
      {!!equipment.starPowers?.length && <label className={styles.field}>{copy.starPowers}
        <select value={power} onChange={e => setPower(e.target.value)}><option value="">—</option>
          {equipment.starPowers.map(s => <option key={s.id} value={s.id}>{translateAbilityName(s.id,s.name,locale)}</option>)}
        </select>
      </label>}
      {!!equipment.gears?.length && <fieldset className="flex flex-wrap gap-3">
        <legend>{copy.gears}</legend>
        {equipment.gears.filter(g => g.id >= 62000000 && g.id <= 62000018).map(g => <label key={g.id}>
          <input type="checkbox" checked={gears.includes(g.id)} disabled={gears.length === 2 && !gears.includes(g.id)}
            onChange={event => setGears(event.target.checked ? [...gears,g.id] : gears.filter(id => id !== g.id))} />
          {" "}{translateGearName(g.id,g.name,locale)}
        </label>)}
      </fieldset>}
    </fieldset>}
    <Projection {...props} source={{card,labels}} attached={attached} composing={composing} setAttached={value => { setAttached(value); compose(true); }} />
    {composing && props.userId && <CommunityForm locale={locale} userId={props.userId} gameCard={attached}
      onSubmitted={id => {
        if (getAccountSnapshot().account?.id === props.userId) router.push(localizedHref(locale,"/community/" + id));
      }} />}
  </>;
}

function Projection({locale, source, userId, capturedAt, onOpenLatest, attached, composing, setAttached}: Props & {
  attached?: GameCard; composing: boolean; setAttached: (value?: GameCard) => void;
}) {
  const router = useRouter();
  const [excluded, exclude] = useState<CommunityShareField[]>([]);
  const available = Object.keys(source.card).filter(key => key !== "kind") as CommunityShareField[];
  const selected = available.filter(key => !excluded.includes(key));
  const attach = async (selection: import("./communityShareCardModel").CommunityShareSelection) => {
    const session = getAccountSnapshot();
    if (!userId || session.account?.id !== userId || !session.account.onboardingComplete) {
      return { error:session.status === "account" ? "ONBOARDING_REQUIRED" : "LOGIN_REQUIRED" };
    }
    setAttached(selectedGameCard(source.card,Object.keys(selection.fields)));
    return { status:"saved" as const };
  };
  return <CommunityShareCard locale={locale} scopeVersion={0}
    result={{ state:"ready", locale, scopeVersion:0, card:{ ...source.card, capturedAt },
      labels:source.labels ?? {}, availableFields:available, selectedFields:selected }}
    onFieldsChange={attached ? undefined : next => exclude(available.filter(key => !next.includes(key)))}
    onSharePost={!composing ? attach : undefined}
    onAttach={composing && !attached ? attach : undefined}
    onSignIn={() => router.push(localizedHref(locale,"/account"))}
    onRemove={attached ? async () => { setAttached(); return { status:"saved" }; } : undefined}
    onSaveImage={async selection => { await saveCardImage(selection); return {status:"saved"}; }}
    onOpenLatest={composing ? undefined : onOpenLatest} />;
}
