import { communityMetadata, postPreview } from "../../../server/communitySeo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PortalLayout from "../../../components/PortalLayout";
import { CommunityPost } from "../../../components/community/Community";
import { getCommunityMessages } from "../../../i18n/communityMessages";
import { isCommunityId } from "../../../utils/community";
import type { Locale } from "../../../i18n/config";
export const dynamic = "force-dynamic";
export async function generateMetadata({params}:{params:Promise<{id:string}>}):Promise<Metadata> {
  return communityMetadata("ko","post",await postPreview((await params).id));
}
export async function CommunityPostPageContent({ id, locale }: { id: string; locale: Locale }) {
  if (!isCommunityId(id)) notFound();
  const copy = getCommunityMessages(locale);
  const preview = await postPreview(id);
  return <PortalLayout locale={locale} title={copy.title} description={copy.description}><CommunityPost id={id} locale={locale} preview={preview ?? undefined} /></PortalLayout>;
}
export default async function CommunityPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CommunityPostPageContent id={id} locale="ko" />;
}
