import type { Metadata } from "next";
import PublishedUpdatesList from "../../components/PublishedUpdatesList";
import PortalLayout from "../../components/PortalLayout";
import { localeAlternates, localizedHref, type Locale } from "../../i18n/config";
import { supportMessages } from "../../i18n/supportMessages";
import { updateLabels } from "../../i18n/updateLabels";

export function updatesMetadata(locale: Locale): Metadata {
  const title = updateLabels[locale];
  const description = supportMessages[locale].updates;
  const canonical = localizedHref(locale, "/updates");
  return {
    title, description,
    alternates: { canonical, languages: localeAlternates("/updates") },
    openGraph: { title, description, url: canonical, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

export const metadata = updatesMetadata("ko");

export default function UpdatesPage() {
  return <UpdatesPageContent locale="ko" />;
}

export function UpdatesPageContent({ locale }: { locale: Locale }) {
  return (
    <PortalLayout locale={locale} title={updateLabels[locale]} description={supportMessages[locale].updates}>
      <PublishedUpdatesList locale={locale} />
    </PortalLayout>
  );
}
