"use client";

import { useEarlyInput } from "../hooks/useEarlyInput";
import type { Locale } from "../i18n/config";
import { getThemeMessages } from "../i18n/themeMessages";
import styles from "./ThemePicker.module.css";

const preferences = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof preferences)[number];

export default function ThemePicker({ locale, value, onChange }: {
  locale: Locale; value: ThemePreference; onChange: (next: ThemePreference) => void;
}) {
  const copy = getThemeMessages(locale);

  function choose(entered: string) {
    const next = preferences.find(preference => preference === entered);
    if (next && next !== value) onChange(next);
  }

  const select = useEarlyInput<HTMLSelectElement>(value, choose);

  return (
    <label className={styles.picker}>
      <span>{copy.label}</span>
      <select ref={select} value={value} onChange={event => choose(event.target.value)}>
        {preferences.map(preference => <option key={preference} value={preference}>{copy[preference]}</option>)}
      </select>
    </label>
  );
}
