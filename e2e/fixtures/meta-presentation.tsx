import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MetaFeedback, MetaFilterField, MetaResultHeading } from "../../src/components/MetaPresentation";
import { isLocale } from "../../src/i18n/config";
import { formatMetaMinimumOption, formatMetaMinimumSample } from "../../src/i18n/formatters";
import { getMessages } from "../../src/i18n/messages";
import "../../src/components/theme.css";

const params = new URLSearchParams(location.search);
const language = params.get("lang") ?? "ko";
const locale = isLocale(language) ? language : "ko";
const map = "VeryLongUnbrokenMapName".repeat(5);
document.documentElement.lang = locale;
document.documentElement.dataset.theme = params.get("theme") === "dark" ? "dark" : "light";

function Fixture() {
  const [phase, setPhase] = useState("error");
  const [minimum, setMinimum] = useState(5);
  const { meta } = getMessages(locale);
  return <>
    <MetaResultHeading title={`${map} ${meta.recommendation}`} sample={formatMetaMinimumSample(locale, minimum)} />
    <MetaFilterField label={meta.minimumSample}>
      <select value={minimum} onChange={event => setMinimum(Number(event.target.value))}>
        {[5, 10].map(value => <option key={value} value={value}>{formatMetaMinimumOption(locale, value)}</option>)}
      </select>
    </MetaFilterField>
    {phase === "error" ? <MetaFeedback locale={locale} state={{ kind: "error", onRetry: () => setPhase("loading") }} />
      : phase === "loading" ? <MetaFeedback locale={locale} state={{ kind: "loading" }} />
        : phase === "no-sample" ? <MetaFeedback locale={locale} state={{ kind: "no-sample", map }} />
          : <MetaFeedback locale={locale} state={{ kind: "no-maps" }} />}
    <button type="button" onClick={() => setPhase("no-maps")}>Resolve empty</button>
    <button type="button" onClick={() => setPhase("no-sample")}>Resolve unsampled map</button>
  </>;
}

createRoot(document.getElementById("root")!).render(<Fixture />);
