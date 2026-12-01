export type BattleStorageLayout = "legacy" | "compact-v1";

// A deployment must explicitly select compact storage only after migration.
export function getBattleStorageLayout(env: Record<string, string | undefined> = process.env): BattleStorageLayout {
  const layout = env.BRAWLOOP_BATTLE_STORAGE_LAYOUT;
  if (!layout || layout === "legacy") return "legacy";
  if (layout === "compact-v1") return layout;
  throw new Error("Invalid BRAWLOOP_BATTLE_STORAGE_LAYOUT");
}
