"use client";

import GameCardSlot from "./community/GameCardSlot";

import { useEffect } from "react";
import { numberLocales, type Locale } from "../i18n/config";
import { getComponentMessages } from "../i18n/componentMessages";
import {
  formatBattles,
  formatCurrentBrawlerLine,
  formatDefaultSkin,
  formatNoneOwned,
  formatOwnedCount,
  formatTopMode,
  formatWins,
} from "../i18n/formatters";
import type {
  BrawlAbility,
  Brawler,
  BrawlerStat,
  PlayerOwnedSkin,
  PlayerSkinInventoryResponse,
  PlayerSkinInventoryStatus,
} from "../types/brawl";
import {
  translateAbilityName,
  translateBrawlerName,
  translateGearName,
  translateModeName,
  translateSkinName,
} from "../utils/brawlTranslations";
import BrawlImage from "./BrawlImage";
import StatSymbol from "./StatSymbol";
import type { StatSymbolKind } from "./StatSymbol";
import { getHyperchargeImageUrl } from "../utils/hyperchargeImages";

interface BrawlerDetailsModalProps {
  brawler: Brawler;
  externalSkins?: PlayerOwnedSkin[];
  skinInventoryCoverage?: "equipped" | "owned";
  skinSupplementalStatus?: PlayerSkinInventoryResponse["supplementalStatus"];
  skinInventoryStatus?: PlayerSkinInventoryStatus;
  skinInventoryError?: string;
  recentStat: BrawlerStat & { topMode: string };
  dbStat?: BrawlerStat;
  /** Wording to show instead of each card's figures while they load or after they failed to load. */
  recentStatPending?: string;
  dbStatPending?: string;
  onClose: () => void;
  locale?: Locale;
}

