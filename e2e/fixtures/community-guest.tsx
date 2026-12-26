import { useState } from "react";
import { createRoot } from "react-dom/client";
import CommunityGuestActions, { type CommunityReportPayload } from "../../src/components/community/CommunityGuestActions";
import CommunityGuestForm, { type CommunityGuestFormProps, type CommunityGuestPayload } from "../../src/components/community/CommunityGuestForm";
import { isLocale } from "../../src/i18n/config";

const postId = "11111111-1111-4111-8111-111111111111";
const commentId = "22222222-2222-4222-8222-222222222222";
const otherCommentId = "33333333-3333-4333-8333-333333333333";
const selectedLocale = new URLSearchParams(location.search).get("locale");
const locale = selectedLocale && isLocale(selectedLocale) ? selectedLocale : "en";

async function report(payload: CommunityReportPayload) {
  const response = await fetch("/report", { method: "POST", body: JSON.stringify(payload) });
  return response.json() as Promise<{ status: "received" } | { error: string }>;
}

function Fixture() {
  const [mode, setMode] = useState<CommunityGuestFormProps["mode"]>("post");
  const [replyTo, setReplyTo] = useState(commentId);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState("");
  const [blocked, setBlocked] = useState(false);
  const target = { kind: "post" as const, id: postId, revision: 4 };

  function select(next: CommunityGuestFormProps["mode"]) {
    setMode(next);
    setError(null);
    setResult("");
  }

  async function submit(payload: CommunityGuestPayload) {
    setError(null);
    setResult("");
    const method = mode === "edit" ? "PATCH" : mode === "withdraw" ? "DELETE" : "POST";
    const response = await fetch("/guest", { method, body: JSON.stringify(payload) });
    const data = await response.json();
    if (!response.ok) {
      setError(data.error);
      return false;
    }
    setResult(data.status);
    return true;
  }

  const props = { locale, busy: false, error, onSubmit: submit, onCancel: () => select("post") };
  return <>
    <nav aria-label="Fixture controls">
      {(["post", "comment", "reply", "edit", "withdraw"] as const).map(mode => (
        <button key={mode} onClick={() => select(mode)}>{mode}</button>
      ))}
      <button onClick={() => { setReplyTo(otherCommentId); select("reply"); }}>other reply</button>
    </nav>
    {mode === "post" && <CommunityGuestForm {...props} mode={mode} />}
    {mode === "comment" && <CommunityGuestForm {...props} mode={mode} postId={postId} />}
    {mode === "reply" && <CommunityGuestForm {...props} mode={mode} postId={postId} replyTo={replyTo} />}
    {mode === "edit" && <CommunityGuestForm {...props} mode={mode} target={target}
      initial={{ title: "Original title", body: "Original body" }} />}
    {mode === "withdraw" && <CommunityGuestForm {...props} mode={mode} target={target} />}
    {result && <p role="status">{result}</p>}
    <article aria-label="Guest entry">
      <CommunityGuestActions locale={locale} entry={{ ...target, authorType: "guest", status: "published" }}
        blocked={blocked} onBlockChange={state => setBlocked(state.blocked)} onReport={report}
        onEdit={() => select("edit")} onWithdraw={() => select("withdraw")}>
        <p>Public guest content.</p>
      </CommunityGuestActions>
    </article>
    <article aria-label="Moderated entry">
      <CommunityGuestActions locale={locale} entry={{ ...target, authorType: "guest", status: "hidden" }} onReport={report} />
    </article>
    <article aria-label="Member entry">
      <CommunityGuestActions locale={locale} entry={{ ...target, authorType: "member", status: "published" }}>
        <p>Existing member content.</p>
      </CommunityGuestActions>
    </article>
  </>;
}

document.documentElement.lang = locale;
createRoot(document.getElementById("root")!).render(<Fixture />);
