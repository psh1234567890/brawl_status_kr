"use client";

import Link from "./AppLink";
import { useMemo, useState, type ReactNode } from "react";
import { useEarlyInput } from "../hooks/useEarlyInput";
import { localizedHref, numberLocales, type Locale } from "../i18n/config";
import { getCatalogPageMessages } from "../i18n/catalogPageMessages";
import {
  formatBrawlerResultCount,
  getBrawlerBrowserMessages,
} from "../i18n/brawlerBrowserMessages";
import BrawlerPortrait from "./BrawlerPortrait";
import StatSymbol from "./StatSymbol";
import styles from "./BrawlersBrowser.module.css";

export type BrawlerBrowserItem = {
  id: number;
  name: string;
  displayName: string;
  displayRarity: string;
  displayClass: string;
  imageUrl?: string;
  imageUrl2?: string;
  avatarId?: number;
  description?: string;
  rarityName?: string;
  className?: string;
};

export default function BrawlersBrowser({
  brawlers,
  locale,
  summary,
}: {
  brawlers: BrawlerBrowserItem[];
  locale: Locale;
  summary?: ReactNode;
}) {
  const browserCopy = getBrawlerBrowserMessages(locale);
  const catalogCopy = getCatalogPageMessages(locale).brawlers.list;
  const [query, setQuery] = useState("");
  const searchField = useEarlyInput(query, setQuery);
  const [rarity, setRarity] = useState("");
  const [className, setClassName] = useState("");

  const { rarities, classes } = useMemo(() => {
    const rarityLabels = new Map<string, string>();
    const classLabels = new Map<string, string>();
    for (const item of brawlers) {
      if (item.rarityName) rarityLabels.set(item.rarityName, item.displayRarity);
      if (item.className) classLabels.set(item.className, item.displayClass);
    }
    const sorted = (labels: Map<string, string>) =>
      [...labels].sort(([, a], [, b]) => a.localeCompare(b, numberLocales[locale]));
    return { rarities: sorted(rarityLabels), classes: sorted(classLabels) };
  }, [brawlers, locale]);

  const filteredBrawlers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase(numberLocales[locale]);

    return brawlers.filter((brawler) => {
      if (rarity && brawler.rarityName !== rarity) return false;
      if (className && brawler.className !== className) return false;
      if (!normalizedQuery) return true;

      const localizedName = brawler.displayName.toLocaleLowerCase(
        numberLocales[locale],
      );
      const rawName = brawler.name.toLowerCase();
      return localizedName.includes(normalizedQuery) || rawName.includes(normalizedQuery);
    });
  }, [brawlers, className, locale, query, rarity]);

  return (
    <div className="flex flex-col gap-4">
      <section className={styles.filters + " rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4"}>
        <label className="sr-only" htmlFor="brawler-search">
          {browserCopy.searchAria}
        </label>
        <input
          id="brawler-search"
          ref={searchField}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={browserCopy.searchPlaceholder}
          enterKeyHint="search"
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base font-bold text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
        />

        <label className="sr-only" htmlFor="brawler-rarity-filter">
          {browserCopy.rarityFilterAria}
        </label>
        <select
          id="brawler-rarity-filter"
          value={rarity}
          onChange={(event) => setRarity(event.target.value)}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
        >
          <option value="">{browserCopy.allRarities}</option>
          {rarities.map(([rarityName, label]) => (
            <option key={rarityName} value={rarityName}>
              {label}
            </option>
          ))}
        </select>

        <label className="sr-only" htmlFor="brawler-class-filter">
          {browserCopy.classFilterAria}
        </label>
        <select
          id="brawler-class-filter"
          value={className}
          onChange={(event) => setClassName(event.target.value)}
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-bold text-slate-900 outline-none transition-colors focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
        >
          <option value="">{browserCopy.allClasses}</option>
          {classes.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>

        <p className={styles.count + " text-sm font-black text-slate-500"} aria-live="polite">
          {formatBrawlerResultCount(locale, filteredBrawlers.length)}
        </p>
      </section>

      {summary}
      {filteredBrawlers.length ? (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredBrawlers.map((brawler, index) => {
            const displayName = brawler.displayName;
            const description = brawler.description;

            return (
              <article
                key={brawler.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-4">
                  <BrawlerPortrait
                    brawler={brawler}
                    alt={displayName}
                    width={72}
                    height={72}
                    loading={index < 4 ? "eager" : "lazy"}
                    sizes="64px"
                    className="h-16 w-16 shrink-0 rounded-md bg-blue-50 object-contain"
                  />
                  <div className="min-w-0">
                    <h2 className="text-lg font-black text-slate-900 [overflow-wrap:anywhere]">
                      {displayName}
                    </h2>
                    <p className="flex items-center gap-1 text-xs font-bold text-blue-600">
                      <StatSymbol kind="star" size={13} />
                      {brawler.displayRarity || catalogCopy.unknown}
                    </p>
                    <p className="text-xs font-bold text-slate-400">
                      {brawler.displayClass || "-"}
                    </p>
                  </div>
                </div>
                <p className="mt-3 line-clamp-3 text-sm font-medium leading-6 text-slate-500">
                  {description || catalogCopy.noDescription}
                </p>
                <Link
                  href={localizedHref(locale, "/brawlers/" + brawler.id)}
                  className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-4 py-2 text-xs font-black text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  {catalogCopy.detailView}
                </Link>
              </article>
            );
          })}
        </section>
      ) : (
        <div
          role="status"
          className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm font-bold text-slate-500"
        >
          {browserCopy.noResults}
        </div>
      )}
    </div>
  );
}
