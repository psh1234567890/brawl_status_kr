import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityFormActions from "../../src/components/community/CommunityFormActions";
import CommunityListing, { type CommunityListingFilters } from "../../src/components/community/CommunityListing";
import { getCommunityMessages } from "../../src/i18n/communityMessages";
import { isLocale } from "../../src/i18n/config";
import "../../src/components/theme.css";

const params = new URLSearchParams(location.search);
const selected = params.get("locale");
const locale = selected && isLocale(selected) ? selected : "en";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";
const copy = getCommunityMessages(locale);
const initial: CommunityListingFilters = { category: "all", sort: "latest", query: "", field: "title", page: 1, mine: false };

function Fixture() {
  const [filters, setFilters] = useState(initial);
  const [ranking, setRanking] = useState(params.get("ranking") === "on");
  const [submissions, setSubmissions] = useState(0);
  return <>
    <CommunityListing locale={locale} filters={filters} posts={[]} status="ready" hasMore canShowMine={ranking}
      rankingEnabled={ranking} showBookmarks={ranking} onChange={setFilters} onRetry={() => {}} />
    <nav>
      <button type="button" onClick={() => setRanking(value => !value)}>Switch stage</button>
      <button type="button" onClick={() => setFilters({ ...initial, category: "guide", field: "body", query: "restored phrase", sort: "byComments", page: 3 })}>
        Load parent snapshot
      </button>
      <button type="button" onClick={() => setFilters({ ...initial, category: "popular", sort: "recommended", bookmarks: true })}>
        Load stale preferences
      </button>
    </nav>
    <output aria-label="Submitted filters">{JSON.stringify(filters)}</output>
    <form aria-label="Writer" onSubmit={event => { event.preventDefault(); setSubmissions(count => count + 1); }}>
      <label>{copy.titleLabel}<input name="title" /></label>
      <label>{copy.bodyLabel}<textarea name="body" rows={8} /></label>
      <div className="attachment-space" />
      <CommunityFormActions className="fixture-actions">
        <button type="submit">{copy.submitPost}</button>
      </CommunityFormActions>
    </form>
    <p>Submissions {submissions}</p>
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
