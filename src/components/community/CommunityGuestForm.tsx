"use client";

import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { communityGuestError, getCommunityGuestMessages } from "../../i18n/communityGuestMessages";
import { getCommunityListingMessages } from "../../i18n/communityListingMessages";
import { getCommunityMessages } from "../../i18n/communityMessages";
import type { Locale } from "../../i18n/config";
import type { CommunityKind } from "../../utils/community";
import CommunityFormActions from "./CommunityFormActions";
import styles from "./CommunityGuest.module.css";

const categories = ["free", "question", "guide", "show", "team"] as const;
type Category = (typeof categories)[number];
const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;
type Credentials = { password: string };
type Publication = { body: string; acceptRules: true };
type NewEntry = Publication & Credentials & { alias: string };
type ExistingEntry = Credentials & { id: string; revision: number };

export type CommunityGuestPayload =
  | (NewEntry & { kind: "post"; locale: Locale; title: string; category: Category })
  | (NewEntry & { kind: "comment"; postId: string; replyTo?: string })
  | (ExistingEntry & Publication & { kind: "post"; title: string })
  | (ExistingEntry & Publication & { kind: "comment" })
  | (ExistingEntry & { kind: CommunityKind });

type Target = { id: string; kind: CommunityKind; revision: number };

export type CommunityGuestFormProps = {
  locale: Locale;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: CommunityGuestPayload) => Promise<boolean>;
  onCancel: () => void;
} & (
  | { mode: "post"; category?: Category }
  | { mode: "comment"; postId: string }
  | { mode: "reply"; postId: string; replyTo: string }
  | { mode: "edit"; target: Target; initial: { title?: string; body: string } }
  | { mode: "withdraw"; target: Target }
);

export default function CommunityGuestForm(props: CommunityGuestFormProps) {
  let key = props.locale + ":" + props.mode;
  if ("target" in props) key += ":" + props.target.kind + ":" + props.target.id;
  if ("postId" in props) key += ":" + props.postId;
  if (props.mode === "reply") key += ":" + props.replyTo;
  return <GuestForm key={key} {...props} />;
}

