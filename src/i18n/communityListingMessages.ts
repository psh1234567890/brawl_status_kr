import type { Locale } from "./config";

type ListingLabels = readonly [
  popular: string, free: string, question: string, guide: string, show: string, team: string,
  pinned: string, sort: string, latest: string, recommended: string, byComments: string,
  searchBy: string, zoom: string, close: string, imageUnavailable: string, retry: string,
];

const labels = {
  ko: ["인기", "자유", "질문", "공략", "자랑", "팀원 모집", "공지", "정렬", "최신순", "추천순", "댓글순", "검색 범위", "사진 확대", "닫기", "사진을 불러오지 못했어요.", "다시 시도"],
  en: ["Popular", "General", "Questions", "Guides", "Showcase", "Find a team", "Announcement", "Sort", "Newest", "Most recommended", "Most comments", "Search by", "Enlarge photo", "Close", "Could not load the photo.", "Try again"],
  ja: ["人気", "雑談", "質問", "攻略", "自慢", "チーム募集", "お知らせ", "並べ替え", "新着順", "おすすめ順", "コメント数順", "検索対象", "写真を拡大", "閉じる", "写真を読み込めませんでした。", "再試行"],
  "pt-br": ["Populares", "Geral", "Perguntas", "Guias", "Destaques", "Buscar equipe", "Aviso", "Ordenar", "Mais recentes", "Mais recomendados", "Mais comentários", "Buscar por", "Ampliar foto", "Fechar", "Não foi possível carregar a foto.", "Tentar novamente"],
  es: ["Populares", "General", "Preguntas", "Guías", "Logros", "Buscar equipo", "Aviso", "Ordenar", "Más recientes", "Más recomendados", "Más comentarios", "Buscar por", "Ampliar foto", "Cerrar", "No se pudo cargar la foto.", "Reintentar"],
  tr: ["Popüler", "Genel", "Sorular", "Rehberler", "Başarılar", "Takım bul", "Duyuru", "Sırala", "En yeni", "En çok önerilen", "En çok yorumlanan", "Arama alanı", "Fotoğrafı büyüt", "Kapat", "Fotoğraf yüklenemedi.", "Tekrar dene"],
  de: ["Beliebt", "Allgemein", "Fragen", "Anleitungen", "Erfolge", "Teamsuche", "Ankündigung", "Sortieren", "Neueste", "Meistempfohlen", "Meiste Kommentare", "Suchen in", "Foto vergrößern", "Schließen", "Das Foto konnte nicht geladen werden.", "Erneut versuchen"],
  fr: ["Populaires", "Général", "Questions", "Guides", "Exploits", "Chercher une équipe", "Annonce", "Trier", "Plus récents", "Plus recommandés", "Plus commentés", "Rechercher dans", "Agrandir la photo", "Fermer", "Impossible de charger la photo.", "Réessayer"],
  it: ["Popolari", "Generale", "Domande", "Guide", "Traguardi", "Cerca squadra", "Annuncio", "Ordina", "Più recenti", "Più consigliati", "Più commentati", "Cerca in", "Ingrandisci la foto", "Chiudi", "Impossibile caricare la foto.", "Riprova"],
  ru: ["Популярное", "Общее", "Вопросы", "Советы", "Достижения", "Поиск команды", "Объявление", "Сортировка", "Сначала новые", "Больше рекомендаций", "Больше комментариев", "Поиск по", "Увеличить фото", "Закрыть", "Не удалось загрузить фото.", "Повторить"],
} satisfies Record<Locale, ListingLabels>;

const categoryLabels: Record<Locale, string> = {
  ko: "분류", en: "Category", ja: "カテゴリー", "pt-br": "Categoria", es: "Categoría",
  tr: "Kategori", de: "Kategorie", fr: "Catégorie", it: "Categoria", ru: "Категория",
};
export const contactWarnings: Record<Locale, string> = {
  ko: "연락처와 외부 링크를 지워 주세요.", en: "Remove contact details and external links.",
  ja: "連絡先と外部リンクを削除してください。", "pt-br": "Remova dados de contato e links externos.",
  es: "Elimina los datos de contacto y enlaces externos.", tr: "İletişim bilgilerini ve dış bağlantıları kaldırın.",
  de: "Entferne Kontaktdaten und externe Links.", fr: "Supprime les coordonnées et les liens externes.",
  it: "Rimuovi i recapiti e i link esterni.", ru: "Удалите контактные данные и внешние ссылки.",
};
export const guestVisibility: Record<Locale, [string, string]> = {
  ko: ["이 글에서 작성자 숨기기", "작성자 다시 보기"], en: ["Hide author in this thread", "Show author again"],
  ja: ["このスレッドで投稿者を非表示", "投稿者を再表示"], "pt-br": ["Ocultar autor neste tópico", "Mostrar autor"],
  es: ["Ocultar autor en este hilo", "Mostrar autor"], tr: ["Bu başlıkta yazarı gizle", "Yazarı göster"],
  de: ["Autor hier ausblenden", "Autor einblenden"], fr: ["Masquer cet auteur ici", "Afficher cet auteur"],
  it: ["Nascondi autore qui", "Mostra autore"], ru: ["Скрыть автора в этой теме", "Показать автора"],
};
export const guestLabels: Record<Locale, string> = {
  ko: "비회원", en: "Guest", ja: "ゲスト", "pt-br": "Visitante", es: "Invitado",
  tr: "Misafir", de: "Gast", fr: "Invité", it: "Ospite", ru: "Гость",
};
export function getCommunityListingMessages(locale: Locale) {
  const [popular, free, question, guide, show, team, pinned, sort, latest, recommended, byComments,
    searchBy, zoom, close, imageUnavailable, retry] = labels[locale];
  return { category: categoryLabels[locale], popular, free, question, guide, show, team, pinned, sort, latest, recommended, byComments,
    searchBy, zoom, close, imageUnavailable, retry };
}
