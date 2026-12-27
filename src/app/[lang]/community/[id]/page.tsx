import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommunityPostPageContent } from "../../../community/[id]/page";
import { isLocalizedLocale } from "../../../../i18n/config";
import { communityMetadata,postPreview } from "../../../../server/communitySeo";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ lang: string; id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang,id } = await params;
  if (!isLocalizedLocale(lang)) notFound();
  return communityMetadata(lang,"post",await postPreview(id));
}
export default async function LocalizedCommunityPost({ params }: Props) {
  const { lang, id } = await params;
  if (!isLocalizedLocale(lang)) notFound();
  return <CommunityPostPageContent id={id} locale={lang} />;
}
