"use client";

import { useId, useState, type ReactNode } from "react";
import { getCommunityMemberMessages } from "../../i18n/communityMemberMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import type { Locale } from "../../i18n/config";
import CommunityMemberProblem, { type CommunityMemberRecovery } from "./CommunityMemberProblem";
import styles from "./CommunityMember.module.css";

type ProfileFields = {
  nickname: string;
  avatarId?: string | null;
  bio?: string;
  favoriteBrawlerId?: number | null;
  playerTag?: string;
};

export type CommunityPublicProfile = ProfileFields & { publicId: string };
export type CommunityAvatarSlot = (id: string, onError: () => void) => ReactNode;
type Presentation = {
  locale: Locale;
  favoriteBrawlerName?: string;
  renderAvatar?: CommunityAvatarSlot;
};

export type CommunityProfileCardProps = Presentation & CommunityMemberRecovery & {
  publicId: string;
  state: "loading" | "ready" | "saving" | "error";
  profile?: CommunityPublicProfile | null;
  error?: string;
};

export default function CommunityProfileCard({
  publicId, state, profile, error, onRetry, onSignIn, ...presentation
}: CommunityProfileCardProps) {
  const heading = useId();
  const { locale } = presentation;
  const loadingLabel = getCommunityMessages(locale).loading;
  const known = profile?.publicId === publicId;
  const unavailable = state === "error" || error === "NOT_FOUND";
  return (
    <section className={styles.section} aria-labelledby={heading}>
      <h2 id={heading}>{getCommunityMemberMessages(locale).profile}</h2>
      {unavailable ? (
        <CommunityMemberProblem locale={locale} error={error ?? "COMMUNITY_UNAVAILABLE"} onRetry={onRetry} onSignIn={onSignIn} />
      ) : state === "loading" || !known ? (
        <p role="status">{loadingLabel}</p>
      ) : <>
        <CommunityProfilePreview {...presentation} key={publicId} profile={profile} />
        {state === "saving" && <p role="status">{loadingLabel}</p>}
      </>}
    </section>
  );
}

export function CommunityProfilePreview({
  profile, locale, renderAvatar, favoriteBrawlerName,
}: Presentation & { profile: ProfileFields }) {
  const heading = useId();
  const copy = getCommunityMemberMessages(locale);
  return (
    <article className={styles.profile} aria-labelledby={heading}>
      <div className={styles.heading}>
        <CommunityAvatar key={profile.avatarId ?? ""} avatarId={profile.avatarId} nickname={profile.nickname}
          label={copy.photo} renderAvatar={renderAvatar} />
        <h3 id={heading}><bdi>{profile.nickname}</bdi></h3>
      </div>
      {profile.bio && <p className={styles.bio}>{profile.bio}</p>}
      {(profile.favoriteBrawlerId != null || profile.playerTag) && (
        <dl className={styles.values}>
          {profile.favoriteBrawlerId != null && (
            <div><dt>{copy.favorite}</dt><dd>{favoriteBrawlerName || profile.favoriteBrawlerId}</dd></div>
          )}
          {profile.playerTag && <div><dt>{copy.playerTag}</dt><dd><bdi>{profile.playerTag}</bdi></dd></div>}
        </dl>
      )}
    </article>
  );
}

export function CommunityAvatar({ avatarId, nickname, label, renderAvatar }: {
  avatarId?: string | null; nickname: string; label: string; renderAvatar?: CommunityAvatarSlot;
}) {
  const [failed, setFailed] = useState(false);
  const slot = avatarId && !failed ? renderAvatar?.(avatarId, () => setFailed(true)) : null;
  return (
    <div className={styles.avatar} role={slot ? "img" : undefined} aria-label={slot ? label : undefined} aria-hidden={!slot}>
      {slot || (Array.from(nickname.trim())[0] ?? "·")}
    </div>
  );
}
