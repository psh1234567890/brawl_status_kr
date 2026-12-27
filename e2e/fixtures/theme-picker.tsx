import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import ThemePicker, { type ThemePreference } from "../../src/components/ThemePicker";
import CommunityProfileCard from "../../src/components/community/CommunityProfileCard";
import CommunityListing, { type CommunityListingFilters } from "../../src/components/community/CommunityListing";
import { isLocale } from "../../src/i18n/config";
import "../../src/components/theme.css";

const localeValue = new URLSearchParams(location.search).get("locale");
const locale = localeValue && isLocale(localeValue) ? localeValue : "en";
const key = "brawloop.theme.v1";
const appearance = matchMedia("(prefers-color-scheme: dark)");
const id = "11111111-1111-4111-8111-000000000001";

function read(): ThemePreference {
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // Use the system preference if this fixture cannot read storage.
  }
  return "system";
}

function apply(value: ThemePreference) {
  document.documentElement.dataset.themePreference = value;
  document.documentElement.dataset.theme = value === "system" ? (appearance.matches ? "dark" : "light") : value;
}

const initial = read();
apply(initial);

function ThemeFixture() {
  const [value, setValue] = useState(initial);
  const [changes, setChanges] = useState(0);
  const [filters, setFilters] = useState<CommunityListingFilters>({
    category: "all", sort: "latest", field: "title", query: "", mine: false, page: 1,
  });

  useEffect(() => {
    const synchronize = () => apply(value);
    appearance.addEventListener("change", synchronize);
    return () => appearance.removeEventListener("change", synchronize);
  }, [value]);

  function pick(next: ThemePreference) {
    setChanges(count => count + 1);
    setValue(next);
    apply(next);
    try { localStorage.setItem(key, next); } catch { /* Keep the selection in this tab. */ }
  }

  return <>
    <header><ThemePicker locale={locale} value={value} onChange={pick} /></header>
    <output aria-label="Change count">{changes}</output>
    <CommunityProfileCard locale={locale} publicId={id} state="ready"
      profile={{ publicId: id, nickname: "Theme fixture", bio: "Theme sample profile", favoriteBrawlerId: 201 }}
      favoriteBrawlerName="A long brawler name for the theme preview" />
    <CommunityListing locale={locale} posts={[]} filters={filters} status="ready" hasMore={false} canShowMine={false}
      onChange={setFilters} onRetry={() => undefined} />
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<ThemeFixture />);
