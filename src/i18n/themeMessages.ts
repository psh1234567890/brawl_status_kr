import type { Locale } from "./config";

type ThemeLabels = readonly [label: string, system: string, light: string, dark: string];

const messages = {
  ko: ["테마", "시스템", "밝게", "어둡게"],
  en: ["Theme", "System", "Light", "Dark"],
  ja: ["テーマ", "システム", "ライト", "ダーク"],
  "pt-br": ["Tema", "Sistema", "Claro", "Escuro"],
  es: ["Tema", "Sistema", "Claro", "Oscuro"],
  tr: ["Tema", "Sistem", "Açık", "Koyu"],
  de: ["Design", "System", "Hell", "Dunkel"],
  fr: ["Thème", "Système", "Clair", "Sombre"],
  it: ["Tema", "Sistema", "Chiaro", "Scuro"],
  ru: ["Тема", "Системная", "Светлая", "Тёмная"],
} satisfies Record<Locale, ThemeLabels>;

export function getThemeMessages(locale: Locale) {
  const [label, system, light, dark] = messages[locale];
  return { label, system, light, dark };
}
