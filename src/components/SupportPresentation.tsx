import type { ReactNode } from "react";
import { localizedHref, type Locale } from "../i18n/config";
import { privacyReportLabels } from "../i18n/privacyComplianceMessages";
import { supportMessages } from "../i18n/supportMessages";
import { updateLabels } from "../i18n/updateLabels";
import Link from "./AppLink";
import styles from "./SupportPresentation.module.css";

type SupportContent = {
  title: string;
  body: ReactNode;
};

export function ContactGuide({ locale, label, email, report, children }: {
  locale: Locale;
  label: string;
  email: SupportContent;
  report: SupportContent;
  children?: ReactNode;
}) {
  return <div className={styles.guide} lang={locale}>
    <section className={`${styles.panel} ${styles.email}`} id="email" tabIndex={-1} aria-labelledby="email-heading">
      <h2 id="email-heading">{email.title}</h2>
      {email.body}
      <p className={styles.note}>{supportMessages[locale].emailApp}</p>
    </section>

    <nav className={styles.shortcuts} aria-label={label}>
      <a className={styles.link} href="#report">{report.title}</a>
      <Link className={styles.link} href={localizedHref(locale, "/privacy") + "#requests"}>{privacyReportLabels[locale]}</Link>
      <Link className={styles.link} href={localizedHref(locale, "/updates")}>{updateLabels[locale]}</Link>
    </nav>

    <section className={styles.panel} id="report" tabIndex={-1} aria-labelledby="report-heading">
      <h2 id="report-heading">{report.title}</h2>
      {report.body}
      <a className={styles.link} href="#email">{email.title}</a>
    </section>
    {children}
  </div>;
}

export function PrivacyRequestPanel({ locale, title, children }: {
  locale: Locale;
  title: string;
  children: ReactNode;
}) {
  return <section className={`${styles.panel} ${styles.requests}`} lang={locale} id="requests" tabIndex={-1} aria-labelledby="requests-heading">
    <h2 id="requests-heading">{title}</h2>
    {children}
    <Link className={styles.link} href={localizedHref(locale, "/contact") + "#report"}>
      {supportMessages[locale].report}
    </Link>
  </section>;
}
