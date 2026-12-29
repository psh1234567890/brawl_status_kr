import { createRoot } from "react-dom/client";
import { ContactGuide, PrivacyRequestPanel } from "../../src/components/SupportPresentation";
import PublishedUpdatesList from "../../src/components/PublishedUpdatesList";
import { isLocale, stripLocalePrefix } from "../../src/i18n/config";
import { getDocumentPageMessages } from "../../src/i18n/documentPageMessages";
import { updateLabels } from "../../src/i18n/updateLabels";
import "../../src/components/theme.css";

const requested = location.pathname.split("/")[1];
const locale = isLocale(requested) ? requested : "ko";
const path = stripLocalePrefix(location.pathname);
const copy = getDocumentPageMessages(locale);
const [email, report] = copy.contact.sections;
const requests = copy.privacy.sections.find(section => section.id === "requests")!;
const longAddress = new URLSearchParams(location.search).has("long");
const recipient = longAddress ? "support-with-a-long-unbroken-mail-address@example.test" : "mobile.support@example.test";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = localStorage.getItem("fixture-theme") ?? "light";

function copyWithEmail(text: string) {
  if (!text.includes("{email}")) return text;
  const [before, after] = text.split("{email}");
  return <>{before}<a href={`mailto:${recipient}`}>{recipient}</a>{after}</>;
}

const body = (section: typeof email) => section.blocks.map((block, index) => block.type === "paragraph"
  ? <p key={index}>{copyWithEmail(block.text)}</p>
  : null);

createRoot(document.getElementById("root")!).render(
  path === "/updates" ? <>
    <h1>{updateLabels[locale]}</h1>
    <PublishedUpdatesList locale={locale} />
  </> : path === "/privacy" ? <>
    <h1>{copy.privacy.title}</h1>
    <PrivacyRequestPanel locale={locale} title={requests.title}>{body(requests)}</PrivacyRequestPanel>
  </> : <>
    <h1>{copy.contact.title}</h1>
    <ContactGuide locale={locale} label={copy.contact.title}
      email={{ title: email.title, body: body(email) }}
      report={{ title: report.title, body: body(report) }}
    />
  </>,
);
