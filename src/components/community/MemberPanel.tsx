"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { growthTab } from "../../i18n/communityGrowthTab";
import type { GrowthPeriod, GrowthReport } from "../../utils/communityGrowth";
import type { CommunityGrowthProps } from "./CommunityGrowth";
import { useRouter } from "next/navigation";
import { getAccountSnapshot, useAccount } from "../../hooks/useAccount";
import { localizedHref, type Locale } from "../../i18n/config";
import { getCommunityMemberMessages } from "../../i18n/communityMemberMessages";
import { isCommunityId } from "../../utils/community";
import { communityRequest, useCommunityRead } from "./Community";
import { preparePhoto } from "./CommunityPhotos";
import CommunityProfileCard, {type CommunityPublicProfile} from "./CommunityProfileCard";
import CommunityProfileEditor, {type CommunityProfileDraft, type CommunityProfileVisibility} from "./CommunityProfileEditor";
import CommunityMemberActivity, {type CommunityMemberActivityResult, type CommunityMemberTab} from "./CommunityMemberActivity";
import CommunityMemberProblem, {type CommunityMemberActionResult} from "./CommunityMemberProblem";
import styles from "./community.module.css";

type Props = {scopeVersion?:number; locale: Locale; userId: string; refresh: () => void};
type Edit = {draft: CommunityProfileDraft; visibility: CommunityProfileVisibility; revision: number};
type Ready = Extract<CommunityMemberActivityResult,{state:"ready"}>;
const endpoint = "/api/community/me";
const blockLabels = {
  ko:"회원 차단",en:"Block member",ja:"メンバーをブロック","pt-br":"Bloquear membro",es:"Bloquear miembro",
  tr:"Üyeyi engelle",de:"Mitglied blockieren",fr:"Bloquer ce membre",it:"Blocca membro",ru:"Заблокировать участника",
};

