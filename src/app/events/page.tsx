import type { Metadata } from "next";
import Link from "../../components/AppLink";
import { mapCatalog } from "../../server/detailCatalog";
import { translateMapName, translateModeName } from "../../utils/catalogNames";
import PortalLayout from "../../components/PortalLayout";
import HomeCurrentMaps from "../../components/brand/HomeCurrentMaps";
import { localeAlternates, localizedHref, type Locale } from "../../i18n/config";
import { getCatalogPageMessages } from "../../i18n/catalogPageMessages";
import { eventRotationMessages } from "../../i18n/eventRotationMessages";
import { getCatalogNames } from "../../utils/catalogNames";

export const metadata: Metadata = {
  title: getCatalogPageMessages("ko").events.metadata.title,
  description: eventRotationMessages.ko.description,
  alternates: { canonical: "/events", languages: localeAlternates("/events") },
};

export default function EventsPage() {
  return <EventsPageContent locale="ko" />;
}

export async function EventsPageContent({ locale }: { locale: Locale }) {
  const { events: copy, maps } = getCatalogPageMessages(locale);
  // Keep catalog links separate from the live schedule.
  const { selected } = await mapCatalog.read();
  return <PortalLayout locale={locale} title={copy.title} eyebrow={copy.eyebrow} description={eventRotationMessages[locale].description}>
    <HomeCurrentMaps locale={locale} catalog={getCatalogNames(locale)} expanded />
    <section aria-labelledby="rotation-guide" className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
      <h2 id="rotation-guide" className="font-black">
        <Link className="text-[#5842ce] underline" href={localizedHref(locale, "/maps")}>{maps.list.title}</Link>
      </h2>
      <p className="mt-2 text-sm leading-6">{maps.list.description}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {selected.slice(0, 6).map(map => (
          <li key={map.id}>
            <Link className="flex min-h-11 items-center rounded-lg bg-slate-50 p-3 text-sm font-bold text-[#514979] hover:underline"
              href={localizedHref(locale, `/maps/${map.id}`)}>
              {translateMapName(map.name, locale)} · {translateModeName(map.gameMode?.name, locale) || maps.list.other}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  </PortalLayout>;
}
