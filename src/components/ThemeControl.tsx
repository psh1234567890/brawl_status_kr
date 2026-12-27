"use client";

import { useSyncExternalStore } from "react";
import type { Locale } from "../i18n/config";
import { chooseTheme, currentPreference, subscribeTheme } from "../utils/theme";
import ThemePicker from "./ThemePicker";

const initial = () => "system" as const;

export default function ThemeControl({locale}:{locale:Locale}) {
  const value = useSyncExternalStore(subscribeTheme,currentPreference,initial);
  return <ThemePicker locale={locale} value={value} onChange={chooseTheme} />;
}
