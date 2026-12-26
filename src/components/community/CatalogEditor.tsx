"use client";

import { useState } from "react";
import { CommunityForm, CommunityGate, GuestEditor, useCommunityRead } from "./Community";
import type { PanelProps } from "./CatalogPanel";
import type { CommunityCatalogTab } from "./CommunityCatalogDiscussion";
import { getCommunityCatalogMessages } from "../../i18n/communityCatalogMessages";
import { getCatalogPageMessages } from "../../i18n/catalogPageMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import { getCommunityListingMessages } from "../../i18n/communityListingMessages";
import styles from "./community.module.css";

type Props = PanelProps & {
  tab: CommunityCatalogTab; postId?: string; onSaved: () => void; onMissing: () => void; onCancel: () => void;
};
export default function CatalogEditor({ locale, target, tab, postId, guest, userId, onSaved, onMissing, onCancel }: Props) {
  const [id, setId] = useState("");
  const [topic, setTopic] = useState("discussion");
  const showPicker = target.kind === "map" && !postId && (guest || !!userId);
  const choices = useCommunityRead<{ choices: { id: number; name: string }[] }>(
    showPicker ? "/api/community/catalog/brawlers?locale=" + locale : null, "public");
  if (!guest && !userId) return <CommunityGate locale={locale} />;
  const labels = getCommunityCatalogMessages(locale);
  const catalog = postId ? undefined : target.kind === "brawler"
    ? { brawlerIds: [target.brawlerId], brawlerTopic: tab }
    : { mapId: target.mapId, modeId: target.modeId, mapTopic: tab,
        ...(id ? { brawlerIds: [Number(id)], brawlerTopic: topic } : {}) };
  const common = { locale, catalog, onMissing: postId ? onMissing : undefined };
  return <div className="grid min-w-0 gap-3">
    {showPicker && <>
      {choices.error && <button className={styles.secondary} type="button" onClick={choices.refresh}>
        {getCommunityMessages(locale).unavailable} · {getCommunityListingMessages(locale).retry}</button>}
      <label className={styles.field}>{getCatalogPageMessages(locale).brawlers.metadata.detailNameFallback}
        <select value={id} disabled={!choices.data} onChange={e => setId(e.target.value)}>
          <option value="">{choices.loading ? getCommunityMessages(locale).loading : "—"}</option>
          {choices.data?.choices.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      </label>
      {id && <label className={styles.field}>{labels.brawlerCommunity}
        <select value={topic} onChange={e => setTopic(e.target.value)}>
          {(["setup","discussion","counter"] as const).map(t => <option key={t} value={t}>{labels[t]}</option>)}
        </select>
      </label>}
    </>}
    {userId ? <CommunityForm {...common} userId={userId} postId={postId} onSubmitted={onSaved} />
      : <GuestEditor {...common} onSaved={onSaved} onCancel={onCancel} form={postId
          ? { mode: "comment", postId } : { mode: "post", category: tab === "guide" || tab === "setup" ? "guide" : "free" }} />}
  </div>;
}
