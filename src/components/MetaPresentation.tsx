import type { ReactNode } from "react";
import { localizedHref, type Locale } from "../i18n/config";
import { getMessages } from "../i18n/messages";
import { statStatusMessages } from "../i18n/statStatusMessages";
import AppLink from "./AppLink";
import styles from "./MetaPresentation.module.css";

export function MetaResultHeading({ title, sample }: { title: ReactNode; sample: string }) {
  return <h2 className={`${styles.heading} mb-6 flex flex-col gap-2 border-b pb-4 text-xl font-black sm:flex-row sm:items-end sm:justify-between sm:text-2xl`}>
    <span className="min-w-0">{title}</span>
    <span className={`${styles.caption} min-w-0 text-sm font-bold`}>{sample}</span>
  </h2>;
}

export function MetaFilterField({ label, children }: { label: string; children: ReactNode }) {
  return <label className={`${styles.filter} flex min-w-0 flex-col gap-1 text-xs font-bold`}>
    <span>{label}</span>
    {children}
  </label>;
}

type MetaFeedbackState =
  | { kind: "loading" | "no-maps" | "no-candidates" }
  | { kind: "no-sample"; map: string }
  | { kind: "error"; message?: string; onRetry: () => void };

export function MetaFeedback({ locale, state }: { locale: Locale; state: MetaFeedbackState }) {
  const { common, meta } = getMessages(locale);

  if (state.kind === "error") {
    return <div className={`${styles.error} rounded-xl border p-4 text-sm font-bold`}>
      <p role="alert">{state.message || meta.error}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={state.onRetry} className={`${styles.retry} min-h-11 rounded-lg px-4 py-2`}>
          {statStatusMessages[locale].retry}
        </button>
        <AppLink className={styles.link} href={localizedHref(locale, "/maps")}>{common.maps}</AppLink>
        <AppLink className={styles.link} href={localizedHref(locale, "/brawlers")}>{common.brawlers}</AppLink>
      </div>
    </div>;
  }

  const message = {
    loading: meta.loading,
    "no-maps": meta.noMaps,
    "no-sample": meta.insufficient,
    "no-candidates": meta.noCandidates,
  }[state.kind];
  return <div role="status" className={`${styles.status} w-full rounded-xl border p-5 text-center text-sm font-bold`}>
    {state.kind === "no-sample" ? <p className={styles.map}>{state.map}</p> : null}
    <p>{message}</p>
  </div>;
}
