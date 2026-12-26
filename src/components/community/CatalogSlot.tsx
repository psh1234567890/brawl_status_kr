"use client";

import GameCardSlot from "./GameCardSlot";
import type { GameLabels } from "../../utils/communityGameCard";
import dynamic from "next/dynamic";
import { useAccount } from "../../hooks/useAccount";
import type { Locale } from "../../i18n/config";
import type { CommunityCatalogTarget } from "./CommunityCatalogDiscussion";

const CatalogPanel = dynamic(() => import("./CatalogPanel"));

export type SlotProps = {
  locale: Locale; labels?: GameLabels; target: CommunityCatalogTarget; recommendationHref?: string; recommendationLabel?: string;
};

export default function CatalogSlot(props: SlotProps) {
  const account = useAccount();
  if (account.status !== "guest" && account.status !== "account") return null;
  const userId = account.status === "account" && account.account?.onboardingComplete ? account.account.id : undefined;
  const guest = account.status === "guest" && !!account.communityGuestEnabled;
  return <>
    {account.communitySharingEnabled && <GameCardSlot locale={props.locale} sources={[{card:props.target, labels:props.labels}]} />}
    {account.communityCatalogEnabled && <CatalogPanel key={JSON.stringify([props.locale, props.target, account.status, userId, guest])}
      {...props} userId={userId} guest={guest} />}
  </>;
}