function GuestForm(props: CommunityGuestFormProps) {
  const { locale, mode } = props;
  const formId = useId();
  const passwordInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const copy = getCommunityGuestMessages(locale);
  const board = getCommunityMessages(locale);
  const listing = getCommunityListingMessages(locale);
  const busy = props.busy || pending;
  // Preserve early typing in the native fields, but require the client handler to submit.
  const hydrated = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const creating = !("target" in props);
  const withdrawing = mode === "withdraw";
  const post = mode === "post" || ("target" in props && props.target.kind === "post");
  const bodyLimit = post ? 4000 : 1000;
  const error = localError ?? props.error;
  const errorId = formId + "-error";
  const heading = { post: board.write, comment: board.submitComment, reply: copy.reply, edit: copy.edit, withdraw: board.withdraw }[mode];
  const submitLabel = { post: board.submitPost, comment: board.submitComment, reply: copy.reply, edit: copy.save, withdraw: board.withdraw }[mode];

  function invalid(field: string) {
    switch (field) {
      case "alias": return error === "INVALID_ALIAS";
      case "password": return error === "INVALID_PASSWORD";
      case "title": return error?.startsWith("INVALID_TITLE") ?? false;
      case "body": return error === "UNSAFE_CONTENT" || !!error?.startsWith("INVALID_POST_BODY") || !!error?.startsWith("INVALID_COMMENT_BODY");
      case "rules": return error === "RULES_REQUIRED";
      default: return false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hydrated || props.busy || submitting.current) return;
    const form = event.currentTarget;
    const passwordField = passwordInput.current;
    if (!passwordField) return;
    const data = new FormData(form);
    const read = (field: string) => String(data.get(field) ?? "");
    const alias = read("alias").trim().normalize("NFC");
    const title = read("title").normalize("NFKC").trim();
    const body = read("body").normalize("NFKC").trim();
    const password = passwordField.value;

    function fail(code: string, field: string) {
      setLocalError(code);
      const control = field === "password" ? passwordField : form.elements.namedItem(field);
      if (control instanceof HTMLElement) control.focus();
    }

    if (creating && alias && !/^[\p{L}\p{N}_]{1,12}$/u.test(alias)) return fail("INVALID_ALIAS", "alias");
    if (password.trim().length < 8 || password.length > 64 || password.includes("\0")) {
      return fail("INVALID_PASSWORD", "password");
    }
    if (!withdrawing) {
      if (post && (!title || title.length > 100)) return fail("INVALID_TITLE", "title");
      if (!body || body.length > bodyLimit) return fail(post ? "INVALID_POST_BODY" : "INVALID_COMMENT_BODY", "body");
      if (data.get("rules") !== "on") return fail("RULES_REQUIRED", "rules");
    }

    const publication = { body, acceptRules: true as const };
    let payload: CommunityGuestPayload;
    switch (props.mode) {
      case "post":
        payload = { kind: "post", locale, password, alias: alias || "ㅇㅇ", title,
          category: read("category") as Category, ...publication };
        break;
      case "comment":
      case "reply":
        payload = { kind: "comment", postId: props.postId, password, alias: alias || "ㅇㅇ", ...publication,
          ...(props.mode === "reply" ? { replyTo: props.replyTo } : {}) };
        break;
      case "edit":
        payload = { ...props.target, password, ...publication, ...(post ? { title } : {}) };
        break;
      case "withdraw":
        payload = { ...props.target, password };
        break;
    }

    setLocalError(null);
    submitting.current = true;
    setPending(true);
    try {
      if (await props.onSubmit(payload)) {
        passwordField.value = "";
        form.reset();
      }
    } catch {
      setLocalError("COMMUNITY_UNAVAILABLE");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function cancel() {
    if (busy) return;
    if (passwordInput.current) passwordInput.current.value = "";
    passwordInput.current?.form?.reset();
    setLocalError(null);
    props.onCancel();
  }

  return (
    <form className={styles.panel} method="post" aria-labelledby={formId + "-heading"} noValidate
      onSubmit={submit}>
      <h2 id={formId + "-heading"}>{heading} <span className={styles.badge}>{copy.guest}</span></h2>
      <fieldset className={styles.fields} disabled={busy}>
        {creating && <label className={styles.field}>
          {copy.alias}
          <input name="alias" defaultValue="ㅇㅇ" maxLength={24} spellCheck={false} autoComplete="off"
            aria-invalid={invalid("alias")} aria-describedby={formId + "-alias" + (invalid("alias") ? " " + errorId : "")} />
          <small id={formId + "-alias"}>{copy.aliasHint}</small>
        </label>}
        <label className={styles.field}>
          {copy.password}
          <input ref={passwordInput} type="password" required minLength={8} maxLength={64}
            autoComplete={creating ? "new-password" : "off"}
            aria-invalid={invalid("password")} aria-describedby={formId + "-password" + (invalid("password") ? " " + errorId : "")} />
          <small id={formId + "-password"}>{creating ? copy.newPasswordHint : copy.existingPasswordHint}</small>
        </label>
        {props.mode === "post" && <label className={styles.field}>
          {copy.category}
          <select name="category" defaultValue={props.category ?? "free"}>
            {categories.map(category => <option key={category} value={category}>{listing[category]}</option>)}
          </select>
        </label>}
        {!withdrawing && post && <label className={styles.field}>
          {board.titleLabel}
          <input name="title" defaultValue={props.mode === "edit" ? props.initial.title : ""} required maxLength={100}
            aria-invalid={invalid("title")} aria-describedby={invalid("title") ? errorId : undefined} />
        </label>}
        {!withdrawing && <>
          <label className={styles.field}>
            {post ? board.bodyLabel : board.commentLabel}
            <textarea name="body" defaultValue={props.mode === "edit" ? props.initial.body : ""} required
              maxLength={bodyLimit} rows={post ? 6 : 3}
              aria-invalid={invalid("body")} aria-describedby={invalid("body") ? errorId : undefined} />
          </label>
          <p id={formId + "-public"} className={styles.notice}>{copy.publicNotice}</p>
          <details>
            <summary>{board.rulesTitle}</summary>
            <p>{board.rulesBody}</p>
          </details>
          <label className={styles.consent}>
            <input type="checkbox" name="rules" required aria-invalid={invalid("rules")}
              aria-describedby={formId + "-public" + (invalid("rules") ? " " + errorId : "")} />
            {copy.agreement}
          </label>
        </>}
        {withdrawing && <p className={styles.notice}>{copy.withdrawnNotice}</p>}
        <CommunityFormActions className={styles.actions}>
          <button type="submit" disabled={!hydrated} className={withdrawing ? styles.danger : styles.primary}>{submitLabel}</button>
          <button type="button" onClick={cancel}>{copy.cancel}</button>
        </CommunityFormActions>
      </fieldset>
      {busy && <p role="status">{board.loading}</p>}
      {error && <p id={errorId} role="alert" className={styles.error}>
        {creating && error === "NOT_FOUND" ? copy.unavailable : communityGuestError(locale, error)}
      </p>}
    </form>
  );
}
