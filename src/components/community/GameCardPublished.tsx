"use client";

import { localizedHref, type Locale } from "../../i18n/config";
import type { GameLabels, SavedGameCard } from "../../utils/communityGameCard";
import CommunityShareCard, { type CommunityShareActionResult } from "./CommunityShareCard";
import type { CommunityShareField, CommunityShareSelection } from "./communityShareCardModel";
import { saveCardImage } from "./GameCardImage";

type Props = { locale: Locale; id: string; card: SavedGameCard; labels?: GameLabels; onUnavailable: () => void };

export default function GameCardPublished({ locale, id, card, labels, onUnavailable }: Props) {
  const fields = Object.keys(card).filter(k => k !== "kind" && k !== "capturedAt") as CommunityShareField[];
  async function exportCard(selection: CommunityShareSelection, image: boolean): Promise<CommunityShareActionResult> {
    try {
      const response = await fetch("/api/community/posts/" + id + "/card", { cache:"no-store", credentials:"omit" });
      if (response.status === 404) return { error:"NOT_FOUND" };
      if (!response.ok) return { error:"COMMUNITY_UNAVAILABLE" };
      const current = (await response.json()).gameCard;
      if (!current || current.kind !== card.kind || current.capturedAt !== card.capturedAt ||
        Object.keys(current).length !== fields.length + 2 ||
        fields.some(k => JSON.stringify(current[k]) !== JSON.stringify(selection.fields[k]))) return { error:"NOT_FOUND" };
      if (image) await saveCardImage(selection);
      else await navigator.clipboard.writeText(new URL(localizedHref(locale, "/community/" + id), location.origin).href);
      return { status:"saved" };
    } catch { return { error:image ? "IMAGE_FAILED" : "COPY_FAILED" }; }
  }
  return <CommunityShareCard locale={locale} scopeVersion={0}
    result={{ locale, scopeVersion:0, state:"ready", card, labels:labels ?? {},
      availableFields:fields, selectedFields:fields, confirmedPublicFields:fields }}
    onCopyLink={selection => exportCard(selection,false)} onSaveImage={selection => exportCard(selection,true)}
    onUnavailable={onUnavailable} />;
}
