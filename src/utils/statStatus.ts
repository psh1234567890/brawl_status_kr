export type LoadStatus = "idle" | "loading" | "ready" | "failed";

/** What a figure derived from a request stands for on screen. */
export type StatState = "value" | "loading" | "failed" | "none";

/**
 * A figure is a real value only when its request succeeded and found records.
 * A win rate of 0% from counted battles stays `value`; no counted battles is `none`.
 */
export function statState(status: LoadStatus, hasRecords = true): StatState {
  if (status === "loading") return "loading";
  if (status === "failed") return "failed";
  return status === "ready" && hasRecords ? "value" : "none";
}

/** The figure itself, or a placeholder that cannot be mistaken for a number. */
export function statValue(state: StatState, value: string) {
  if (state === "value") return value;
  return state === "loading" ? "…" : "—";
}
