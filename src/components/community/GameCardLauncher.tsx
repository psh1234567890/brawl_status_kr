"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { getCommunityShareMessages } from "../../i18n/communityShareMessages";
import { getCommunityGuestMessages } from "../../i18n/communityGuestMessages";

import type { Props } from "./GameCardSlot";

const GameCardEditor = dynamic(() => import("./GameCardEditor"));

export default function Launcher({locale, sources, userId, onOpenLatest}: Props & { userId?: string }) {
  const [open, setOpen] = useState<{ index:number; time:string }>();
  const copy = getCommunityShareMessages(locale);
  return <div className="my-3 grid min-w-0 gap-3">
    <div className="flex flex-wrap gap-2">
      {sources.map(({card},index) => <button key={card.kind} type="button" aria-expanded={open?.index === index}
        className="min-h-11 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-sm font-bold text-indigo-800"
        onClick={() => setOpen(open?.index === index ? undefined : {index,time:new Date().toISOString()})}>
        {open?.index === index ? getCommunityGuestMessages(locale).cancel : copy[card.kind] + " · " + copy.preview}
      </button>)}
    </div>
    {open && <GameCardEditor key={open.time} locale={locale} source={sources[open.index]} capturedAt={open.time}
      userId={userId} onOpenLatest={onOpenLatest} />}
  </div>;
}
