import { measureSearchStage } from "../../../../server/searchTiming";
import { NextResponse } from "next/server";
import { saveBattleLogs } from "../../../../server/battleLogs";
import { rejectRateLimitedRequest } from "../../../../server/rateLimit";
import { rejectCrossSiteMutation } from "../../../../server/requestGuard";
import { rejectSharedPublicRateLimit } from "../../../../server/sharedPublicRateLimit";
import { withApiMonitoring } from "../../../../server/observability";
import { fetchBrawlApiSnapshot, UpstreamApiError } from "../../../../server/upstream";
import type { BattleLogResponse } from "../../../../types/brawl";
import { isValidPlayerTag, normalizePlayerTag } from "../../../../utils/playerTag";

const savesBySnapshot = new WeakMap<BattleLogResponse, Map<string, Promise<void>>>();

function saveSnapshot(tag: string, data: BattleLogResponse, items: BattleLogResponse["items"]) {
  let saves = savesBySnapshot.get(data);
  if (!saves) {
    saves = new Map();
    savesBySnapshot.set(data, saves);
  }
  const previous = saves.get(tag);
  if (previous) return previous;
  // Reuse only this exact upstream snapshot's completed write. The upstream
  // client supplies a different object after refresh, and stale reads skip writes.
  const saving = saveBattleLogs(tag, items).catch(error => {
    saves.delete(tag);
    throw error;
  });
  saves.set(tag, saving);
  return saving;
}

async function loadBattleLogs(request: Request, shouldSave: boolean) {
  const rejected = rejectRateLimitedRequest(request,
    shouldSave ? "player-matches-save" : "player-matches-read",
    { limit: shouldSave ? 15 : 40, windowMs: 60_000 });
  if (rejected) return rejected;

  const { searchParams } = new URL(request.url);
  const tag = searchParams.get("tag");
  if (!tag || !isValidPlayerTag(tag)) {
    return NextResponse.json(
      { error: "올바른 플레이어 태그가 필요합니다." },
      { status: 400 },
    );
  }

  if (shouldSave) {
    const sharedLimited = await measureSearchStage("matches.limit", () => rejectSharedPublicRateLimit(request, "public-matches-save", 15));
    if (sharedLimited) return sharedLimited;
  }

  try {
    const cleanTag = normalizePlayerTag(tag);
    const { data, freshness } = await measureSearchStage("matches.upstream", () => fetchBrawlApiSnapshot<BattleLogResponse>(
      `/players/%23${cleanTag}/battlelog`,
      15_000, 2 * 60_000,
    ));
    const items = Array.isArray(data.items) ? data.items : [];

    let storageStatus: BattleLogResponse["storageStatus"];
    if (shouldSave) {
      storageStatus = freshness.status === "stale" ? "skipped-stale" : "saved";
      if (freshness.status !== "stale") {
        try {
          await measureSearchStage("matches.save", () => saveSnapshot(cleanTag, data, items));
        } catch (error) {
          storageStatus = "unavailable";
          console.warn(JSON.stringify({
            event: "battle_log_save_failed", errorName: error instanceof Error ? error.name : "UnknownError",
          }));
        }
      }
    }
    return NextResponse.json({ ...data, items, dataFreshness: freshness, storageStatus }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    const status = error instanceof UpstreamApiError ? error.status : 502;
    const message =
      error instanceof UpstreamApiError
        ? error.message
        : "전투 기록을 불러오지 못했습니다.";
    return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}

export const GET = withApiMonitoring("api.player.matches.read", (request) => loadBattleLogs(request, false));

export const POST = withApiMonitoring("api.player.matches.save", async (request) => {
  const rejected = rejectCrossSiteMutation(request);
  if (rejected) return rejected;

  return loadBattleLogs(request, true);
});
