import type { EventRotationResponse } from "../types/events";

// Relative to each event's end time, including events that change mid-minute.
export function nextRotationTick(data: EventRotationResponse, now: number) {
  let next = Date.parse(data.fetchedAt) + 300_001;
  if (!Number.isFinite(next) || next <= now) return Infinity;
  for (const event of [...data.active, ...data.upcoming]) {
    const start = Date.parse(event.startTime);
    const left = Date.parse(event.endTime) - now;
    if (start > now) next = Math.min(next, start);
    else if (left > 0) next = Math.min(next, now + (left % 60_000 || 60_000));
  }
  return next;
}
