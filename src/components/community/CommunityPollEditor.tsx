"use client";

import { getParticipationMessages } from "../../i18n/communityParticipationMessages";
import { numberLocales, type Locale } from "../../i18n/config";
import { isCommunityId } from "../../utils/community";
import type { PollDraft, PollOption } from "../../utils/communityParticipation";
import styles from "./CommunityParticipation.module.css";

export type CommunityPollEditorValue = {
  scopeVersion: number;
  enabled: boolean;
  withImages: boolean;
  options: PollOption[];
  maxChoices: number;
  endsAtUtc: string;
};

type PollValidation = { state: "off" } | { state: "ready"; poll: PollDraft }
  | { state: "invalid"; reason: "invalidChoices" | "invalidImages" | "invalidDeadline" };

export function validatePollEditor(
  value: CommunityPollEditorValue, imageIds: readonly string[], now: number,
): PollValidation {
  if (!value.enabled) return { state: "off" };
  const limit = value.withImages ? 3 : 6;
  const options = value.options.map(({ label, imageId }) => ({
    label: label.trim().normalize("NFKC").replace(/\s+/gu, " "),
    ...(value.withImages && imageId ? { imageId } : {}),
  }));
  if (options.length < 2 || options.length > limit || !Number.isInteger(value.maxChoices)
    || value.maxChoices < 1 || value.maxChoices > options.length
    || value.options.some(option => /[\p{Cc}\p{Cf}]/u.test(option.label))
    || options.some(option => !option.label || Array.from(option.label).length > 60)
    || new Set(options.map(option => option.label.toLowerCase())).size !== options.length) {
    return { state: "invalid", reason: "invalidChoices" };
  }
  if (value.withImages && (options.some(option => !option.imageId || !isCommunityId(option.imageId) || !imageIds.includes(option.imageId))
    || new Set(options.map(option => option.imageId?.toLowerCase())).size !== options.length)) {
    return { state: "invalid", reason: "invalidImages" };
  }
  const time = value.endsAtUtc;
  const end = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time) ? Date.parse(time + ":00.000Z") : NaN;
  if (!Number.isFinite(end) || end <= now || end - now > 30 * 86_400_000 || new Date(end).toISOString().slice(0, 16) !== time) {
    return { state: "invalid", reason: "invalidDeadline" };
  }
  return { state: "ready", poll: { options, maxChoices: value.maxChoices, endsAt: new Date(end).toISOString() } };
}

export default function CommunityPollEditor({ locale, scopeVersion, value, attachments, now, busy, onChange }: {
  locale: Locale;
  scopeVersion: number;
  value?: CommunityPollEditorValue;
  attachments: readonly { id: string; name: string }[];
  now: number;
  busy?: boolean;
  onChange: (value: CommunityPollEditorValue, validation: PollValidation) => void;
}) {
  if (value && value.scopeVersion !== scopeVersion) return null;
  const initial: CommunityPollEditorValue = {
    scopeVersion, enabled: false, withImages: false, options: [{ label: "" }, { label: "" }], maxChoices: 1, endsAtUtc: "",
  };
  const current = value ?? initial;
  const { enabled, withImages, options, maxChoices, endsAtUtc } = current;
  const copy = getParticipationMessages(locale);
  const imageIds = attachments.map(item => item.id);
  const result = validatePollEditor(current, imageIds, now);
  const number = new Intl.NumberFormat(numberLocales[locale]);
  const limit = withImages ? 3 : 6;

  function update(change: Partial<CommunityPollEditorValue>) {
    const next = { ...current, ...change };
    onChange(next, validatePollEditor(next, imageIds, now));
  }

  function replace(index: number, change: Partial<PollOption>) {
    update({ options: options.map((option, i) => i === index ? { ...option, ...change } : option) });
  }

  return (
    <fieldset className={styles.panel} aria-label={copy.poll} disabled={busy}>
      <label className={styles.check}>
        <input type="checkbox" checked={enabled} onChange={event => update({ enabled: event.target.checked })} />
        {copy.addPoll}
      </label>
      {enabled && <>
        <label className={styles.check}>
          <input type="checkbox" checked={withImages} disabled={!withImages && options.length > 3}
            onChange={event => update({ withImages: event.target.checked })} />
          {copy.imageChoices}
        </label>
        <div className={styles.list}>
          {options.map((option, index) => (
            <div key={index} className={styles.option}>
              <label className={styles.field}><span>{copy.choice} {number.format(index + 1)}</span>
                <input value={option.label} onChange={event => replace(index, { label: event.target.value })} />
              </label>
              {withImages && <label className={styles.field}><span>{copy.selectImage} {number.format(index + 1)}</span>
                <select value={option.imageId ?? ""} onChange={event => replace(index, { imageId: event.target.value || undefined })}>
                  <option value="">{copy.noImage}</option>
                  {attachments.map(item => (
                    <option key={item.id} value={item.id} disabled={options.some((other, i) => i !== index && other.imageId === item.id)}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>}
              {options.length > 2 && <div className={styles.group}>
                <button type="button" aria-label={copy.remove + " · " + copy.choice + " " + number.format(index + 1)}
                  onClick={() => update({ options: options.filter((_, i) => i !== index), maxChoices: Math.min(options.length - 1, maxChoices) })}>
                  {copy.remove}
                </button>
              </div>}
            </div>
          ))}
        </div>
        {options.length < limit && <div className={styles.group}>
          <button type="button" onClick={() => update({ options: [...options, { label: "" }] })}>{copy.addChoice}</button>
        </div>}
        <label className={styles.field}><span>{copy.limit}</span>
          <select value={maxChoices} onChange={event => update({ maxChoices: Number(event.target.value) })}>
            {options.map((_, index) => <option key={index} value={index + 1}>{number.format(index + 1)}</option>)}
          </select>
        </label>
        <label className={styles.field}><span>{copy.deadline}</span>
          <input type="datetime-local" value={endsAtUtc} onChange={event => update({ endsAtUtc: event.target.value })} />
        </label>
        <p className={styles.muted} role="status">{result.state === "invalid" ? copy[result.reason] : ""}</p>
      </>}
    </fieldset>
  );
}
