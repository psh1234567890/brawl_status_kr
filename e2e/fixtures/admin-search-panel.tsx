import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AdminSearchPanel, { type AdminSearchPeriod } from "../../src/components/admin/AdminSearchPanel";
import type { SearchFixture } from "./admin-search-panel-data";
import "../../src/components/theme.css";

document.documentElement.lang = "ko";
document.documentElement.dataset.theme = new URLSearchParams(location.search).get("theme") === "dark" ? "dark" : "light";

function Fixture() {
  const [data, setData] = useState<SearchFixture>();
  const [period, setPeriod] = useState<AdminSearchPeriod>("today");
  useEffect(() => {
    void fetch("/snapshot").then(response => response.json()).then(setData);
  }, []);
  if (!data) return <p role="status">불러오는 중</p>;
  const current = {
    today: { totals: data.today, failures: data.failureReasonsToday, automation: data.automatedToday },
    week: { totals: data.last7Days, failures: data.failureReasonsLast7Days, automation: data.automatedLast7Days },
    all: { totals: data.allTime, failures: data.failureReasonsAllTime, automation: data.automatedAllTime },
  }[period];
  return <AdminSearchPanel period={period} onPeriodChange={setPeriod} searchReport={data.searchReport} legacyCounts={current.totals}
    trackingStartedAt={data.trackingStartedAt} failureReasons={current.failures}
    automatedRequests={data.automationFirstSeen ? current.automation : null}
    recentSearchTags={data.recentSearchTags} />;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
