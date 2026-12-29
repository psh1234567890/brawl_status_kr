"use client";

import { useEffect, useRef, type RefObject } from "react";
import { getBrandMessages } from "../../i18n/brandMessages";
import { localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { formatItems } from "../../i18n/formatters";
import { getMessages } from "../../i18n/messages";
import { profileReturnMessages } from "../../i18n/profileReturnMessages";
import { sendUsageEvent } from "../../utils/clientUsage";
import { normalizePlayerTag } from "../../utils/playerTag";
import type { CachedPublicProfile } from "../../utils/publicProfileCache";
import AppLink from "../AppLink";
import MyTagSearchButton from "../account/MyTagSearchButton";
import StatSymbol, { type StatSymbolKind } from "../StatSymbol";
import styles from "./HomeSearchControls.module.css";

type HomeSearchControlsProps = {
  locale: Locale;
  tag: string;
  field: RefObject<HTMLInputElement | null>;
  loadingTag: string | null;
  showHelp: boolean;
  favorites: readonly string[];
  recents: readonly string[];
  profiles: readonly CachedPublicProfile[];
  onTagChange: (tag: string) => void;
  onSearch: (tag: string) => void;
};

export function HomeSearchControls({
  locale, tag, field, loadingTag, showHelp, favorites, recents, profiles, onTagChange, onSearch,
}: HomeSearchControlsProps) {
  const loading = loadingTag !== null;
  const brand = getBrandMessages(locale);
  const copy = getMessages(locale).home;
  const savedProfiles = new Map(profiles.map(profile => [profile.tag, profile]));
  const groups = [
    { label: copy.favorites, tags: favorites },
    { label: copy.recentSearches, tags: recents },
  ];

  return <div className={styles.controls}>
    <form className={styles.form} action={localizedHref(locale, "/")} onSubmit={event => {
      event.preventDefault();
      onSearch(field.current?.value ?? tag);
    }}>
      <input ref={field} name="tag" value={tag} onChange={event => onTagChange(event.target.value)}
        aria-label={copy.playerTag} placeholder={copy.playerTagPlaceholder}
        maxLength={16} autoComplete="off" autoCorrect="off" autoCapitalize="characters" enterKeyHint="search" spellCheck={false} />
      <button type="submit" disabled={loading}>{loading ? copy.searching : copy.search}</button>
    </form>
    <MyTagSearchButton locale={locale} loading={loading} onSearch={onSearch} />
    {showHelp && <details className={styles.help}>
      <summary>{brand.tagHelp}</summary>
      <p>{brand.tagHelpBody}</p><p>{copy.searchEvery25Body}</p>
    </details>}
    {(favorites.length > 0 || recents.length > 0) && <div className={styles.history}>
      {groups.filter(group => group.tags.length > 0).map(({ label, tags }) =>
        <section key={label} className={styles.group} aria-label={label}>
          <h2>{label} <span>{formatItems(locale, tags.length)}</span></h2>
          <ul>
            {tags.map(savedTag => {
              const normalizedTag = normalizePlayerTag(savedTag);
              const profile = savedProfiles.get(normalizedTag);
              const lastChecked = profile && new Date(profile.checkedAt);
              return <li key={savedTag}>
                <button type="button" disabled={loadingTag === normalizedTag} title={lastChecked
                  ? profileReturnMessages[locale].local + " · " + lastChecked.toLocaleString(numberLocales[locale])
                  : undefined}
                onClick={() => { sendUsageEvent("profile_reopen"); onSearch(savedTag); }}>
                  {profile && <span><bdi>{profile.name}</bdi> · {profile.trophies.toLocaleString(numberLocales[locale])}</span>}
                  <small>{savedTag}</small>
                </button>
              </li>;
            })}
          </ul>
        </section>)}
    </div>}
  </div>;
}

export function HomeBottomNavigation({ locale, activeHref = "/" }: { locale: Locale; activeHref?: string }) {
  const { home, common } = getMessages(locale);
  const slot = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);

  useEffect(() => {
    const spacer = slot.current;
    const bar = navigation.current;
    if (!spacer || !bar || typeof ResizeObserver !== "function") return;
    const resize = new ResizeObserver(() => {
      spacer.style.setProperty("--mobile-nav-height", Math.ceil(bar.getBoundingClientRect().height) + "px");
    });
    resize.observe(bar);
    return () => resize.disconnect();
  }, []);
  const destinations: { href: string; label: string; icon: StatSymbolKind }[] = [
    { href: "/", label: home.mobileHome, icon: "search" },
    { href: "/meta", label: home.mobileMeta, icon: "target" },
    { href: "/minigames", label: common.minigames, icon: "gamepad" },
    { href: "/brawlers", label: common.brawlers, icon: "star" },
  ];
  return <div ref={slot} className={styles.bottomSlot}>
    <nav ref={navigation} className={styles.bottom} aria-label={home.mobileNav}>
      {destinations.map(({ href, label, icon }) =>
        <AppLink key={href} href={localizedHref(locale, href)} aria-current={href === activeHref ? "page" : undefined}>
          <StatSymbol kind={icon} size={20} />
          <span>{label}</span>
        </AppLink>)}
    </nav>
  </div>;
}
