import type { Locale } from "./config";

type ShareCopy = readonly [
  profile: string, battle: string, map: string, brawler: string, team: string, build: string,
  preview: string, capturedAt: string, fields: string, empty: string, trophyChange: string,
  attach: string, remove: string, copy: string, image: string, share: string, latest: string,
  attached: string, removed: string, copied: string, imageSaved: string, shareReady: string,
];

const messages = {
  ko: ["플레이어 전적", "전투 기록", "맵", "브롤러", "3인 조합", "장비 세팅", "공유 미리보기", "저장 시점", "공유할 항목", "공유할 항목을 선택해 주세요.", "트로피 변화", "첨부", "첨부 제거", "링크 복사", "이미지 저장", "게시판 공유", "최신 전적 보기", "카드를 첨부했어요.", "첨부를 제거했어요.", "링크를 복사했어요.", "이미지를 저장했어요.", "게시판 공유를 준비했어요."],
  en: ["Player record", "Battle record", "Map", "Brawler", "Three-brawler team", "Equipment build", "Share preview", "Captured at", "Fields to share", "Select fields to share.", "Trophy change", "Attach", "Remove attachment", "Copy link", "Save image", "Share to community", "View latest record", "Card attached.", "Attachment removed.", "Link copied.", "Image saved.", "Ready to share to the community."],
  ja: ["プレイヤー戦績", "バトル記録", "マップ", "ブロウラー", "3人編成", "装備ビルド", "共有プレビュー", "保存日時", "共有する項目", "共有する項目を選んでください。", "トロフィーの変化", "添付", "添付を外す", "リンクをコピー", "画像を保存", "コミュニティに共有", "最新の戦績を見る", "カードを添付しました。", "添付を外しました。", "リンクをコピーしました。", "画像を保存しました。", "コミュニティへ共有できます。"],
  "pt-br": ["Histórico do jogador", "Histórico de batalha", "Mapa", "Brawler", "Equipe de três brawlers", "Configuração de equipamentos", "Prévia de compartilhamento", "Data do registro", "Campos para compartilhar", "Selecione os campos para compartilhar.", "Variação de troféus", "Anexar", "Remover anexo", "Copiar link", "Salvar imagem", "Compartilhar na comunidade", "Ver histórico atualizado", "Cartão anexado.", "Anexo removido.", "Link copiado.", "Imagem salva.", "Pronto para compartilhar na comunidade."],
  es: ["Historial del jugador", "Registro de batalla", "Mapa", "Brawler", "Equipo de tres brawlers", "Configuración de equipamiento", "Vista previa para compartir", "Fecha de captura", "Campos para compartir", "Selecciona los campos para compartir.", "Cambio de trofeos", "Adjuntar", "Quitar adjunto", "Copiar enlace", "Guardar imagen", "Compartir en la comunidad", "Ver historial actualizado", "Tarjeta adjuntada.", "Adjunto eliminado.", "Enlace copiado.", "Imagen guardada.", "Listo para compartir en la comunidad."],
  tr: ["Oyuncu kaydı", "Savaş kaydı", "Harita", "Savaşçı", "Üç savaşçılı takım", "Ekipman dizilimi", "Paylaşım önizlemesi", "Kayıt zamanı", "Paylaşılacak alanlar", "Paylaşılacak alanları seç.", "Kupa değişimi", "Ekle", "Eki kaldır", "Bağlantıyı kopyala", "Görseli kaydet", "Toplulukta paylaş", "En güncel kaydı gör", "Kart eklendi.", "Ek kaldırıldı.", "Bağlantı kopyalandı.", "Görsel kaydedildi.", "Toplulukta paylaşmaya hazır."],
  de: ["Spielerstatistik", "Kampfstatistik", "Karte", "Brawler", "Team aus drei Brawlern", "Ausrüstung", "Vorschau zum Teilen", "Zeitpunkt der Aufnahme", "Angaben zum Teilen auswählen", "Wähle Angaben zum Teilen aus.", "Trophäenänderung", "Anhängen", "Anhang entfernen", "Link kopieren", "Bild speichern", "In der Community teilen", "Aktuelle Statistik ansehen", "Karte angehängt.", "Anhang entfernt.", "Link kopiert.", "Bild gespeichert.", "Bereit zum Teilen in der Community."],
  fr: ["Statistiques du joueur", "Historique du combat", "Carte", "Brawler", "Équipe de trois brawlers", "Configuration d’équipement", "Aperçu du partage", "Date de capture", "Champs à partager", "Sélectionne les champs à partager.", "Variation des trophées", "Joindre", "Retirer la pièce jointe", "Copier le lien", "Enregistrer l’image", "Partager dans la communauté", "Voir les dernières statistiques", "Carte jointe.", "Pièce jointe retirée.", "Lien copié.", "Image enregistrée.", "Prêt à être partagé dans la communauté."],
  it: ["Statistiche del giocatore", "Registro della battaglia", "Mappa", "Brawler", "Squadra di tre brawler", "Configurazione equipaggiamento", "Anteprima condivisione", "Data di acquisizione", "Campi da condividere", "Seleziona i campi da condividere.", "Variazione trofei", "Allega", "Rimuovi allegato", "Copia link", "Salva immagine", "Condividi nella community", "Vedi le statistiche aggiornate", "Scheda allegata.", "Allegato rimosso.", "Link copiato.", "Immagine salvata.", "Pronto per la condivisione nella community."],
  ru: ["Статистика игрока", "Запись боя", "Карта", "Боец", "Команда из трёх бойцов", "Комплект снаряжения", "Предпросмотр публикации", "Время снимка", "Поля для публикации", "Выберите поля для публикации.", "Изменение трофеев", "Прикрепить", "Удалить вложение", "Скопировать ссылку", "Сохранить изображение", "Поделиться в сообществе", "Смотреть свежую статистику", "Карточка прикреплена.", "Вложение удалено.", "Ссылка скопирована.", "Изображение сохранено.", "Готово к публикации в сообществе."],
} satisfies Record<Locale, ShareCopy>;

