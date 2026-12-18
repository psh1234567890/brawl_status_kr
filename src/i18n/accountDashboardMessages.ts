import type { Locale } from "./config";

type DashboardCopy = {
  searchMine: string; title: string; subtitle: string; profile: string; player: string;
  loading: string; unavailable: string; noTag: string; configure: string;
  trophies: string; highest: string; victories: string; brawlers: string;
  myPlayer: string; openSearch: string; personalBests: string; noBests: string;
  rankings: string; today: string; week: string; all: string;
  rank: string; unranked: string; recent: string; browserOnly: string;
  noRecent: string; recentBests: string; noActivity: string; edit: string;
};
const ko: DashboardCopy = {
  searchMine: "내 대표 태그 바로 검색", title: "마이페이지 대시보드",
  subtitle: "내 플레이어 정보, 개인 최고기록, 서버 검증 순위를 한눈에 확인해.",
  profile: "계정", player: "대표 태그", loading: "불러오는 중…", unavailable: "정보를 불러오지 못했어.",
  noTag: "대표 태그를 아직 등록하지 않았어.", configure: "아래 계정 설정에서 대표 태그를 등록해 줘.",
  trophies: "현재 트로피", highest: "최고 트로피", victories: "3대3 승리", brawlers: "보유 브롤러",
  myPlayer: "내 플레이어", openSearch: "플레이어 검색 화면으로 이동",
  personalBests: "개인 최고기록 요약", noBests: "아직 동기화된 기록이 없어.",
  rankings: "내 서버 검증 랭킹", today: "오늘", week: "최근 7일", all: "전체",
  rank: "{rank}위", unranked: "기록 없음", recent: "이 기기의 최근 검색 태그",
  browserOnly: "최근 검색은 이 브라우저에만 저장돼. 계정 활동 추적 기록이 아니야.",
  noRecent: "아직 이 기기에서 검색한 태그가 없어.", recentBests: "최근 최고기록 갱신",
  noActivity: "최근 갱신된 개인 최고기록이 없어.", edit: "프로필 설정",
};
const en: DashboardCopy = {
  searchMine: "Search my saved player tag", title: "My dashboard",
  subtitle: "View your saved player, personal bests and server-verified rankings together.",
  profile: "Account", player: "Saved tag", loading: "Loading…", unavailable: "Could not load the data.",
  noTag: "No saved player tag yet.", configure: "Add your tag in the account settings below.",
  trophies: "Trophies", highest: "Highest trophies", victories: "3v3 wins", brawlers: "Brawlers",
  myPlayer: "My player", openSearch: "Go to player search", personalBests: "Personal best snapshot",
  noBests: "No synced personal bests yet.", rankings: "My verified ranks",
  today: "Today", week: "Last 7 days", all: "All time",
  rank: "Rank {rank}", unranked: "No result", recent: "Recent searches on this device",
  browserOnly: "Recent searches belong only to this browser, not a server-side account activity log.",
  noRecent: "No searches on this device yet.", recentBests: "Latest best-score updates",
  noActivity: "No recent personal-best updates.", edit: "Account settings",
};
export const accountDashboardMessages: Record<Locale, DashboardCopy> = {
  ko, en,

  ja: {
    searchMine: "登録タグを検索", title: "マイページ", subtitle: "プレイヤー情報、自己ベストとランキングを確認できます。",
    profile: "アカウント", player: "登録タグ", loading: "読み込み中…", unavailable: "情報を読み込めませんでした。",
    noTag: "プレイヤータグは未登録です。", configure: "下のアカウント設定でタグを登録してください。",
    trophies: "現在のトロフィー", highest: "最高トロフィー", victories: "3対3の勝利数", brawlers: "所持ブロウラー",
    myPlayer: "自分のプレイヤー情報", openSearch: "プレイヤー検索へ", personalBests: "自己ベストの一覧", noBests: "同期済みの自己ベストはありません。",
    rankings: "サーバー認証済みの順位", today: "今日", week: "過去7日間", all: "全期間", rank: "{rank}位", unranked: "記録なし",
    recent: "この端末での最近の検索", browserOnly: "検索履歴はこのブラウザだけに保存されます。", noRecent: "この端末での検索履歴はまだありません。",
    recentBests: "最近更新した自己ベスト", noActivity: "最近更新した自己ベストはありません。", edit: "プロフィール設定",
  },
  "pt-br": {
    searchMine: "Buscar minha tag", title: "Meu painel", subtitle: "Veja o perfil salvo, seus recordes e suas posições verificadas.",
    profile: "Conta", player: "Tag salva", loading: "Carregando…", unavailable: "Não foi possível carregar as informações.",
    noTag: "Nenhuma tag salva.", configure: "Adicione sua tag nas configurações da conta abaixo.",
    trophies: "Troféus atuais", highest: "Recorde de troféus", victories: "Vitórias em 3 contra 3", brawlers: "Brawlers obtidos",
    myPlayer: "Meu perfil de jogador", openSearch: "Ir à busca de jogadores", personalBests: "Resumo dos recordes", noBests: "Nenhum recorde sincronizado.",
    rankings: "Minhas posições verificadas", today: "Hoje", week: "Últimos 7 dias", all: "Desde o início", rank: "{rank}º lugar", unranked: "Sem resultado",
    recent: "Buscas neste dispositivo", browserOnly: "As buscas recentes ficam apenas neste navegador.", noRecent: "Ainda não há buscas neste dispositivo.",
    recentBests: "Recordes atualizados recentemente", noActivity: "Nenhum recorde atualizado recentemente.", edit: "Configurações do perfil",
  },
  es: {
    searchMine: "Buscar mi etiqueta", title: "Mi panel", subtitle: "Consulta tu perfil guardado, tus récords y tus puestos verificados.",
    profile: "Cuenta", player: "Etiqueta guardada", loading: "Cargando…", unavailable: "No se pudieron cargar los datos.",
    noTag: "Todavía no has guardado una etiqueta.", configure: "Añade tu etiqueta en los ajustes de la cuenta.",
    trophies: "Trofeos actuales", highest: "Récord de trofeos", victories: "Victorias en 3 contra 3", brawlers: "Brawlers conseguidos",
    myPlayer: "Mi perfil de jugador", openSearch: "Ir a la búsqueda de jugadores", personalBests: "Resumen de récords personales", noBests: "Aún no hay récords sincronizados.",
    rankings: "Mis puestos verificados", today: "Hoy", week: "Últimos 7 días", all: "Desde el inicio", rank: "Puesto {rank}", unranked: "Sin resultado",
    recent: "Búsquedas en este dispositivo", browserOnly: "Las búsquedas recientes solo se guardan en este navegador.", noRecent: "Todavía no hay búsquedas en este dispositivo.",
    recentBests: "Récords actualizados recientemente", noActivity: "No hay récords actualizados recientemente.", edit: "Ajustes del perfil",
  },
  tr: {
    searchMine: "Kayıtlı etiketimi ara", title: "Panelim", subtitle: "Kayıtlı oyuncu profilini, kişisel rekorlarını ve doğrulanmış sıralamalarını gör.",
    profile: "Hesap", player: "Kayıtlı etiket", loading: "Yükleniyor…", unavailable: "Bilgiler yüklenemedi.",
    noTag: "Henüz kayıtlı oyuncu etiketi yok.", configure: "Aşağıdaki hesap ayarlarından etiketini ekle.",
    trophies: "Mevcut kupalar", highest: "Kupa rekoru", victories: "3'e 3 galibiyet", brawlers: "Sahip olunan savaşçılar",
    myPlayer: "Oyuncu profilim", openSearch: "Oyuncu aramasına git", personalBests: "Kişisel rekor özeti", noBests: "Henüz eşitlenmiş rekor yok.",
    rankings: "Doğrulanmış sıralamalarım", today: "Bugün", week: "Son 7 gün", all: "Tüm zamanlar", rank: "{rank}. sıra", unranked: "Sonuç yok",
    recent: "Bu cihazdaki son aramalar", browserOnly: "Son aramalar yalnızca bu tarayıcıda saklanır.", noRecent: "Bu cihazda henüz arama yok.",
    recentBests: "Son güncellenen rekorlar", noActivity: "Yakın zamanda güncellenen rekor yok.", edit: "Profil ayarları",
  },
  de: {
    searchMine: "Meinen Tag suchen", title: "Mein Dashboard", subtitle: "Dein gespeichertes Spielerprofil, deine Bestleistungen und bestätigten Platzierungen auf einen Blick.",
    profile: "Konto", player: "Gespeicherter Tag", loading: "Wird geladen…", unavailable: "Die Daten konnten nicht geladen werden.",
    noTag: "Noch kein Spieler-Tag gespeichert.", configure: "Füge deinen Tag unten in den Kontoeinstellungen hinzu.",
    trophies: "Aktuelle Trophäen", highest: "Trophäenrekord", victories: "3-gegen-3-Siege", brawlers: "Eigene Brawler",
    myPlayer: "Mein Spielerprofil", openSearch: "Zur Spielersuche", personalBests: "Persönliche Bestleistungen", noBests: "Noch keine synchronisierten Bestleistungen.",
    rankings: "Meine bestätigten Platzierungen", today: "Heute", week: "Letzte 7 Tage", all: "Gesamt", rank: "Platz {rank}", unranked: "Kein Ergebnis",
    recent: "Letzte Suchen auf diesem Gerät", browserOnly: "Der Suchverlauf bleibt in diesem Browser.", noRecent: "Noch keine Suchen auf diesem Gerät.",
    recentBests: "Zuletzt aktualisierte Bestleistungen", noActivity: "Keine kürzlich aktualisierten Bestleistungen.", edit: "Profileinstellungen",
  },
  fr: {
    searchMine: "Rechercher mon tag", title: "Mon tableau de bord", subtitle: "Retrouvez votre profil enregistré, vos records et vos classements vérifiés.",
    profile: "Compte", player: "Tag enregistré", loading: "Chargement…", unavailable: "Impossible de charger les données.",
    noTag: "Aucun tag joueur enregistré.", configure: "Ajoutez votre tag dans les paramètres du compte ci-dessous.",
    trophies: "Trophées actuels", highest: "Record de trophées", victories: "Victoires en 3 contre 3", brawlers: "Brawlers obtenus",
    myPlayer: "Mon profil joueur", openSearch: "Accéder à la recherche de joueurs", personalBests: "Records personnels", noBests: "Aucun record synchronisé.",
    rankings: "Mes classements vérifiés", today: "Aujourd’hui", week: "7 derniers jours", all: "Depuis le début", rank: "Rang {rank}", unranked: "Aucun résultat",
    recent: "Recherches sur cet appareil", browserOnly: "Les recherches récentes restent dans ce navigateur.", noRecent: "Aucune recherche sur cet appareil.",
    recentBests: "Records mis à jour récemment", noActivity: "Aucun record mis à jour récemment.", edit: "Paramètres du profil",
  },
  it: {
    searchMine: "Cerca il mio tag", title: "La mia dashboard", subtitle: "Consulta il profilo salvato, i record personali e le posizioni verificate.",
    profile: "Account", player: "Tag salvato", loading: "Caricamento…", unavailable: "Impossibile caricare i dati.",
    noTag: "Nessun tag giocatore salvato.", configure: "Aggiungi il tag nelle impostazioni dell’account qui sotto.",
    trophies: "Trofei attuali", highest: "Record di trofei", victories: "Vittorie in 3 contro 3", brawlers: "Brawler ottenuti",
    myPlayer: "Il mio profilo giocatore", openSearch: "Vai alla ricerca dei giocatori", personalBests: "Record personali", noBests: "Nessun record sincronizzato.",
    rankings: "Le mie posizioni verificate", today: "Oggi", week: "Ultimi 7 giorni", all: "Da sempre", rank: "Posizione {rank}", unranked: "Nessun risultato",
    recent: "Ricerche su questo dispositivo", browserOnly: "Le ricerche recenti restano in questo browser.", noRecent: "Nessuna ricerca su questo dispositivo.",
    recentBests: "Record aggiornati di recente", noActivity: "Nessun record aggiornato di recente.", edit: "Impostazioni del profilo",
  },
  ru: {
    searchMine: "Найти мой тег", title: "Моя панель", subtitle: "Здесь собраны сохранённый профиль, личные рекорды и подтверждённые места в рейтинге.",
    profile: "Аккаунт", player: "Сохранённый тег", loading: "Загрузка…", unavailable: "Не удалось загрузить данные.",
    noTag: "Тег игрока ещё не сохранён.", configure: "Добавьте тег в настройках аккаунта ниже.",
    trophies: "Текущие трофеи", highest: "Рекорд трофеев", victories: "Победы в боях 3 на 3", brawlers: "Полученные бойцы",
    myPlayer: "Мой профиль игрока", openSearch: "Перейти к поиску игроков", personalBests: "Личные рекорды", noBests: "Синхронизированных рекордов пока нет.",
    rankings: "Мои подтверждённые места", today: "Сегодня", week: "Последние 7 дней", all: "За всё время", rank: "Место {rank}", unranked: "Нет результата",
    recent: "Поиски на этом устройстве", browserOnly: "Недавние запросы хранятся только в этом браузере.", noRecent: "На этом устройстве ещё не было поисков.",
    recentBests: "Недавно обновлённые рекорды", noActivity: "Недавно обновлённых рекордов нет.", edit: "Настройки профиля",
  },
};
