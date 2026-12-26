import type { Locale } from "./config";

type EngagementCopy = readonly [
  title: string, period: string, day: string, week: string, month: string, empty: string,
  recommend: string, recommendations: string, bookmark: string, ownPost: string, originalUnavailable: string,
  noLongerPublic: string,
];

const messages = {
  ko: ["인기 게시글", "집계 기간", "일간", "주간", "월간", "이 기간에 인기 게시글이 없어요.", "추천", "추천 수", "북마크", "내 글은 추천할 수 없어요.", "원댓글을 볼 수 없어요.", "게시글을 더 이상 볼 수 없어요."],
  en: ["Popular posts", "Time range", "Daily", "Weekly", "Monthly", "No popular posts in this period.", "Recommend", "Recommendations", "Bookmark", "You can’t recommend your own post.", "Original comment unavailable.", "This post is no longer available."],
  ja: ["人気の投稿", "集計期間", "日間", "週間", "月間", "この期間の人気投稿はありません。", "おすすめ", "おすすめ数", "ブックマーク", "自分の投稿はおすすめできません。", "元のコメントを表示できません。", "この投稿は表示できなくなりました。"],
  "pt-br": ["Publicações populares", "Período", "Diário", "Semanal", "Mensal", "Nenhuma publicação popular neste período.", "Recomendar", "Recomendações", "Favorito", "Você não pode recomendar a sua própria publicação.", "Comentário original indisponível.", "Esta publicação não está mais disponível."],
  es: ["Publicaciones populares", "Periodo", "Diario", "Semanal", "Mensual", "No hay publicaciones populares en este periodo.", "Recomendar", "Recomendaciones", "Marcador", "No puedes recomendar tu propia publicación.", "El comentario original no está disponible.", "Esta publicación ya no está disponible."],
  tr: ["Popüler gönderiler", "Zaman aralığı", "Günlük", "Haftalık", "Aylık", "Bu dönemde popüler gönderi yok.", "Öner", "Öneri sayısı", "Yer imi", "Kendi gönderini öneremezsin.", "İlk yorum görüntülenemiyor.", "Bu gönderi artık görüntülenemiyor."],
  de: ["Beliebte Beiträge", "Zeitraum", "Täglich", "Wöchentlich", "Monatlich", "In diesem Zeitraum gibt es keine beliebten Beiträge.", "Empfehlen", "Empfehlungen", "Lesezeichen", "Du kannst deinen eigenen Beitrag nicht empfehlen.", "Der ursprüngliche Kommentar ist nicht verfügbar.", "Dieser Beitrag ist nicht mehr verfügbar."],
  fr: ["Publications populaires", "Période", "Jour", "Semaine", "Mois", "Aucune publication populaire sur cette période.", "Recommander", "Recommandations", "Favori", "Tu ne peux pas recommander ta propre publication.", "Le commentaire d’origine est indisponible.", "Cette publication n’est plus disponible."],
  it: ["Post popolari", "Periodo", "Giornalieri", "Settimanali", "Mensili", "Nessun post popolare in questo periodo.", "Consiglia", "Raccomandazioni", "Segnalibro", "Non puoi consigliare il tuo post.", "Il commento originale non è disponibile.", "Questo post non è più disponibile."],
  ru: ["Популярные записи", "Период", "За день", "За неделю", "За месяц", "За этот период нет популярных записей.", "Рекомендовать", "Рекомендации", "Закладка", "Свою запись рекомендовать нельзя.", "Исходный комментарий недоступен.", "Эта запись больше недоступна."],
} satisfies Record<Locale, EngagementCopy>;

export function getCommunityEngagementMessages(locale: Locale) {
  const [title, period, day, week, month, empty, recommend, recommendations, bookmark, ownPost,
    originalUnavailable, noLongerPublic] = messages[locale];
  return { title, period, day, week, month, empty, recommend, recommendations, bookmark, ownPost,
    originalUnavailable, noLongerPublic };
}
