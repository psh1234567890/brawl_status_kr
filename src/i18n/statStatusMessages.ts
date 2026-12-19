import type { Locale } from "./config";

type StatStatusCopy = {
  loading: string;
  failed: string;
  none: string;
  retry: string;
  battleFailedBody: string;
  historyFailedTitle: string;
  historyFailedBody: string;
};

/** Wording for figures that are still loading, failed to load, or have no records behind them. */
export const statStatusMessages: Record<Locale, StatStatusCopy> = {
  ko: {
    loading: "불러오는 중", failed: "불러오지 못함", none: "기록 없음", retry: "다시 시도",
    battleFailedBody: "프로필은 볼 수 있지만 최근 전투 기록을 가져오지 못했습니다. 잠시 후 다시 시도해 주세요.",
    historyFailedTitle: "누적 기록을 불러오지 못했습니다",
    historyFailedBody: "프로필과 최근 전투는 그대로 볼 수 있습니다. 잠시 후 다시 시도해 주세요.",
  },
  en: {
    loading: "Loading", failed: "Could not load", none: "No battles", retry: "Try again",
    battleFailedBody: "The profile is available, but the recent battle log could not be loaded. Try again in a moment.",
    historyFailedTitle: "Could not load accumulated history",
    historyFailedBody: "The profile and recent battles are still available. Try again in a moment.",
  },
  ja: {
    loading: "読み込み中", failed: "読み込めませんでした", none: "記録なし", retry: "再試行",
    battleFailedBody: "プロフィールは表示できますが、最近のバトル履歴を取得できませんでした。しばらくしてからもう一度お試しください。",
    historyFailedTitle: "累積記録を読み込めませんでした",
    historyFailedBody: "プロフィールと最近のバトルは引き続き確認できます。しばらくしてからもう一度お試しください。",
  },
  "pt-br": {
    loading: "Carregando", failed: "Não foi possível carregar", none: "Sem batalhas", retry: "Tentar novamente",
    battleFailedBody: "O perfil está disponível, mas não foi possível carregar o histórico de batalhas recentes. Tente novamente em instantes.",
    historyFailedTitle: "Não foi possível carregar o histórico acumulado",
    historyFailedBody: "O perfil e as batalhas recentes continuam disponíveis. Tente novamente em instantes.",
  },
  es: {
    loading: "Cargando", failed: "No se pudo cargar", none: "Sin batallas", retry: "Reintentar",
    battleFailedBody: "El perfil está disponible, pero no se pudo cargar el historial de batallas recientes. Inténtalo de nuevo en un momento.",
    historyFailedTitle: "No se pudo cargar el historial acumulado",
    historyFailedBody: "El perfil y las batallas recientes siguen disponibles. Inténtalo de nuevo en un momento.",
  },
  tr: {
    loading: "Yükleniyor", failed: "Yüklenemedi", none: "Savaş yok", retry: "Tekrar dene",
    battleFailedBody: "Profil görüntülenebiliyor ancak son savaş geçmişi yüklenemedi. Biraz sonra tekrar dene.",
    historyFailedTitle: "Birikmiş geçmiş yüklenemedi",
    historyFailedBody: "Profil ve son savaşlar görüntülenmeye devam ediyor. Biraz sonra tekrar dene.",
  },
  de: {
    loading: "Wird geladen", failed: "Konnte nicht geladen werden", none: "Keine Kämpfe", retry: "Erneut versuchen",
    battleFailedBody: "Das Profil ist verfügbar, aber der aktuelle Kampfverlauf konnte nicht geladen werden. Versuche es gleich noch einmal.",
    historyFailedTitle: "Gesammelter Verlauf konnte nicht geladen werden",
    historyFailedBody: "Profil und letzte Kämpfe sind weiterhin verfügbar. Versuche es gleich noch einmal.",
  },
  fr: {
    loading: "Chargement", failed: "Chargement impossible", none: "Aucun combat", retry: "Réessayer",
    battleFailedBody: "Le profil est disponible, mais l’historique récent des combats n’a pas pu être chargé. Réessayez dans un instant.",
    historyFailedTitle: "Impossible de charger l’historique cumulé",
    historyFailedBody: "Le profil et les combats récents restent disponibles. Réessayez dans un instant.",
  },
  it: {
    loading: "Caricamento", failed: "Caricamento non riuscito", none: "Nessuna battaglia", retry: "Riprova",
    battleFailedBody: "Il profilo è disponibile, ma non è stato possibile caricare la cronologia recente delle battaglie. Riprova tra poco.",
    historyFailedTitle: "Impossibile caricare la cronologia accumulata",
    historyFailedBody: "Il profilo e le battaglie recenti restano disponibili. Riprova tra poco.",
  },
  ru: {
    loading: "Загрузка", failed: "Не удалось загрузить", none: "Нет боёв", retry: "Повторить",
    battleFailedBody: "Профиль доступен, но загрузить историю недавних боёв не удалось. Повторите попытку чуть позже.",
    historyFailedTitle: "Не удалось загрузить накопленную историю",
    historyFailedBody: "Профиль и недавние бои по-прежнему доступны. Повторите попытку чуть позже.",
  },
};