export default function BrawlerDetailsModal({
  brawler,
  externalSkins = [],
  skinInventoryCoverage,
  skinSupplementalStatus,
  skinInventoryStatus = "idle",
  skinInventoryError = "",
  recentStat,
  dbStat,
  recentStatPending,
  dbStatPending,
  onClose,
  locale = "ko",
}: BrawlerDetailsModalProps) {
  useCloseOnEscape(onClose);
  const copy = getComponentMessages(locale).brawlerDetails;
  const ownedSkins = getOwnedSkins(brawler, externalSkins, locale);
  const displayName = translateBrawlerName(brawler.name, locale);
  const isSkinLoading = skinInventoryStatus === "loading";
  const hasSkinError = skinInventoryStatus === "error";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="brawler-dialog-title"
        className="relative max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:max-w-2xl sm:rounded-xl sm:p-6"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={copy.close}
          className="absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-xl font-black text-slate-700 transition-colors hover:bg-slate-200"
        >
          ×
        </button>

        <div className="flex items-center gap-4 pr-12">
          <BrawlImage
            src={`https://cdn.brawlify.com/brawlers/borders/${brawler.id}.png`}
            alt={displayName}
            width={96}
            height={96}
            fallbackText={displayName.slice(0, 1)}
            className="h-20 w-20 shrink-0 rounded-xl border border-slate-200 bg-slate-50 object-cover sm:h-24 sm:w-24"
          />
          <div className="min-w-0">
            <h2 id="brawler-dialog-title" className="text-2xl font-black text-slate-950 [overflow-wrap:anywhere] sm:text-3xl">
              {displayName}
            </h2>
            <p className="mt-1 flex items-start gap-1 text-sm font-bold text-slate-500">
              <StatSymbol kind="trophy" size={15} className="mt-0.5" />
              <span className="min-w-0 [overflow-wrap:anywhere] [word-break:keep-all]">{formatCurrentBrawlerLine(locale, brawler.trophies.toLocaleString(numberLocales[locale]), brawler.power)}</span>
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          <MiniMetric label={copy.highestTrophies} value={brawler.highestTrophies.toLocaleString(numberLocales[locale])} icon="trophy" />
          <MiniMetric label={copy.gadgets} value={formatOwnedCount(locale, brawler.gadgets?.length ?? 0)} icon="gadget" />
          <MiniMetric label={copy.starPowers} value={formatOwnedCount(locale, brawler.starPowers?.length ?? 0)} icon="super" />
        </div>

        <GameCardSlot locale={locale} sources={[
          {card:{ kind:"brawler", brawlerId:brawler.id }, labels:{ brawler:displayName }},
          {card:{ kind:"build", brawlerId:brawler.id }, labels:{ brawler:displayName },
            equipment:{ gadgets:brawler.gadgets, starPowers:brawler.starPowers, gears:brawler.gears }},
        ]} />
        <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="min-w-0 space-y-4">
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-black text-slate-950">{copy.skins}</h3>
                <span className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-black text-slate-600">
                  {formatOwnedCount(locale, ownedSkins.length)}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
                <BrawlImage
                  src={`https://cdn.brawlify.com/brawlers/borders/${brawler.id}.png`}
                  alt={brawler.skin ? translateSkinName(brawler.skin.id, brawler.skin.name, locale) : displayName}
                  width={48}
                  height={48}
                  fallbackText={displayName.slice(0, 1)}
                  className="h-12 w-12 shrink-0 rounded-lg bg-slate-50 object-cover"
                  title={copy.skinImageFallback}
                />
                <div className="min-w-0">
                  <p className="text-sm font-black text-slate-900 [overflow-wrap:anywhere]">
                    {brawler.skin
                      ? translateSkinName(brawler.skin.id, brawler.skin.name, locale)
                      : copy.defaultSkin}
                  </p>
                  <p className="mt-1 text-xs font-bold text-slate-500">{copy.equippedInfo}</p>
                </div>
              </div>

              {ownedSkins.length ? (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ownedSkins.map((skin) => (
                    <div
                      key={skin.key}
                      className={`rounded-lg border px-3 py-2 text-sm font-bold ${
                        skin.isEquipped
                          ? "border-blue-200 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-white text-slate-700"
                      }`}
                      title={skin.name}
                    >
                      <span className="line-clamp-2">
                        {formatSkinName(skin, displayName, brawler.name, locale)}
                      </span>
                      <span className="mt-1 block text-[11px] font-black text-slate-400">
                        {skin.source === "official" ? copy.officialApi : copy.brawlaceLookup}
                      </span>
                      {skin.isEquipped ? (
                        <span className="mt-1 block text-[11px] font-black text-blue-600">
                          {copy.equipped}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white p-3 text-xs font-bold text-slate-500">
                  {isSkinLoading
                    ? copy.skinLoading
                    : skinInventoryStatus === "idle"
                      ? copy.skinNotLoaded
                      : hasSkinError
                      ? copy.skinPartial
                      : copy.noOwnedSkins}
                </p>
              )}

              {hasSkinError ? (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-black text-amber-700">
                  {locale === "ko" && skinInventoryError ? skinInventoryError : copy.skinLookupFailed}
                </p>
              ) : null}

              {skinInventoryStatus === "ready" && skinSupplementalStatus === "unavailable" ? (
                <p role="status" className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-black text-amber-700">
                  {copy.skinPartial}
                </p>
              ) : null}

              {skinInventoryStatus === "ready" && skinInventoryCoverage === "equipped" ? (
                <p className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs font-black text-blue-700">
                  {copy.skinEquippedOnly}
                </p>
              ) : null}

              {skinInventoryStatus === "ready" && skinSupplementalStatus === "stale" ? (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs font-black text-amber-700">
                  {copy.skinStale}
                </p>
              ) : null}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="mb-3 text-sm font-black text-slate-950">{copy.ownedEquipment}</h3>
              <div className="grid gap-4">
                <AbilityGroup label={copy.gadgets} abilities={brawler.gadgets} imageType="gadgets" tone="green" locale={locale} emptyText={formatNoneOwned(locale, copy.gadgets)} />
                <AbilityGroup label={copy.starPowers} abilities={brawler.starPowers} imageType="star-powers" tone="amber" locale={locale} emptyText={formatNoneOwned(locale, copy.starPowers)} />
                <AbilityGroup label={copy.hypercharge} abilities={brawler.hyperCharges} imageType="hypercharges" tone="violet" locale={locale} emptyText={formatNoneOwned(locale, copy.hypercharge)} />
                <GearGroup brawler={brawler} locale={locale} />
              </div>
            </section>
          </div>

          <aside className="space-y-3">
            {brawler.buffies ? (
              <section className="rounded-xl border border-slate-200 bg-white p-4">
                <h3 className="mb-3 text-sm font-black text-slate-950">{copy.buffieStatus}</h3>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    [copy.gadgets, brawler.buffies.gadget],
                    [copy.starPowers, brawler.buffies.starPower],
                    [copy.hyperShort, brawler.buffies.hyperCharge],
                  ].map(([label, active]) => (
                    <span
                      key={String(label)}
                      className={`rounded-lg border px-2 py-2 text-center text-xs font-black ${
                        active
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-50 text-slate-400"
                      }`}
                    >
                      {label}
                    </span>
                  ))}
                </div>
              </section>
            ) : null}

            <StatsCard
              title={copy.recentStats}
              stat={recentStat}
              extra={recentStat.plays > 0 ? formatTopMode(locale, translateModeName(recentStat.topMode, locale)) : undefined}
              pending={recentStatPending}
              locale={locale}
            />
            <StatsCard title={copy.dbStats} stat={dbStat} pending={dbStatPending} locale={locale} />
          </aside>
        </div>
      </section>
    </div>
  );
}

type DisplaySkin = {
  id?: number;
  isEquipped: boolean;
  key: string;
  name: string;
  source: "official" | "brawlace";
};

function getOwnedSkins(
  brawler: Brawler,
  externalSkins: PlayerOwnedSkin[],
  locale: Locale,
) {
  const byKey = new Map<string, DisplaySkin>();
  const knownNames = new Set<string>();

  for (const skin of brawler.skins ?? []) {
    const normalizedName = normalizeSkinName(skin.name);
    knownNames.add(normalizedName);
    byKey.set(`id:${skin.id}`, {
      id: skin.id,
      isEquipped: brawler.skin?.id === skin.id,
      key: `id:${skin.id}`,
      name: skin.name,
      source: "official",
    });
  }

  if (brawler.skin) {
    knownNames.add(normalizeSkinName(brawler.skin.name));
    byKey.set(`id:${brawler.skin.id}`, {
      id: brawler.skin.id,
      isEquipped: true,
      key: `id:${brawler.skin.id}`,
      name: brawler.skin.name,
      source: "official",
    });
  }

  for (const skin of externalSkins) {
    const normalizedName = normalizeSkinName(skin.name);
    if (knownNames.has(normalizedName)) continue;
    knownNames.add(normalizedName);
    byKey.set(`name:${normalizedName}`, {
      id: skin.id,
      isEquipped:
        brawler.skin !== undefined &&
        normalizedName === normalizeSkinName(brawler.skin.name),
      key: `name:${normalizedName}`,
      name: skin.name,
      source: skin.source,
    });
  }

  return [...byKey.values()].sort((left, right) =>
    formatSkinName(left, translateBrawlerName(brawler.name, locale), brawler.name, locale).localeCompare(
      formatSkinName(right, translateBrawlerName(brawler.name, locale), brawler.name, locale),
      numberLocales[locale],
    ),
  );
}

function formatSkinName(
  skin: DisplaySkin,
  displayBrawlerName: string,
  brawlerName: string,
  locale: Locale,
) {
  if (skin.id !== undefined) return translateSkinName(skin.id, skin.name, locale);
  if (normalizeSkinName(skin.name) === normalizeSkinName(brawlerName)) {
    return formatDefaultSkin(locale, displayBrawlerName);
  }
  return toTitleCase(skin.name);
}

function normalizeSkinName(value: string) {
  return value
    .toUpperCase()
    .replace(/&/g, "AND")
    .replace(/[^A-Z0-9]+/g, "");
}

function toTitleCase(value: string) {
  return value
    .toLowerCase()
    .split(" ")
    .filter(Boolean)
    .map((word) => {
      if (/^[ivx]+$/i.test(word)) return word.toUpperCase();
      return `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;
    })
    .join(" ");
}

function MiniMetric({ label, value, icon }: { label: string; value: string; icon: StatSymbolKind }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-black text-slate-500">{label}</p>
      <p className="mt-1 flex min-w-0 items-center gap-1.5 text-lg font-black text-slate-950"><StatSymbol kind={icon} size={17} className="text-blue-600" /><span className="min-w-0 [overflow-wrap:anywhere]">{value}</span></p>
    </div>
  );
}

function AbilityGroup({
  label,
  abilities,
  imageType,
  tone,
  locale,
  emptyText,
}: {
  label: string;
  abilities?: BrawlAbility[];
  imageType: string;
  tone: "green" | "amber" | "violet";
  locale: Locale;
  emptyText: string;
}) {
  const toneClass = {
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
    violet: "bg-violet-50 text-violet-700",
  }[tone];

  return (
    <div>
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-black text-slate-500">
        <StatSymbol kind={imageType === "gadgets" ? "gadget" : imageType === "star-powers" ? "super" : "hyper"} size={15} />
        {label}
      </h4>
      {abilities?.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {abilities.map((ability) => {
            const isHypercharge = imageType === "hypercharges";
            const imageUrl = isHypercharge
              ? getHyperchargeImageUrl(ability.id)
              : `https://cdn.brawlify.com/${imageType}/regular/${ability.id}.png`;
            return (
              <div key={ability.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
                {imageUrl ? (
                  <BrawlImage
                    src={imageUrl}
                    alt={ability.name}
                    width={36}
                    height={36}
                    fallbackText={label.slice(0, 1)}
                    fallbackContent={isHypercharge ? <StatSymbol kind="hyper" size={25} /> : undefined}
                    className={`h-9 w-9 shrink-0 rounded-lg ${toneClass}`}
                  />
                ) : (
                  <span aria-label={ability.name} className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${toneClass}`}>
                    <StatSymbol kind="hyper" size={25} />
                  </span>
                )}
                <span className="min-w-0 text-sm font-black text-slate-800 [overflow-wrap:anywhere]">
                  {translateAbilityName(ability.id, ability.name, locale)}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs font-bold text-slate-400">
          {emptyText}
        </p>
      )}
    </div>
  );
}

function GearGroup({ brawler, locale }: { brawler: Brawler; locale: Locale }) {
  const copy = getComponentMessages(locale).brawlerDetails;
  return (
    <div>
      <h4 className="mb-2 flex items-center gap-1.5 text-xs font-black text-slate-500"><StatSymbol kind="gear" size={15} />{copy.gears}</h4>
      {brawler.gears?.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {brawler.gears.map((gear) => (
            <div key={gear.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2">
              <BrawlImage
                src={`https://cdn.brawlify.com/gears/regular/${gear.id}.png`}
                alt={gear.name}
                width={36}
                height={36}
                fallbackText="G"
                className="h-9 w-9 shrink-0 rounded-lg bg-slate-100"
              />
              <span className="min-w-0 text-sm font-black text-slate-800 [overflow-wrap:anywhere]">
                {translateGearName(gear.id, gear.name, locale)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs font-bold text-slate-400">
          {formatNoneOwned(locale, copy.gears)}
        </p>
      )}
    </div>
  );
}

function StatsCard({
  title,
  stat,
  extra,
  pending,
  locale,
}: {
  title: string;
  stat?: BrawlerStat;
  extra?: string;
  /** Shown in place of the figures while their request is loading or after it failed. */
  pending?: string;
  locale: Locale;
}) {
  const copy = getComponentMessages(locale).brawlerDetails;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-black text-slate-950">{title}</h3>
      {pending ? (
        <p role="status" className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-sm font-bold text-slate-500">
          {pending}
        </p>
      ) : stat && stat.plays > 0 ? (
        <div className="mt-3 space-y-2 text-sm font-bold text-slate-700">
          <div className="flex items-center justify-between gap-3">
            <span>{copy.winRate}</span>
            <span className="text-2xl font-black text-blue-700">{stat.winRate}%</span>
          </div>
          <div className="flex justify-between gap-3">
            <span>{copy.plays}</span>
            <span>{formatBattles(locale, stat.plays)} · {formatWins(locale, stat.wins)}</span>
          </div>
          {extra ? <p className="rounded-lg bg-slate-50 p-2 text-xs font-black text-slate-600">{extra}</p> : null}
        </div>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-sm font-bold text-slate-400">
          {copy.noStats}
        </p>
      )}
    </section>
  );
}

function useCloseOnEscape(onClose: () => void) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
}
