import type { Metadata } from "next";
import Link from "../../components/AppLink";
import PortalLayout from "../../components/PortalLayout";
import { localeAlternates, localizedHref, numberLocales, type Locale } from "../../i18n/config";
import { getMessages } from "../../i18n/messages";
import { publishedUpdates } from "../../i18n/publishedUpdates";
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
  const format = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "long", timeZone: "Asia/Seoul" });
  return (
    <PortalLayout locale={locale} title={updateLabels[locale]} description={supportMessages[locale].updates}>
      {publishedUpdates.map(({ date, changes }) => (
        <section key={date} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-black">
            <time dateTime={date}>{format.format(new Date(date + "T00:00:00+09:00"))}</time>
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-7">
            {changes[locale].map(text => <li key={text}>{text}</li>)}
          </ul>
        </section>
      ))}
      <Link prefetch={false} href={localizedHref(locale, "/contact") + "#email"}
        className="inline-flex min-h-11 items-center font-bold text-indigo-700 underline">
        {getMessages(locale).home.contact}
      </Link>
    </PortalLayout>
  );
}
