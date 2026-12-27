"use client";

import { useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useEarlyInput } from "../../hooks/useEarlyInput";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getCommunityMemberMessages } from "../../i18n/communityMemberMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import type { Locale } from "../../i18n/config";
import CommunityMemberProblem, { type CommunityMemberActionResult, type CommunityMemberRecovery } from "./CommunityMemberProblem";
import { CommunityAvatar, CommunityProfilePreview, type CommunityAvatarSlot } from "./CommunityProfileCard";
import styles from "./CommunityMember.module.css";

export type CommunityProfileDraft = {
  nickname: string;
  bio: string;
  avatarId: string | null;
  favoriteBrawlerId: number | null;
  playerTag: string;
};
export type CommunityProfileVisibility = Record<"avatar" | "bio" | "favoriteBrawler" | "playerTag", boolean>;
type ProfileEdit = { draft: CommunityProfileDraft; visibility: CommunityProfileVisibility };
type ReadyProfile = ProfileEdit & { state: "ready" | "saving"; revision: number; busy?: boolean; error?: string };
export type CommunityProfileEditorResult = { locale: Locale; scopeVersion: number } & (
  | { state: "loading" }
  | { state: "error"; error: string }
  | ReadyProfile
);
export type CommunityProfileEditorProps = CommunityMemberRecovery & {
  locale: Locale;
  scopeVersion: number;
  result?: CommunityProfileEditorResult | null;
  brawlers?: readonly { id: number; name: string }[];
  renderAvatar?: CommunityAvatarSlot;
  onChange: (change: ProfileEdit) => void;
  onSave?: (input: ProfileEdit & { revision: number }) => Promise<CommunityMemberActionResult>;
  onChooseAvatar?: () => void;
  onRemoveAvatar?: () => void;
  onCancel?: () => void;
};

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export default function CommunityProfileEditor(props: CommunityProfileEditorProps) {
  const { locale, scopeVersion, result, onRetry, onSignIn } = props;
  const heading = useId();
  const current = result?.locale === locale && result.scopeVersion === scopeVersion ? result : null;
  return (
    <section className={styles.section} aria-labelledby={heading}>
      <h2 id={heading}>{getCommunityMemberMessages(locale).edit}</h2>
      {(!current || current.state === "loading") && <p role="status">{getCommunityMessages(locale).loading}</p>}
      {current?.state === "error" && <CommunityMemberProblem locale={locale} error={current.error} onRetry={onRetry} onSignIn={onSignIn} />}
      {(current?.state === "ready" || current?.state === "saving") && (
        <ProfileFields key={locale + ":" + scopeVersion} {...props} source={current} />
      )}
    </section>
  );
}

