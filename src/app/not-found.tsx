"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import Link from "../components/AppLink";
import { defaultLocale, isLocalizedLocale, localizedHref, type Locale } from "../i18n/config";

const messages = {
  ko: ["페이지를 찾을 수 없어요", "전적 검색으로 돌아가기"],
  en: ["Page not found", "Back to player search"],
  ja: ["ページが見つかりません", "プレイヤー検索に戻る"],
  "pt-br": ["Página não encontrada", "Voltar à busca de jogadores"],
  es: ["Página no encontrada", "Volver a la búsqueda de jugadores"],
  tr: ["Sayfa bulunamadı", "Oyuncu aramaya dön"],
  de: ["Seite nicht gefunden", "Zurück zur Spielersuche"],
  fr: ["Page introuvable", "Retour à la recherche de joueurs"],
  it: ["Pagina non trovata", "Torna alla ricerca dei giocatori"],
  ru: ["Страница не найдена", "Вернуться к поиску игроков"],
} satisfies Record<Locale, [string, string]>;

const subscribe = () => () => {};

export default function NotFound() {
  // The static 404 HTML is shared by all paths. Match it on the first render.
  const pathname = usePathname();
  const prefix = useSyncExternalStore(subscribe, () => pathname.split("/")[1], () => defaultLocale);
  const locale = isLocalizedLocale(prefix) ? prefix : defaultLocale;
  const [title, back] = messages[locale];
  return (
    <main lang={locale} className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center gap-5 px-5 text-center">
      <p className="font-bold text-[#5842ce]">Brawloop · 404</p>
      <h1 className="text-2xl font-black">{title}</h1>
      <Link href={localizedHref(locale, "/")} prefetch={false} className="rounded-xl bg-[#5842ce] px-5 py-3 font-bold text-white">
        {back}
      </Link>
    </main>
  );
}
