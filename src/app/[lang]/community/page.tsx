import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommunityPageContent } from "../../community/page";
import { isLocalizedLocale } from "../../../i18n/config";
import { communityMetadata } from "../../../server/communitySeo";
type Props = { params: Promise<{ lang: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocalizedLocale(lang)) notFound();
  return communityMetadata(lang,"board");
}
export default async function LocalizedCommunity({ params }: Props) {
  const { lang } = await params;
  if (!isLocalizedLocale(lang)) notFound();
  return <CommunityPageContent locale={lang} />;
}
