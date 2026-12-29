import type { MetadataRoute } from "next";
import {
  hreflangByLocale,
  locales,
  localizedHref,
  localizedLocales,
  type Locale,
} from "../i18n/config";
import { brawlerCatalog, mapCatalog, modeCatalog } from "../server/detailCatalog";
import { miniGames } from "../utils/minigames/registry";

const siteUrl = "https://www.brawl-o1.site";

type SitemapEntry = MetadataRoute.Sitemap[number];

const localizedStaticConfig: Array<
  [string, SitemapEntry["changeFrequency"], number]
> = [
  ["", "weekly", 1],
  ["/compare", "weekly", 0.8],
  ["/meta", "daily", 0.9],
  ["/skins", "monthly", 0.8],
  ["/events", "hourly", 0.7],
  ["/maps", "weekly", 0.7],
  ["/gamemodes", "weekly", 0.6],
  ["/brawlers", "weekly", 0.7],
  ["/minigames", "weekly", 0.6],
  ["/clubs", "weekly", 0.5],
  ["/rankings", "daily", 0.6],
  ["/teams", "daily", 0.6],
  ["/counters", "daily", 0.6],
  ["/status", "daily", 0.4],
  ["/methodology", "monthly", 0.5],
  ["/about", "monthly", 0.5],
  ["/privacy", "yearly", 0.4],
  ["/terms", "yearly", 0.4],
  ["/contact", "yearly", 0.4],
  ["/updates", "monthly", 0.5],
];

const staticRoutes: SitemapEntry[] = localizedStaticConfig.map(
  ([path, changeFrequency, priority]) => localizedRoute(path, changeFrequency, priority),
);

const localizedCopies: SitemapEntry[] = localizedLocales.flatMap((locale) =>
  localizedStaticConfig.map(([path, changeFrequency, priority]) =>
    localizedCopy(locale, path, changeFrequency, Math.max(0.3, priority - 0.05)),
  ),
);

const enabledMiniGameRoutes: SitemapEntry[] = miniGames
  .filter((game) => game.enabled)
  .flatMap((game) => [
    localizedRoute(game.href, "weekly", 0.6),
    ...localizedLocales.map((locale) => localizedCopy(locale, game.href, "weekly", 0.55)),
  ].map((entry) => ({
    ...entry,
    ...(game.contentUpdatedAt ? { lastModified: game.contentUpdatedAt } : {}),
  })));

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Never publish a partial sitemap on an upstream error. Fail the build
  // or ISR refresh, keeping the last successful snapshot on revalidation.
  const [brawlers, maps, modes] = await Promise.all([
    brawlerCatalog.read(),
    mapCatalog.read(),
    modeCatalog.read(),
  ]);

  return [
    ...staticRoutes,
    ...localizedCopies,
    ...enabledMiniGameRoutes,
    ...catalogEntries("brawlers", brawlers.selected, 0.55),
    ...catalogEntries("maps", maps.selected, 0.55),
    ...catalogEntries("gamemodes", modes.selected, 0.45),
  ];
}

function catalogEntries(kind: string, items: { id: number }[], priority: number) {
  return items.flatMap(({ id }) => {
    const path = `/${kind}/${id}`;
    return [
      localizedRoute(path, "weekly", priority),
      ...localizedLocales.map((locale) => localizedCopy(locale, path, "weekly", priority - 0.05)),
    ];
  });
}

function localizedRoute(
  path: string,
  changeFrequency: SitemapEntry["changeFrequency"],
  priority: number,
): SitemapEntry {
  return {
    ...route(path, changeFrequency, priority),
    alternates: {
      languages: absoluteLanguageAlternates(path || "/"),
    },
  };
}

function localizedCopy(
  locale: Locale,
  basePath: string,
  changeFrequency: SitemapEntry["changeFrequency"],
  priority: number,
): SitemapEntry {
  const localizedPath = localizedHref(locale, basePath || "/");
  return {
    ...route(localizedPath === "/" ? "" : localizedPath, changeFrequency, priority),
    alternates: {
      languages: absoluteLanguageAlternates(basePath || "/"),
    },
  };
}

function absoluteLanguageAlternates(pathname: string) {
  return Object.fromEntries(
    locales.map((locale) => {
      const path = localizedHref(locale, pathname);
      return [hreflangByLocale[locale], `${siteUrl}${path === "/" ? "" : path}`];
    }),
  );
}

function route(
  path: string,
  changeFrequency: SitemapEntry["changeFrequency"],
  priority: number,
): SitemapEntry {
  return {
    changeFrequency,
    priority,
    url: `${siteUrl}${path}`,
  };
}