type ShareErrors = readonly [
  invalid: string, forbidden: string, missing: string, tooLarge: string, imageFailed: string, copyFailed: string,
];
const errors = {
  ko: ["공유할 정보를 확인해 주세요.", "이 카드에 대한 권한이 없어요.", "이 공유 카드는 더 이상 볼 수 없어요.", "첨부 크기 한도를 초과했어요.", "이미지를 저장하지 못했어요.", "링크를 복사하지 못했어요."],
  en: ["Check the information you want to share.", "You do not have permission for this card.", "This share card is no longer available.", "This attachment exceeds the size limit.", "Could not save the image.", "Could not copy the link."],
  ja: ["共有する情報を確認してください。", "このカードを利用する権限がありません。", "この共有カードは表示できなくなりました。", "添付サイズの上限を超えています。", "画像を保存できませんでした。", "リンクをコピーできませんでした。"],
  "pt-br": ["Confira o que você deseja compartilhar.", "Você não tem permissão para este cartão.", "Este cartão de compartilhamento não está mais disponível.", "O anexo excede o limite de tamanho.", "Não foi possível salvar a imagem.", "Não foi possível copiar o link."],
  es: ["Revisa la información que quieres compartir.", "No tienes permiso para esta tarjeta.", "Esta tarjeta compartida ya no está disponible.", "El adjunto supera el límite de tamaño.", "No se pudo guardar la imagen.", "No se pudo copiar el enlace."],
  tr: ["Paylaşmak istediğin bilgileri kontrol et.", "Bu kart için iznin yok.", "Bu paylaşım kartı artık kullanılamıyor.", "Ek boyut sınırını aşıyor.", "Görsel kaydedilemedi.", "Bağlantı kopyalanamadı."],
  de: ["Prüfe die Angaben, die du teilen möchtest.", "Du hast keine Berechtigung für diese Karte.", "Diese Karte zum Teilen ist nicht mehr verfügbar.", "Der Anhang überschreitet die zulässige Größe.", "Das Bild konnte nicht gespeichert werden.", "Der Link konnte nicht kopiert werden."],
  fr: ["Vérifie les informations à partager.", "Tu n’as pas l’autorisation d’utiliser cette carte.", "Cette carte de partage n’est plus disponible.", "La pièce jointe dépasse la taille autorisée.", "Impossible d’enregistrer l’image.", "Impossible de copier le lien."],
  it: ["Controlla le informazioni da condividere.", "Non hai i permessi per questa scheda.", "Questa scheda condivisa non è più disponibile.", "L’allegato supera il limite di dimensione.", "Impossibile salvare l’immagine.", "Impossibile copiare il link."],
  ru: ["Проверьте информацию для публикации.", "У вас нет доступа к этой карточке.", "Эта карточка для публикации больше недоступна.", "Вложение превышает допустимый размер.", "Не удалось сохранить изображение.", "Не удалось скопировать ссылку."],
} satisfies Record<Locale, ShareErrors>;

export function getCommunityShareMessages(locale: Locale) {
  const [profile, battle, map, brawler, team, build, preview, capturedAt, fields, empty, trophyChange,
    attach, remove, copy, image, share, latest, attached, removed, copied, imageSaved, shareReady] = messages[locale];
  const [invalid, forbidden, missing, tooLarge, imageFailed, copyFailed] = errors[locale];
  return { profile, battle, map, brawler, team, build, preview, capturedAt, fields, empty, trophyChange,
    attach, remove, copy, image, share, latest, attached, removed, copied, imageSaved, shareReady,
    invalid, forbidden, missing, tooLarge, imageFailed, copyFailed };
}