function ProfileFields({
  locale, brawlers, renderAvatar, onChange, onSave, onChooseAvatar, onRemoveAvatar, onCancel,
  onRetry, onSignIn, source,
}: Omit<CommunityProfileEditorProps, "result"> & { source: ReadyProfile }) {
  const { draft, visibility, revision } = source;
  const copy = getCommunityMemberMessages(locale);
  const guest = getCommunityGuestMessages(locale);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<CommunityMemberActionResult | null>(null);
  const inFlight = useRef(false);
  const busy = pending || source.busy || source.state === "saving";
  const hydrated = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const error = feedback ? ("error" in feedback ? feedback.error : undefined) : source.error;
  const requiresAccount = error === "LOGIN_REQUIRED" || error === "ONBOARDING_REQUIRED";
  const form = useRef<HTMLFormElement>(null);
  const bio = useRef<HTMLTextAreaElement>(null);
  const [photoConsent, setPhotoConsent] = useState({ id: draft.avatarId, eligible: true });
  // A replacement photo needs a new choice even if the previous photo was public.
  if (photoConsent.id !== draft.avatarId) setPhotoConsent({ id: draft.avatarId, eligible: false });
  const currentDraft = {
    nickname: draft.nickname, bio: draft.bio, avatarId: draft.avatarId,
    favoriteBrawlerId: draft.favoriteBrawlerId, playerTag: draft.playerTag,
  };

  function edit(change: Partial<CommunityProfileDraft>) {
    setFeedback(null);
    onChange({
      draft: { ...currentDraft, ...change },
      visibility: {
        ...visibility,
        bio: visibility.bio && Boolean(draft.bio.trim()) && Boolean((change.bio ?? draft.bio).trim()),
        favoriteBrawler: visibility.favoriteBrawler && (change.favoriteBrawlerId === undefined || change.favoriteBrawlerId === draft.favoriteBrawlerId),
        playerTag: visibility.playerTag && (change.playerTag === undefined || change.playerTag === draft.playerTag),
      },
    });
  }

  function adoptEarlyFields() {
    const read = (field: string) => form.current?.querySelector<HTMLInputElement | HTMLSelectElement>(
      '[data-profile-field="' + field + '"]',
    )?.value;
    const favorite = read("favorite");
    edit({
      nickname: read("nickname") ?? draft.nickname,
      playerTag: read("playerTag") ?? draft.playerTag,
      bio: bio.current?.value ?? draft.bio,
      favoriteBrawlerId: favorite === undefined ? draft.favoriteBrawlerId : favorite ? Number(favorite) : null,
    });
  }
  const nickname = useEarlyInput(draft.nickname, adoptEarlyFields);
  const playerTag = useEarlyInput(draft.playerTag, adoptEarlyFields);
  function chooseBrawler(value: string) {
    edit({ favoriteBrawlerId: value ? Number(value) : null });
  }
  const brawler = useEarlyInput<HTMLSelectElement>(String(draft.favoriteBrawlerId ?? ""), adoptEarlyFields);
  const adoptBio = useEffectEvent(() => {
    const value = bio.current?.value;
    if (value !== undefined && value !== draft.bio) adoptEarlyFields();
  });
  useEffect(() => { adoptBio(); }, []);
  const toggles = [
    ["avatar", copy.photo, Boolean(draft.avatarId)],
    ["bio", copy.bio, Boolean(draft.bio.trim())],
    ["favoriteBrawler", copy.favorite, draft.favoriteBrawlerId != null],
    ["playerTag", copy.playerTag, Boolean(draft.playerTag.trim())],
  ] as const;
  const allowed = { avatar: false, bio: false, favoriteBrawler: false, playerTag: false };
  for (const [field, , present] of toggles) allowed[field] = present && visibility[field];
  allowed.avatar &&= photoConsent.id === draft.avatarId && photoConsent.eligible;
  const favoriteBrawlerName = brawlers?.find(item => item.id === draft.favoriteBrawlerId)?.name;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || !onSave || busy || requiresAccount || inFlight.current || !draft.nickname.trim()) return;
    inFlight.current = true;
    setPending(true);
    setFeedback(null);
    try {
      setFeedback(await onSave({ draft: currentDraft, visibility: allowed, revision }));
    } catch {
      setFeedback({ error: "COMMUNITY_UNAVAILABLE" });
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (error === "NOT_FOUND") return <CommunityMemberProblem locale={locale} error={error} />;
  return (
    <form ref={form} className={styles.form} method="post" onSubmit={save}>
      <fieldset className={styles.fieldset} disabled={busy || requiresAccount}>
        <label className={styles.field}>{guest.alias}
          <input ref={nickname} data-profile-field="nickname" value={draft.nickname} onChange={event => edit({ nickname: event.target.value })} required />
        </label>
        <label className={styles.field}>{copy.bio}
          <textarea ref={bio} rows={3} value={draft.bio} onChange={event => edit({ bio: event.target.value })} />
        </label>
        <label className={styles.field}>{copy.favorite}
          <select ref={brawler} data-profile-field="favorite" value={draft.favoriteBrawlerId ?? ""} onChange={event => chooseBrawler(event.target.value)}>
            <option value="">{copy.none}</option>
            {draft.favoriteBrawlerId != null && !favoriteBrawlerName && <option value={draft.favoriteBrawlerId}>{draft.favoriteBrawlerId}</option>}
            {brawlers?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className={styles.field}>{copy.playerTag}
          <input ref={playerTag} data-profile-field="playerTag" value={draft.playerTag} spellCheck={false} autoComplete="off"
            onChange={event => edit({ playerTag: event.target.value })} />
        </label>
        <div className={styles.controls}>
          <CommunityAvatar key={draft.avatarId ?? ""} avatarId={draft.avatarId} nickname={draft.nickname} label={copy.photo} renderAvatar={renderAvatar} />
          {onChooseAvatar && <button type="button" onClick={onChooseAvatar}>{copy.choosePhoto}</button>}
          {onRemoveAvatar && draft.avatarId && <button type="button" onClick={onRemoveAvatar}>{copy.removePhoto}</button>}
        </div>
        <fieldset className={styles.visibility}>
          <legend>{copy.visibility}</legend>
          <div className={styles.options}>
            {toggles.map(([field, label, present]) => (
              <label key={field} className={styles.option}>
                <input type="checkbox" disabled={!present} checked={allowed[field]}
                  onChange={event => {
                    setFeedback(null);
                    const checked = event.target.checked;
                    if (field === "avatar") setPhotoConsent({ id: draft.avatarId, eligible: checked });
                    onChange({ draft: currentDraft, visibility: { ...allowed, [field]: checked } });
                  }} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </fieldset>
      <h3>{copy.preview}</h3>
      <CommunityProfilePreview locale={locale} renderAvatar={renderAvatar} favoriteBrawlerName={favoriteBrawlerName}
        profile={{
          nickname: draft.nickname, bio: allowed.bio ? draft.bio : undefined, avatarId: allowed.avatar ? draft.avatarId : undefined,
          favoriteBrawlerId: allowed.favoriteBrawler ? draft.favoriteBrawlerId : undefined,
          playerTag: allowed.playerTag ? draft.playerTag : undefined,
        }} />
      <div className={styles.controls}>
        {onSave && <button className={styles.primary} type="submit"
          disabled={!hydrated || busy || requiresAccount || !draft.nickname.trim()}>{guest.save}</button>}
        {onCancel && <button type="button" disabled={busy} onClick={onCancel}>{guest.cancel}</button>}
      </div>
      {busy && <p role="status">{getCommunityMessages(locale).loading}</p>}
      {error && <CommunityMemberProblem locale={locale} error={error} onRetry={!busy && onRetry ? () => { setFeedback(null); onRetry(); } : undefined} onSignIn={onSignIn} />}
      {feedback && "status" in feedback && <p role="status">{copy.saved}</p>}
    </form>
  );
}
