import type { Locale } from "./config";

type ProfileCopy = readonly [
  profile: string, edit: string, preview: string, photo: string, choosePhoto: string, removePhoto: string,
  bio: string, favorite: string, playerTag: string, visibility: string, none: string, saved: string,
];
type ActivityCopy = readonly [
  activity: string, comments: string, bookmarks: string, blocked: string, notifications: string,
  unblock: string, read: string, unread: string, preferences: string, reply: string, notice: string,
  empty: string, openPost: string,
];
type FaultCopy = readonly [invalid: string, forbidden: string, conflict: string, tooLarge: string, missing: string];

const profiles = {
  ko: ["커뮤니티 프로필", "프로필 편집", "공개 미리보기", "프로필 사진", "사진 선택", "사진 제거", "소개", "대표 브롤러", "대표 플레이어 태그", "공개할 항목", "선택 안 함", "프로필을 저장했어요."],
  en: ["Community profile", "Edit profile", "Public preview", "Profile photo", "Choose photo", "Remove photo", "Bio", "Favorite brawler", "Preferred player tag", "Show on public profile", "None selected", "Profile saved."],
  ja: ["コミュニティプロフィール", "プロフィールを編集", "公開プレビュー", "プロフィール写真", "写真を選ぶ", "写真を削除", "自己紹介", "お気に入りのブロウラー", "代表プレイヤータグ", "公開する項目", "選択なし", "プロフィールを保存しました。"],
  "pt-br": ["Perfil da comunidade", "Editar perfil", "Prévia pública", "Foto do perfil", "Escolher foto", "Remover foto", "Biografia", "Brawler favorito", "Tag de jogador preferida", "Mostrar no perfil público", "Nada selecionado", "Perfil salvo."],
  es: ["Perfil de la comunidad", "Editar perfil", "Vista previa pública", "Foto de perfil", "Elegir foto", "Quitar foto", "Biografía", "Brawler favorito", "Etiqueta de jugador preferida", "Mostrar en el perfil público", "Sin selección", "Perfil guardado."],
  tr: ["Topluluk profili", "Profili düzenle", "Herkese açık önizleme", "Profil fotoğrafı", "Fotoğraf seç", "Fotoğrafı kaldır", "Hakkında", "Favori savaşçı", "Tercih edilen oyuncu etiketi", "Herkese açık profilde göster", "Seçim yok", "Profil kaydedildi."],
  de: ["Community-Profil", "Profil bearbeiten", "Öffentliche Vorschau", "Profilfoto", "Foto auswählen", "Foto entfernen", "Über mich", "Lieblingsbrawler", "Bevorzugtes Spieler-Tag", "Im öffentlichen Profil anzeigen", "Keine Auswahl", "Profil gespeichert."],
  fr: ["Profil de la communauté", "Modifier le profil", "Aperçu public", "Photo de profil", "Choisir une photo", "Retirer la photo", "Bio", "Brawler favori", "Tag de joueur préféré", "Afficher sur le profil public", "Aucune sélection", "Profil enregistré."],
  it: ["Profilo della community", "Modifica profilo", "Anteprima pubblica", "Foto del profilo", "Scegli foto", "Rimuovi foto", "Biografia", "Brawler preferito", "Tag giocatore preferito", "Mostra nel profilo pubblico", "Nessuna selezione", "Profilo salvato."],
  ru: ["Профиль сообщества", "Редактировать профиль", "Публичный предпросмотр", "Фото профиля", "Выбрать фото", "Удалить фото", "О себе", "Любимый боец", "Предпочитаемый тег игрока", "Показывать в открытом профиле", "Не выбрано", "Профиль сохранён."],
} satisfies Record<Locale, ProfileCopy>;

