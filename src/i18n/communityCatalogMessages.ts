import type { Locale } from "./config";

type CatalogCopy = readonly [
  mapCommunity: string, brawlerCommunity: string, recommendation: string, team: string, guide: string,
  opinion: string, setup: string, discussion: string, counter: string, previous: string,
  empty: string, writeComment: string, writeFirst: string, invalidTarget: string,
];

const messages = {
  ko: ["맵 커뮤니티", "브롤러 커뮤니티", "추천", "조합", "공략", "의견", "세팅", "토론", "카운터", "이전 패치", "연결된 글이 아직 없어요.", "댓글 쓰기", "첫 글 쓰기", "이 맵이나 브롤러의 글을 불러올 수 없어요."],
  en: ["Map community", "Brawler community", "Recommendations", "Team comps", "Guides", "Opinions", "Builds", "Discussion", "Counters", "Previous patch", "No related posts yet.", "Write a comment", "Write the first post", "Could not load posts for this map or brawler."],
  ja: ["マップのコミュニティ", "ブロウラーのコミュニティ", "おすすめ", "編成", "攻略", "意見", "ビルド", "議論", "対策", "以前のパッチ", "関連する投稿はまだありません。", "コメントを書く", "最初の投稿を書く", "このマップやブロウラーの投稿を読み込めません。"],
  "pt-br": ["Comunidade do mapa", "Comunidade do brawler", "Recomendações", "Composições", "Guias", "Opiniões", "Configurações", "Discussão", "Counters", "Atualização anterior", "Ainda não há publicações relacionadas.", "Escrever comentário", "Escrever a primeira publicação", "Não foi possível carregar as publicações deste mapa ou brawler."],
  es: ["Comunidad del mapa", "Comunidad del brawler", "Recomendaciones", "Composiciones", "Guías", "Opiniones", "Configuraciones", "Debate", "Contraataques", "Parche anterior", "Todavía no hay publicaciones relacionadas.", "Escribir un comentario", "Escribir la primera publicación", "No se pudieron cargar las publicaciones de este mapa o brawler."],
  tr: ["Harita topluluğu", "Savaşçı topluluğu", "Öneriler", "Takım dizilimleri", "Rehberler", "Görüşler", "Dizilimler", "Tartışma", "Karşı seçimler", "Önceki yama", "Henüz ilgili gönderi yok.", "Yorum yaz", "İlk gönderiyi yaz", "Bu harita veya savaşçı için gönderiler yüklenemedi."],
  de: ["Karten-Community", "Brawler-Community", "Empfehlungen", "Teamzusammenstellungen", "Anleitungen", "Meinungen", "Ausrüstung", "Diskussion", "Konter", "Früherer Patch", "Es gibt noch keine passenden Beiträge.", "Kommentar schreiben", "Ersten Beitrag schreiben", "Beiträge für diese Karte oder diesen Brawler konnten nicht geladen werden."],
  fr: ["Communauté de la carte", "Communauté du brawler", "Recommandations", "Compositions", "Guides", "Avis", "Configurations", "Discussion", "Contres", "Mise à jour précédente", "Aucune publication associée pour le moment.", "Écrire un commentaire", "Écrire la première publication", "Impossible de charger les publications pour cette carte ou ce brawler."],
  it: ["Community della mappa", "Community del brawler", "Consigli", "Composizioni", "Guide", "Opinioni", "Configurazioni", "Discussione", "Contromosse", "Patch precedente", "Non ci sono ancora post correlati.", "Scrivi un commento", "Scrivi il primo post", "Impossibile caricare i post per questa mappa o questo brawler."],
  ru: ["Сообщество карты", "Сообщество бойца", "Рекомендации", "Составы команд", "Руководства", "Мнения", "Сборки", "Обсуждение", "Контрпики", "Предыдущий патч", "Связанных записей пока нет.", "Написать комментарий", "Написать первую запись", "Не удалось загрузить записи об этой карте или бойце."],
} satisfies Record<Locale, CatalogCopy>;

export function getCommunityCatalogMessages(locale: Locale) {
  const [mapCommunity, brawlerCommunity, recommendation, team, guide, opinion, setup, discussion, counter,
    previous, empty, writeComment, writeFirst, invalidTarget] = messages[locale];
  return { mapCommunity, brawlerCommunity, recommendation, team, guide, opinion, setup, discussion,
    counter, previous, empty, writeComment, writeFirst, invalidTarget };
}