function errorCode(cause: unknown) {
  const code = cause instanceof Error ? cause.message : "";
  if (code === "ACCOUNT_MISMATCH") return "LOGIN_REQUIRED";
  if (code === "IMAGE_TOO_LARGE") return "TOO_LARGE";
  return code || "COMMUNITY_UNAVAILABLE";
}
async function read<T>(userId: string, locale: Locale, tab: string, page: number, signal: AbortSignal): Promise<T> {
  const response = await fetch(endpoint+"?"+new URLSearchParams({locale,tab,page:String(page)}),{
    signal, credentials:"same-origin", cache:"no-store", headers:{"X-Expected-User-Id":userId},
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  if (getAccountSnapshot().account?.id !== userId) throw new Error("ACCOUNT_MISMATCH");
  return data;
}
async function mutate(props: Props, action: string, data: object,
  done?: (result:{revision:number}) => void): Promise<CommunityMemberActionResult> {
  const {userId,locale} = props;
  try {
    if (getAccountSnapshot().account?.id !== userId) throw new Error("ACCOUNT_MISMATCH");
    const saved = await communityRequest<{revision:number}>(endpoint+"?action="+action+"&locale="+locale,
      "POST",{...data,expectedUserId:userId});
    if (getAccountSnapshot().account?.id !== userId) throw new Error("ACCOUNT_MISMATCH");
    done?.(saved);
    return {status:"saved"};
  } catch (error) { return {error:errorCode(error)}; }
}

function avatar(id:string, onError:()=>void) {
  if (!isCommunityId(id)) return null;
  // Keep authenticated reads out of the shared image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={"/api/community/images/"+id} alt="" width={64} height={64} onError={onError} />;
}
function useChoices(locale:Locale, enabled=true) {
  return useCommunityRead<{choices:{id:number;name:string}[]}>(enabled ? "/api/community/catalog/brawlers?locale="+locale : null,"public");
}

export function ProfileLink({publicId,locale,userId,refresh}:Omit<Props,"userId"> & {publicId:string;userId?:string}) {
  const [open,setOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,fail] = useState("");
  const profile = useCommunityRead<CommunityPublicProfile>(open ? "/api/community/profiles/"+publicId : null,publicId);
  const favorite = profile.data?.favoriteBrawlerId;
  const choices = useChoices(locale,open && !!favorite);
  async function block() {
    if (!userId || busy) return;
    setBusy(true); fail("");
    const result = await mutate({locale,userId,refresh},"block",{publicId,blocked:true},refresh);
    if ("error" in result) fail(result.error);
    setBusy(false);
  }
  return <>
    <button type="button" className={styles.secondary} aria-expanded={open} onClick={()=>setOpen(!open)}>
      {getCommunityMemberMessages(locale).profile}
    </button>
    {open && <>
      <CommunityProfileCard publicId={publicId} locale={locale} profile={profile.data}
        state={profile.error ? "error" : profile.loading ? "loading" : "ready"}
        error={profile.error ? "COMMUNITY_UNAVAILABLE" : undefined}
        onRetry={profile.refresh} renderAvatar={avatar}
        favoriteBrawlerName={choices.data?.choices.find(item=>item.id===favorite)?.name} />
      {profile.data && userId && <button type="button" disabled={busy} className={styles.secondary}
        onClick={block}>{blockLabels[locale]}</button>}
      {error && <CommunityMemberProblem locale={locale} error={error} />}
    </>}
  </>;
}

function Editor(props:Props & {cancel:()=>void}) {
  const {locale,userId,cancel,refresh} = props;
  const [version,retry] = useState(props.scopeVersion ?? 0);
  const [edit,setEdit] = useState<Edit>();
  const [error,fail] = useState("");
  const [busy,setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const upload = useRef<AbortController | null>(null);
  const choices = useChoices(locale);
  const router = useRouter();
  useEffect(()=>{
    const controller = new AbortController();
    void read<Edit>(userId,locale,"profile",1,controller.signal).then(value=>{
      if (!controller.signal.aborted) setEdit(value);
    }).catch(cause=>{ if (!controller.signal.aborted) fail(errorCode(cause)); });
    return ()=>{ controller.abort(); upload.current?.abort(); };
  },[userId,locale,version]);
  function photo(avatarId:string|null) {
    fail("");
    setEdit(value=>value && {...value,draft:{...value.draft,avatarId},visibility:{...value.visibility,avatar:false}});
  }
  async function choose(file?:File) {
    if (!file || busy) return;
    const controller = new AbortController();
    upload.current = controller;
    setBusy(true); fail("");
    try {
      const body = await preparePhoto(file,192);
      const response = await fetch("/api/community/images",{method:"POST",body,cache:"no-store",credentials:"same-origin",
        headers:{"X-Expected-User-Id":userId,"Content-Type":body.type},signal:controller.signal});
      const result = await response.json();
      if (!response.ok || !isCommunityId(result.id)) throw new Error(result.error);
      if (!controller.signal.aborted && getAccountSnapshot().account?.id === userId) photo(result.id);
    } catch (cause) { if (!controller.signal.aborted) fail(errorCode(cause)); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const scope = {locale,scopeVersion:version};
  return <>
    <input hidden type="file" ref={input} accept="image/jpeg,image/png,image/webp" onChange={e=>{
      void choose(e.target.files?.[0]); e.target.value="";
    }} />
    <CommunityProfileEditor {...scope} brawlers={choices.data?.choices} renderAvatar={avatar}
      result={edit ? {...scope,...edit,state:"ready",error,busy} : error ? {...scope,state:"error",error} : {...scope,state:"loading"}}
      onRetry={()=>{ setEdit(undefined); fail(""); retry(n=>n+1); }}
      onSignIn={()=>router.push(localizedHref(locale,"/account"))}
      onChange={change=>{fail("");setEdit(value=>value && {...value,...change});}}
      onChooseAvatar={()=>input.current?.click()} onRemoveAvatar={()=>photo(null)} onCancel={cancel}
      onSave={data=>mutate(props,"profile",data,saved=>{ fail(""); setEdit({...data,revision:saved.revision}); refresh(); })} />
  </>;
}

function Activity(props:Props & {tab:CommunityMemberTab;select:(tab:CommunityMemberTab)=>void}) {
  const {locale,userId,tab,select,refresh} = props;
  const [page,more] = useState(1);
  const [version,retry] = useState(props.scopeVersion ?? 0);
  const [result,show] = useState<CommunityMemberActivityResult>();
  const router = useRouter();
  function reload() {
    more(1); retry(value=>value+1);
  }
  useEffect(()=>{
    const controller = new AbortController();
    void read<Ready>(userId,locale,tab,page,controller.signal).then(data=>{
      if (controller.signal.aborted) return;
      show(old=>{
        const next = {...data,locale,scopeVersion:version,tab,state:"ready" as const};
        if (page===1 || old?.state!=="ready" || old.tab!==tab) return next as Ready;
        const seen = new Set(old.items.map(item=>"id" in item ? item.id : item.publicId));
        const items = [...old.items,...data.items.filter(item=>!seen.has("id" in item ? item.id : item.publicId))];
        return {...next,items} as Ready;
      });
    }).catch(cause=>{
      if (!controller.signal.aborted) show({locale,tab,scopeVersion:version,state:"error",error:errorCode(cause)});
    });
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        show(undefined);
        reload();
      }
    };
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restore);
    };
  },[locale,userId,tab,page,version]);
  return <CommunityMemberActivity locale={locale} scopeVersion={version} tab={tab} result={result}
    onTabChange={next=>{select(next);reload();}} onMore={()=>{show(old=>old?.state==="ready" ? {...old,loadingMore:true} : old);more(n=>n+1);}}
    onRetry={reload} onSignIn={()=>router.push(localizedHref(locale,"/account"))}
    onUnblock={publicId=>mutate(props,"block",{publicId,blocked:false},()=>{refresh();reload();})}
    onRead={id=>mutate(props,"read",{id},()=>show(old=>{
      if (old?.state!=="ready" || old.tab!=="notifications" || !old.items.some(item=>item.id===id && !item.read)) return old;
      return {...old,unreadCount:Math.max(0,old.unreadCount-1),
        items:old.items.map(item=>item.id===id ? {...item,read:true} : item)};
    }))}
    onPreferenceChange={data=>mutate(props,"preferences",data,reload)} />;
}

const CommunityGrowth = dynamic(() => import("./CommunityGrowth"));

function Growth({ locale, userId, scopeVersion }: Pick<CommunityGrowthProps,"locale"|"scopeVersion"> & {userId:string}) {
  // Changing back to the original period must not reuse a prior response, even on a fast round trip.
  const [{ period, sequence }, select] = useState<{period: GrowthPeriod; sequence: number}>({ period: "day", sequence: 0 });
  const read = useCommunityRead<GrowthReport>("/api/community/growth?period=" + period,
    "growth:" + scopeVersion + ":" + sequence, userId);
  const result: CommunityGrowthProps["result"] = read.loading
    ? { state: "loading", scopeVersion }
    : read.data?.period === period
      ? { state: "ready", scopeVersion, data: read.data }
      : { state: "error", scopeVersion, error: read.code === "ACCOUNT_MISMATCH" ? "LOGIN_REQUIRED" : read.code ?? "COMMUNITY_UNAVAILABLE" };

  return <CommunityGrowth locale={locale} period={period} scopeVersion={scopeVersion} result={result}
    onPeriodChange={next => select(prev => ({period: next, sequence: prev.sequence + 1}))} onRetry={read.refresh} />;
}

export default function MemberPanel(props:Props & {members:boolean; growth:boolean; scopeVersion:number}) {
  const tag = useAccount().account?.defaultPlayerTag;
  const [panel,toggle] = useState<"edit"|"activity"|"growth"|null>(null);
  const [tab,select] = useState<CommunityMemberTab>("posts");
  const copy = getCommunityMemberMessages(props.locale);
  return <>
    <div className={styles.memberActions}>
      {props.members && (["edit","activity"] as const).map(key=><button key={key} type="button" className={styles.secondary}
        aria-expanded={panel===key} onClick={()=>toggle(panel===key ? null : key)}>{copy[key]}</button>)}
      {props.growth && <button type="button" className={styles.secondary} aria-expanded={panel==="growth"}
        onClick={()=>toggle(panel==="growth" ? null : "growth")}>{growthTab[props.locale]}</button>}
    </div>
    {panel==="growth" && props.growth && <Growth key={tag} userId={props.userId} locale={props.locale} scopeVersion={props.scopeVersion} />}
    {panel==="edit" && <Editor {...props} cancel={()=>toggle(null)} />}
    {panel==="activity" && <Activity tab={tab} select={select} {...props} />}
  </>;
}
