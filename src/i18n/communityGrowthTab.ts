import type { Locale } from "./config";

// Keep the menu distinct from "My activity" and defer the full report copy until opened.
export const growthTab = {
  ko: "성장 기록", en: "Growth", ja: "成長記録", "pt-br": "Evolução", es: "Progreso",
  tr: "Gelişim", de: "Entwicklung", fr: "Progression", it: "Progressi", ru: "Прогресс",
} satisfies Record<Locale, string>;