const activities = {
  ko: ["내 활동", "내 댓글", "북마크", "차단 목록", "알림", "차단 해제", "읽음 처리", "읽지 않음", "알림 설정", "답글", "공지", "아직 표시할 항목이 없어요.", "게시글 보기"],
  en: ["My activity", "My comments", "Bookmarks", "Blocked profiles", "Notifications", "Unblock", "Mark as read", "Unread", "Notification settings", "Replies", "Announcements", "Nothing here yet.", "View post"],
  ja: ["自分のアクティビティ", "自分のコメント", "ブックマーク", "ブロック一覧", "通知", "ブロック解除", "既読にする", "未読", "通知設定", "返信", "お知らせ", "表示できる項目はまだありません。", "投稿を見る"],
  "pt-br": ["Minha atividade", "Meus comentários", "Favoritos", "Perfis bloqueados", "Notificações", "Desbloquear", "Marcar como lida", "Não lidas", "Configurações de notificações", "Respostas", "Avisos", "Ainda não há itens aqui.", "Ver publicação"],
  es: ["Mi actividad", "Mis comentarios", "Marcadores", "Perfiles bloqueados", "Notificaciones", "Desbloquear", "Marcar como leída", "Sin leer", "Ajustes de notificaciones", "Respuestas", "Avisos", "Todavía no hay elementos aquí.", "Ver publicación"],
  tr: ["Etkinliğim", "Yorumlarım", "Yer imleri", "Engellenen profiller", "Bildirimler", "Engeli kaldır", "Okundu işaretle", "Okunmamış", "Bildirim ayarları", "Yanıtlar", "Duyurular", "Burada henüz bir şey yok.", "Gönderiyi gör"],
  de: ["Meine Aktivitäten", "Meine Kommentare", "Lesezeichen", "Blockierte Profile", "Benachrichtigungen", "Blockierung aufheben", "Als gelesen markieren", "Ungelesen", "Benachrichtigungseinstellungen", "Antworten", "Ankündigungen", "Hier gibt es noch keine Einträge.", "Beitrag ansehen"],
  fr: ["Mon activité", "Mes commentaires", "Favoris", "Profils bloqués", "Notifications", "Débloquer", "Marquer comme lue", "Non lues", "Paramètres de notification", "Réponses", "Annonces", "Il n’y a encore aucun élément ici.", "Voir la publication"],
  it: ["Le mie attività", "I miei commenti", "Segnalibri", "Profili bloccati", "Notifiche", "Sblocca", "Segna come letta", "Non lette", "Impostazioni delle notifiche", "Risposte", "Avvisi", "Non ci sono ancora elementi.", "Vedi il post"],
  ru: ["Моя активность", "Мои комментарии", "Закладки", "Заблокированные профили", "Уведомления", "Разблокировать", "Отметить прочитанным", "Непрочитано", "Настройки уведомлений", "Ответы", "Объявления", "Здесь пока ничего нет.", "Открыть запись"],
} satisfies Record<Locale, ActivityCopy>;

const postsByLocale: Record<Locale, string> = {
  ko: "내 글", en: "My posts", ja: "自分の投稿", "pt-br": "Minhas publicações", es: "Mis publicaciones",
  tr: "Gönderilerim", de: "Meine Beiträge", fr: "Mes publications", it: "I miei post", ru: "Мои записи",
};

const errors = {
  ko: ["입력 내용을 확인해 주세요.", "이 작업을 할 수 있는 권한이 없어요.", "이미 변경된 정보예요. 서버의 최신 내용을 확인한 뒤 다시 시도하세요.", "허용된 크기를 초과했어요.", "이 항목은 더 이상 볼 수 없어요."],
  en: ["Check the information you entered.", "You do not have permission for this action.", "This information has changed. Check the latest version and try again.", "This exceeds the size limit.", "This item is no longer available."],
  ja: ["入力内容を確認してください。", "この操作を行う権限がありません。", "情報が変更されています。最新版を確認して再試行してください。", "サイズ制限を超えています。", "この項目は表示できなくなりました。"],
  "pt-br": ["Confira os dados inseridos.", "Você não tem permissão para fazer isso.", "Os dados foram alterados. Confira a versão mais recente e tente novamente.", "O tamanho excede o limite.", "Este item não está mais disponível."],
  es: ["Revisa los datos introducidos.", "No tienes permiso para esta acción.", "Los datos cambiaron. Comprueba la versión más reciente e inténtalo de nuevo.", "Se supera el límite de tamaño.", "Este elemento ya no está disponible."],
  tr: ["Girdiğin bilgileri kontrol et.", "Bu işlem için iznin yok.", "Bilgiler değişti. En güncel sürümü kontrol edip tekrar dene.", "Boyut sınırı aşıldı.", "Bu öğe artık kullanılamıyor."],
  de: ["Überprüfe deine Eingaben.", "Du hast keine Berechtigung für diese Aktion.", "Die Angaben haben sich geändert. Prüfe die aktuelle Version und versuche es erneut.", "Die zulässige Größe wurde überschritten.", "Dieser Eintrag ist nicht mehr verfügbar."],
  fr: ["Vérifie les informations saisies.", "Tu ne peux pas effectuer cette action.", "Les informations ont changé. Consulte la version la plus récente et réessaie.", "La taille autorisée est dépassée.", "Cet élément n’est plus disponible."],
  it: ["Controlla i dati inseriti.", "Non hai i permessi per questa azione.", "I dati sono cambiati. Controlla la versione più recente e riprova.", "Il limite di dimensione è stato superato.", "Questo elemento non è più disponibile."],
  ru: ["Проверьте введённые данные.", "У вас нет доступа к этому действию.", "Данные изменились. Проверьте последнюю версию и попробуйте снова.", "Превышен допустимый размер.", "Этот элемент больше недоступен."],
} satisfies Record<Locale, FaultCopy>;

export function getCommunityMemberMessages(locale: Locale) {
  const [profile, edit, preview, photo, choosePhoto, removePhoto, bio, favorite, playerTag, visibility, none, saved] = profiles[locale];
  const [activity, comments, bookmarks, blocked, notifications, unblock, read, unread, preferences, reply, notice, empty, openPost] = activities[locale];
  const [invalid, forbidden, conflict, tooLarge, missing] = errors[locale];
  return { posts: postsByLocale[locale], profile, edit, preview, photo, choosePhoto, removePhoto, bio, favorite, playerTag, visibility, none, saved,
    activity, comments, bookmarks, blocked, notifications, unblock, read, unread, preferences, reply, notice, empty, openPost,
    invalid, forbidden, conflict, tooLarge, missing };
}
