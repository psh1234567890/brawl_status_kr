import { localizedHref, numberLocales, type Locale } from "../i18n/config";
import { publishedUpdates } from "../i18n/publishedUpdates";
import { getMessages } from "../i18n/messages";
import Link from "./AppLink";
import styles from "./SupportPresentation.module.css";

export default function PublishedUpdatesList({ locale }: { locale: Locale }) {
  const format = new Intl.DateTimeFormat(numberLocales[locale], { dateStyle: "long", timeZone: "Asia/Seoul" });
  const updates = [...publishedUpdates].sort((a, b) => b.date.localeCompare(a.date));

  return <div className={styles.updates} lang={locale}>
    {updates.map(({ date, changes }) => (
      <section key={date} className={styles.panel} aria-labelledby={`update-${date}`}>
        <h2 id={`update-${date}`}>
          <time className={styles.date} dateTime={date}>{format.format(new Date(`${date}T00:00:00+09:00`))}</time>
        </h2>
        <ul className={styles.changes}>
          {changes[locale].map(text => <li key={text}>{text}</li>)}
        </ul>
      </section>
    ))}
    <Link className={styles.link} href={localizedHref(locale, "/contact") + "#email"}>
      {getMessages(locale).home.contact}
    </Link>
  </div>;
}
