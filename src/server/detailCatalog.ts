import "server-only";
import { cache } from "react";
import { getBrawlifyBrawlers, getBrawlifyGameModes, getBrawlifyMaps } from "./brawlify";
import { selectIndexableBrawlers, selectIndexableGameModes, selectIndexableMaps } from "../utils/seoIndexing";

// React shares one parsed snapshot between metadata and the page, never across
// requests. The upstream fetch determines freshness (6 h maps, 24 h otherwise).
function catalog<T extends { id: number }>(
  load: () => Promise<{ list: T[] }>,
  select: (items: T[]) => T[],
) {
  const read = cache(async () => {
    const { list } = await load();
    // An outage must fail generation or ISR, not replace valid pages with 404s.
    if (!Array.isArray(list) || !list.length || list.some(item => !Number.isSafeInteger(item?.id))) {
      throw new Error("Invalid public catalog response");
    }
    const byId = new Map<string, T>();
    for (const item of list) {
      const id = String(item.id);
      if (!byId.has(id)) byId.set(id, item);
    }
    const selected = select(list);
    const indexable = new Set(selected.map(item => String(item.id)));
    return { byId, selected, indexable };
  });
  return {
    read,
    async params() {
      return (await read()).selected.map(item => ({ id: String(item.id) }));
    },
  };
}

export const brawlerCatalog = catalog(getBrawlifyBrawlers, selectIndexableBrawlers);
export const mapCatalog = catalog(getBrawlifyMaps, selectIndexableMaps);
export const modeCatalog = catalog(getBrawlifyGameModes, selectIndexableGameModes);
