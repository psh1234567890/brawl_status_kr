"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  localeLabels,
  localizedCorePaths,
  localizedHref,
  stripLocalePrefix,
  type Locale,
} from "../i18n/config";
import { useEarlyInput } from "../hooks/useEarlyInput";
import { getMessages } from "../i18n/messages";

export default function LanguageSwitcher({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const router = useRouter();
  const copy = getMessages(locale).common;

  function changeLocale(nextLocale: Locale) {
    document.cookie = `brawl-locale=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    const currentPath = stripLocalePrefix(pathname || "/");
    const targetPath =
      nextLocale !== "ko" && !localizedCorePaths.has(currentPath)
        ? `/${nextLocale}`
        : localizedHref(nextLocale, currentPath);
    const target = `${targetPath}${window.location.search}${window.location.hash}`;
    router.push(target);
  }

  // A language picked while the scripts were still loading is applied once they have.
  const choice = useEarlyInput<HTMLSelectElement>(locale, picked => {
    if (picked in localeLabels) changeLocale(picked as Locale);
  });

  return (
    <label className="inline-flex items-center gap-2 text-xs font-black text-slate-500">
      <span className="sr-only">{copy.language}</span>
      {/* The list keeps its own choice. Given a fixed value, a render that lands between the
          browser's input and change events puts the old language back, and the choice is dropped;
          that happens when a language is picked just as the page becomes interactive. */}
      <select
        key={locale}
        ref={choice}
        // Keeps a browser from restoring an older choice into this page on reload.
        autoComplete="off"
        aria-label={copy.language}
        defaultValue={locale}
        onChange={(event) => changeLocale(event.target.value as Locale)}
        className="min-h-11 max-w-36 rounded-md border-0 bg-transparent px-2 text-sm font-medium text-slate-600 outline-none focus-visible:ring-2 focus-visible:ring-[#5842ce]"
      >
        {(Object.keys(localeLabels) as Locale[]).map((value) => (
          <option key={value} value={value}>
            {localeLabels[value]}
          </option>
        ))}
      </select>
    </label>
  );
}
