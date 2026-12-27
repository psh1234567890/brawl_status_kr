import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityListing, { type CommunityListingFilters, type CommunityListingPost } from "../../src/components/community/CommunityListing";
import { isLocale } from "../../src/i18n/config";
import "../../src/components/theme.css";

const selected = new URLSearchParams(location.search).get("locale");
const locale = selected && isLocale(selected) ? selected : "en";
const filters: CommunityListingFilters = { category: "all", sort: "latest", field: "title", query: "", mine: false, page: 1 };
const post: CommunityListingPost = {
  id: "11111111-1111-4111-8111-000000000001",
  title: "Fixture map guide", alias: "Demo author", status: "published", authorType: "member", commentCount: 4,
  createdAt: "2026-12-26T05:00:00.000Z", category: "guide", pinned: true,
  images: [{ id: "11111111-1111-4111-8111-000000000002", width: 1024, height: 768 }],
};

function ListingFixture() {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [active, setFilters] = useState(filters);
  const [empty, setEmpty] = useState(false);
  return <>
    <nav aria-label="Fixture controls">
      <button type="button" onClick={() => { setStatus("ready"); setEmpty(false); }}>Show rows</button>
      <button type="button" onClick={() => { setStatus("ready"); setEmpty(true); }}>Show empty</button>
      <button type="button" onClick={() => setStatus("error")}>Show error</button>
    </nav>
    <CommunityListing locale={locale} filters={active} posts={empty ? [] : [post]} status={status}
      hasMore={false} canShowMine={false} onChange={setFilters} onRetry={() => setStatus("loading")} />
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<ListingFixture />);
