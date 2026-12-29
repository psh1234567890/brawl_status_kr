import type { Locale } from "./config";

export const updateLabels = {
  ko: "공지·업데이트", en: "News and updates", ja: "お知らせ・更新情報",
  "pt-br": "Avisos e atualizações", es: "Avisos y novedades", tr: "Duyurular ve güncellemeler",
  de: "Neuigkeiten und Updates", fr: "Annonces et mises à jour",
  it: "Avvisi e aggiornamenti", ru: "Новости и обновления",
} satisfies Record<Locale, string>;
