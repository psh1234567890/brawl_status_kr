import type { Locale } from "./config";

// Public history only. Add a dated entry after verifying its production release.
// Keep drafts and disabled features out of this module.
type PublishedUpdate = {
  date: string;
  changes: Record<Locale, readonly string[]>;
};

export const publishedUpdates: readonly PublishedUpdate[] = [
  {
    date: "2026-12-28",
    changes: {
      ko: ["전적을 불러오는 중에도 다른 플레이어 태그로 검색할 수 있어요.", "홈에서 맵이 바뀔 때 현재 열려 있는 맵과 남은 시간을 갱신해요."],
      en: ["You can search for another player tag while a lookup is still loading.", "The home page updates the active maps and time left when maps rotate."],
      ja: ["検索中でも別のプレイヤータグを検索できるようになりました。", "マップの切り替え時にホームの開催中マップと残り時間を更新します。"],
      "pt-br": ["Você pode buscar outra tag de jogador enquanto uma busca está carregando.", "A página inicial atualiza os mapas ativos e o tempo restante a cada rotação."],
      es: ["Puedes buscar otra etiqueta de jugador mientras se carga una búsqueda.", "Al cambiar la rotación, la página de inicio actualiza los mapas activos y el tiempo restante."],
      tr: ["Bir arama sürerken başka bir oyuncu etiketi arayabilirsin.", "Haritalar değiştiğinde ana sayfadaki aktif haritalar ve kalan süre güncellenir."],
      de: ["Du kannst nach einem anderen Spieler-Tag suchen, während eine Suche noch läuft.", "Bei einem Kartenwechsel aktualisiert die Startseite die aktiven Karten und die Restzeit."],
      fr: ["Vous pouvez rechercher un autre identifiant de joueur pendant une recherche.", "La page d’accueil actualise les cartes actives et le temps restant à chaque rotation."],
      it: ["Puoi cercare un altro tag giocatore mentre è in corso una ricerca.", "A ogni rotazione la pagina iniziale aggiorna le mappe attive e il tempo rimanente."],
      ru: ["Пока идёт поиск, можно ввести другой тег игрока и начать новый поиск.", "При смене карт на главной странице обновляются активные карты и оставшееся время."],
    },
  },
];
