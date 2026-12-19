// Opt-in server logs only. No identifiers, query contents or response headers.
type Stage = "matches.limit" | "matches.upstream" | "matches.save" | "summary.limit" | "summary.query";

export async function measureSearchStage<T>(stage: Stage, run: () => Promise<T>) {
  if (process.env.BRAWLOOP_SEARCH_TIMING !== "1") return run();
  const started = performance.now();
  let ok = false;
  try {
    const value = await run();
    ok = true;
    return value;
  } finally {
    console.info(JSON.stringify({
      event: "search_stage", stage, ok, durationMs: Math.round(performance.now() - started),
    }));
  }
}
