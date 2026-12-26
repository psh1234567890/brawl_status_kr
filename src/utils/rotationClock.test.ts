import { expect, test } from "vitest";
import { nextRotationTick } from "./rotationClock";
const at = (ms: number) => new Date(ms).toISOString();
const event = { slotId: 1, mapId: 1, mode: "a", map: "b", startTime: at(0), endTime: at(121500) };
const data = { fetchedAt: at(0), active: [event], upcoming: [] };
test("relative minutes, exact switch, delayed tab and expiry", () => {
  expect(nextRotationTick(data, 1000)).toBe(1500);
  expect(nextRotationTick(data, 1500)).toBe(61500);
  expect(nextRotationTick(data, 121499)).toBe(121500);
  expect(nextRotationTick(data, 121500)).toBe(300001);
  expect(nextRotationTick(data, 300001)).toBe(Infinity);
  expect(nextRotationTick({ ...data, upcoming: [{...event, startTime: at(3400)}] }, 2000)).toBe(3400);
});
