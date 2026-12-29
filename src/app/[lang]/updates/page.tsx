import { notFound } from "next/navigation";
import { isLocalizedLocale } from "../../../i18n/config";
import { UpdatesPageContent, updatesMetadata } from "../../updates/page";

async function resolveLocale(params: PageProps<"/[lang]/updates">["params"]) {
  const { lang } = await params;
  if (!isLocalizedLocale(lang)) notFound();
  return lang;
}

export async function generateMetadata({ params }: PageProps<"/[lang]/updates">) {
  return updatesMetadata(await resolveLocale(params));
}

export default async function LocalizedUpdatesPage({ params }: PageProps<"/[lang]/updates">) {
  return <UpdatesPageContent locale={await resolveLocale(params)} />;
}
