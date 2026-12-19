import { db } from "../db";
import { battleLogs, battleTeamParticipants } from "../db/schema";
import type { BattleLogItem } from "../types/brawl";
import {
  checkIsFriendly,
  createBattleFingerprint,
  getNormalizedBattleResult,
  getPlayerBrawler,
  getPlayerTeamIndex,
  getPrimaryBrawler,
  isMetaPerspectiveOnly,
  parseBattleTime,
} from "../utils/brawlHelpers";
import { normalizePlayerTag } from "../utils/playerTag";
import { getBattleStorageLayout, withDetectedBattleStorage } from "./battleStorageLayout";
import { buildCompactLogInsert, insertCompactBattleBatch, saveCompactBattleBatch } from "./compactBattleStorage";

export async function saveBattleLogs(playerTag: string, items: BattleLogItem[]) {
  // Friendly matches can use ordinary maps/modes; exclude by battle type before
  // either source table can feed public meta, team, or counter aggregates.
  const validItems = items.filter((match) => !checkIsFriendly(match));
  if (validItems.length === 0) return;

  const values = validItems.map((match) => {
    const brawler = getPlayerBrawler(match, playerTag);
    return {
      playerTag,
      battleTime: match.battleTime,
      battleTimestamp: parseBattleTime(match.battleTime),
      battleFingerprint: createBattleFingerprint(match),
      playerTeamIndex: getPlayerTeamIndex(match, playerTag),
      metaPerspectiveOnly: isMetaPerspectiveOnly(match),
      mode: match.event.mode ?? "friendly",
      map: match.event.map ?? "친선 경기",
      brawlerId: brawler?.id,
      brawlerName: brawler?.name ?? "Unknown",
      result: getNormalizedBattleResult(match),
      rank: match.battle.rank,
      trophyChange: match.battle.trophyChange,
      battleDetailJson: match,
    };
  });

  const participantValues = values.flatMap((row) =>
    buildTeamParticipantValues(row),
  );
  const layout = getBattleStorageLayout();
  if (layout === "auto") {
    await withDetectedBattleStorage(true, async (tx, detected) => {
      if (detected === "compact-v1") {
        await insertCompactBattleBatch(tx, values, participantValues);
        return;
      }
      if (detected === "legacy-jsonb") {
        await tx.execute(buildCompactLogInsert(values, "fingerprint"));
      } else {
        await tx.insert(battleLogs).values(values.map(row => ({ ...row, battleDetail: JSON.stringify(row.battleDetailJson) }))).onConflictDoNothing();
      }
      if (participantValues.length) await tx.insert(battleTeamParticipants).values(participantValues).onConflictDoNothing();
    });
    return;
  }
  if (layout === "compact-v1") {
    await saveCompactBattleBatch(values, participantValues);
    return;
  }
  if (layout === "legacy-jsonb") {
    await db.transaction(async tx => {
      await tx.execute(buildCompactLogInsert(values, "fingerprint"));
      if (participantValues.length) await tx.insert(battleTeamParticipants).values(participantValues).onConflictDoNothing();
    });
    return;
  }
  await db.insert(battleLogs).values(values.map(row => ({
    ...row, battleDetail: JSON.stringify(row.battleDetailJson),
  }))).onConflictDoNothing();
  if (participantValues.length > 0) {
    await db.insert(battleTeamParticipants).values(participantValues).onConflictDoNothing();
  }
}

function buildTeamParticipantValues(row: {
  battleDetailJson: BattleLogItem;
  playerTeamIndex: number | null;
  metaPerspectiveOnly: boolean;
  battleFingerprint: string;
  battleTimestamp: ReturnType<typeof parseBattleTime>;
  mode: string;
  map: string;
  result: ReturnType<typeof getNormalizedBattleResult>;
}) {
  const { battleDetailJson, playerTeamIndex, metaPerspectiveOnly, battleFingerprint,
    battleTimestamp, mode, map, result: searchedResult } = row;
  const teams = battleDetailJson.battle.teams;
  if (!teams || playerTeamIndex === null || metaPerspectiveOnly) return [];

  return teams.flatMap((team, index) => {
    const teamIndex = index + 1;
    const result =
      searchedResult === "draw"
        ? "draw"
        : teamIndex === playerTeamIndex
          ? searchedResult
          : searchedResult === "victory"
            ? "defeat"
            : "victory";

    return team.map((player) => {
      const brawler = getPrimaryBrawler(player);
      return {
        battleFingerprint,
        battleTimestamp,
        mode,
        map,
        teamIndex,
        playerTag: normalizePlayerTag(player.tag),
        brawlerId: brawler?.id ?? null,
        brawlerName: brawler?.name ?? "Unknown",
        result,
      };
    });
  });
}
