import Link from "./AppLink";
import type { ReactNode } from "react";
import { localizedHref, type Locale } from "../i18n/config";
import {
  accountPolicyMessages,
  getDocumentPageMessages,
  type DocumentPageMessages,
} from "../i18n/documentPageMessages";
import { privacyReportLabels } from "../i18n/privacyComplianceMessages";
import { supportMessages } from "../i18n/supportMessages";
import { updateLabels } from "../i18n/updateLabels";
import AnalyticsOptOutControl from "./AnalyticsOptOutControl";
import LanguageSwitcher from "./LanguageSwitcher";
import PortalLayout from "./PortalLayout";
import { getCommunityMessages } from "../i18n/communityMessages";

// Switch only after the domain inbox and outbound identity have been verified.
const contactEmail = process.env.BRAWLOOP_CONTACT_EMAIL === "support@brawl-o1.site"
  ? "support@brawl-o1.site" : "seunghunbag76@gmail.com";

type DocumentKey = keyof DocumentPageMessages;
type PageCopy = DocumentPageMessages[DocumentKey];
type Section = PageCopy["sections"][number];
type Block = Section["blocks"][number];

export function DocumentArticlePage({
  locale,
  pageKey,
}: {
  locale: Locale;
  pageKey: Exclude<DocumentKey, "methodology">;
}) {
  const copy: PageCopy = getDocumentPageMessages(locale)[pageKey];
  const accountPolicy = accountPolicyMessages[locale];

  return (
    <main className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 px-4 py-10 text-gray-800">
      <article className="mx-auto min-w-0 max-w-3xl rounded-3xl bg-white p-6 shadow-xl [overflow-wrap:anywhere] sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={localizedHref(locale, "/")}
            className="text-sm font-black text-indigo-600 hover:underline"
          >
            {copy.back}
          </Link>
          <LanguageSwitcher locale={locale} />
        </div>

        <h1 className="mt-6 text-3xl font-black text-indigo-950 sm:text-4xl">{copy.title}</h1>
        {copy.effectiveDate ? (
          <p className="mt-3 text-sm font-bold text-gray-500">{copy.effectiveDate}</p>
        ) : null}
        {copy.intro ? (
          <p className="mt-4 font-semibold leading-7 text-gray-700">{copy.intro}</p>
        ) : null}

        {pageKey === "contact" && (
          <nav aria-label={copy.title} className="mt-3 flex flex-wrap gap-x-4 font-bold text-indigo-700 underline">
            <Link href="#report" prefetch={false} className="inline-flex min-h-11 items-center">
              {supportMessages[locale].report}
            </Link>
            <Link href={localizedHref(locale, "/privacy") + "#requests"} prefetch={false} className="inline-flex min-h-11 items-center">
              {privacyReportLabels[locale]}
            </Link>
            <Link href={localizedHref(locale, "/updates")} prefetch={false} className="inline-flex min-h-11 items-center">
              {updateLabels[locale]}
            </Link>
          </nav>
        )}

        {pageKey === "privacy" ? (
          <section className="mt-8 rounded-2xl border border-indigo-100 bg-indigo-50 p-5">
            <h2 className="text-xl font-black text-indigo-900">{accountPolicy.privacyTitle}</h2>
            <p className="mt-3 font-semibold leading-7 text-gray-700">{accountPolicy.privacyText}</p>
            <Link href={localizedHref(locale, "/account")} className="mt-3 inline-flex min-h-11 items-center font-black text-indigo-700 underline">
              {accountPolicy.accountLink}
            </Link>
          </section>
        ) : null}

        {copy.sections.map((section, index) => {
          const highlighted =
            (pageKey === "about" && index === copy.sections.length - 1) ||
            section.id === "email";

          return (
            <section
              key={`${section.title}-${index}`}
              id={section.id}
              tabIndex={section.id ? -1 : undefined}
              className={
                highlighted
                  ? "mt-8 rounded-2xl border border-indigo-100 bg-indigo-50 p-5"
                  : "mt-8"
              }
            >
              <h2 className="text-xl font-black text-indigo-900">{section.title}</h2>
              <DocumentBlocks blocks={section.blocks} />
              {section.id === "requests" && (
                <Link href={localizedHref(locale, "/contact") + "#report"} prefetch={false}
                  className="mt-2 inline-flex min-h-11 items-center font-bold text-indigo-700 underline">
                  {supportMessages[locale].report}
                </Link>
              )}
            </section>
          );
        })}
        {pageKey === "privacy" ? <AnalyticsOptOutControl locale={locale} /> : null}
        {(pageKey === "privacy" || pageKey === "terms") ? (
          <section className="mt-8 border-t border-gray-100 pt-6">
            <h2 className="text-xl font-black text-indigo-900">{getCommunityMessages(locale).nav}</h2>
            <p className="mt-3 font-semibold leading-7 text-gray-700">{pageKey === "privacy" ? getCommunityMessages(locale).privacy : getCommunityMessages(locale).rulesBody}</p>
            <p className="mt-3 leading-7 text-gray-700">{getCommunityMessages(locale).publicNotice}</p>
            <Link href={localizedHref(locale, "/community")} className="mt-3 inline-flex min-h-11 items-center font-bold text-blue-700 underline">{getCommunityMessages(locale).title}</Link>
          </section>
        ) : null}
        {pageKey === "terms" ? (
          <section className="mt-8 border-t border-gray-100 pt-6">
            <h2 className="text-xl font-black text-indigo-900">{accountPolicy.termsTitle}</h2>
            <p className="mt-3 font-semibold leading-7 text-gray-700">{accountPolicy.termsText}</p>
          </section>
        ) : null}
        {pageKey === "contact" ? (
          <section className="mt-8 border-t border-gray-100 pt-6">
            <h2 className="text-xl font-black text-indigo-900">{accountPolicy.contactTitle}</h2>
            <p className="mt-3 font-semibold leading-7 text-gray-700">{accountPolicy.contactText}</p>
            <Link href={localizedHref(locale, "/account")} className="mt-3 inline-flex min-h-11 items-center font-black text-indigo-700 underline">
              {accountPolicy.accountLink}
            </Link>
          </section>
        ) : null}
      </article>
    </main>
  );
}

