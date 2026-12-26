"use client";

import dynamic from "next/dynamic";
import { useAccount } from "../../hooks/useAccount";
import type { Locale } from "../../i18n/config";
import type { GameCard, GameLabels } from "../../utils/communityGameCard";
import type { Brawler } from "../../types/brawl";

const Launcher = dynamic(() => import("./GameCardLauncher"));
export type GameSource = { card: GameCard; labels?: GameLabels; equipment?: Pick<Brawler,"gadgets"|"starPowers"|"gears"> };
export type Props = { locale: Locale; sources: GameSource[]; onOpenLatest?: () => void };

export default function GameCardSlot(props: Props) {
  const account = useAccount();
  if (!account.communitySharingEnabled || !props.sources.length ||
    (account.status !== "account" && account.status !== "guest")) return null;
  const userId = account.status === "account" && account.account?.onboardingComplete ? account.account.id : undefined;
  return <Launcher key={JSON.stringify([props.locale,props.sources,account.status,userId])} {...props} userId={userId} />;
}
