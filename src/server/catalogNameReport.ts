import "server-only";

import type { EventRotationResponse } from "../types/events";
import { findUnnamedCatalogNames, hasUnnamedCatalogNames } from "../utils/catalogNameCoverage";

let lastChecked = "";
let lastReported = "";

/**
 * Logs the modes and maps of the current rotation that some locale would show untranslated.
 * The rotation is where content added after the last translation update first appears.
 * Each rotation snapshot is checked once and an unchanged finding is not repeated.
 */
export function reportUnnamedCatalogNames(rotation: EventRotationResponse) {
  try {
    if (rotation.fetchedAt === lastChecked) return;
    lastChecked = rotation.fetchedAt;
    const events = [...rotation.active, ...rotation.upcoming];
    const unnamed = findUnnamedCatalogNames(events.map(event => event.mode), events.map(event => event.map));
    const finding = JSON.stringify(unnamed);
    if (!hasUnnamedCatalogNames(unnamed) || finding === lastReported) return;
    lastReported = finding;
    console.warn(JSON.stringify({ event: "catalog_names_missing", ...unnamed }));
  } catch {
    // Reporting must never affect the rotation response.
  }
}