export function MethodologyDocumentPage({ locale }: { locale: Locale }) {
  const copy = getDocumentPageMessages(locale).methodology;

  return (
    <PortalLayout
      locale={locale}
      title={copy.title}
      eyebrow={copy.eyebrow}
      description={copy.description}
    >
      {copy.sections.map((section, index) => {
        const hasAction = section.blocks.some((block) => block.type === "action");
        return (
          <section
            key={`${section.title}-${index}`}
            className={
              hasAction
                ? "rounded-lg border border-indigo-100 bg-indigo-50 p-5"
                : "rounded-lg border border-white bg-white p-5 shadow-sm"
            }
          >
            <h2 className="text-xl font-black text-indigo-950">{section.title}</h2>
            <DocumentBlocks blocks={section.blocks} compact />
          </section>
        );
      })}
    </PortalLayout>
  );
}

export function DocumentBlocks({
  blocks,
  compact = false,
}: {
  blocks: readonly Block[];
  compact?: boolean;
}) {
  return (
    <div className={compact ? "mt-3 text-sm font-semibold leading-7 text-gray-600" : "mt-3 font-semibold leading-7 text-gray-700"}>
      {blocks.map((block, index) => (
        <DocumentBlockView key={`${block.type}-${index}`} block={block} />
      ))}
    </div>
  );
}

function DocumentBlockView({ block }: { block: Block }) {
  if (block.type === "list") {
    return (
      <ul className="list-disc space-y-2 pl-5">
        {block.items.map((item) => (
          <li key={item}>{renderEmailPlaceholder(item)}</li>
        ))}
      </ul>
    );
  }

  if (block.type === "action") {
    return (
      <Link
        href="https://github.com/psh1234567890/brawl_status_kr/issues"
        target="_blank"
        rel="noopener noreferrer"
        className="mt-4 inline-flex rounded-lg bg-indigo-700 px-4 py-2 text-sm font-black text-white hover:bg-indigo-800"
      >
        {block.label}
      </Link>
    );
  }

  return <p className="mt-3 first:mt-0">{renderEmailPlaceholder(block.text)}</p>;
}

function renderEmailPlaceholder(text: string): ReactNode {
  if (!text.includes("{email}")) return text;
  const [before, after] = text.split("{email}");
  return (
    <>
      {before}
      <a
        href={`mailto:${contactEmail}`}
        className="inline-block min-h-11 max-w-full py-2 font-black text-indigo-700 underline"
      >
        {contactEmail}
      </a>
      {after}
    </>
  );
}
