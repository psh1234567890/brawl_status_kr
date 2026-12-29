import type { Locale } from "./config";

type SupportCopy = {
  report: string;
  reportHelp: string;
  steps: string;
  safety: string;
  emailApp: string;
  updates: string;
};

export const supportMessages = {
  ko: {
    report: "게시글·댓글 신고",
    reportHelp: "신고 안내 보기",
    steps: "문제가 있는 글이나 댓글에서 신고를 누르고 사유를 선택해 주세요. 신고 버튼이 없거나 접수되지 않으면 위 이메일로 글 주소와 사유만 보내 주세요.",
    safety: "비밀번호와 인증 코드는 보내지 마세요. 주소와 화면 캡처에서 태그와 개인정보를 가려 주세요.",
    emailApp: "메일 앱에서 내용을 확인한 뒤 직접 보내 주세요.",
    updates: "브롤루프에 적용된 변경 사항을 날짜별로 확인하세요.",
  },
  en: {
    report: "Report a post or comment",
    reportHelp: "Reporting help",
    steps: "Select Report on the post or comment and choose a reason. If the button is missing or the report fails, email only the post link and reason to the address above.",
    safety: "Never send passwords or verification codes. Hide tags and personal details in links and screenshots.",
    emailApp: "Review your message in your email app before sending it.",
    updates: "See what changed on Brawloop and when.",
  },
  ja: {
    report: "投稿・コメントの通報",
    reportHelp: "通報の案内",
    steps: "対象の投稿やコメントで通報ボタンを押し、理由を選んでください。ボタンがない場合や送信できない場合は、上記のメールアドレスに投稿のURLと理由だけをお送りください。",
    safety: "パスワードや認証コードは送らず、URLやスクリーンショットのタグと個人情報は隠してください。",
    emailApp: "メールアプリで内容を確認してから送信してください。",
    updates: "ブロウループで公開された変更内容を日付別に確認できます。",
  },
  "pt-br": {
    report: "Denunciar publicação ou comentário",
    reportHelp: "Ajuda para denunciar",
    steps: "Selecione Denunciar na publicação ou no comentário e escolha o motivo. Se a opção não aparecer ou o envio falhar, envie apenas o link da publicação e o motivo ao e-mail acima.",
    safety: "Não envie senhas nem códigos de verificação. Oculte tags e dados pessoais em links e capturas de tela.",
    emailApp: "Confira a mensagem no seu aplicativo de e-mail antes de enviar.",
    updates: "Veja por data as mudanças já disponíveis no Brawloop.",
  },
  es: {
    report: "Denunciar una publicación o un comentario",
    reportHelp: "Ayuda para denunciar",
    steps: "Pulsa Denunciar en la publicación o el comentario y elige un motivo. Si el botón no aparece o el envío falla, envía solo el enlace de la publicación y el motivo al correo de arriba.",
    safety: "No envíes contraseñas ni códigos de verificación. Oculta las etiquetas y los datos personales en enlaces y capturas.",
    emailApp: "Revisa el mensaje en tu aplicación de correo antes de enviarlo.",
    updates: "Consulta por fecha los cambios publicados en Brawloop.",
  },
  tr: {
    report: "Gönderi veya yorum bildir",
    reportHelp: "Bildirim yardımı",
    steps: "Gönderide veya yorumda Bildir düğmesine dokunup nedeni seç. Düğme yoksa veya bildirim gönderilemezse yukarıdaki adrese yalnızca gönderi bağlantısını ve nedeni e-postayla ilet.",
    safety: "Şifre veya doğrulama kodu gönderme. Bağlantılarda ve ekran görüntülerinde etiketleri ve kişisel bilgileri gizle.",
    emailApp: "Göndermeden önce e-posta uygulamanda iletini kontrol et.",
    updates: "Brawloop’ta kullanıma sunulan değişiklikleri tarihe göre incele.",
  },
  de: {
    report: "Beitrag oder Kommentar melden",
    reportHelp: "Hilfe zum Melden",
    steps: "Wähle am Beitrag oder Kommentar „Melden“ und gib den Grund an. Fehlt die Schaltfläche oder schlägt die Meldung fehl, sende nur den Beitragslink und den Grund an die obige E-Mail-Adresse.",
    safety: "Sende keine Passwörter oder Bestätigungscodes. Verberge Tags und persönliche Daten in Links und Screenshots.",
    emailApp: "Prüfe deine Nachricht vor dem Senden in deiner E-Mail-App.",
    updates: "Hier findest du die veröffentlichten Änderungen an Brawloop nach Datum.",
  },
  fr: {
    report: "Signaler une publication ou un commentaire",
    reportHelp: "Aide au signalement",
    steps: "Sélectionnez Signaler sur la publication ou le commentaire et choisissez un motif. Si le bouton manque ou si l’envoi échoue, envoyez uniquement le lien de la publication et le motif à l’adresse ci-dessus.",
    safety: "N’envoyez jamais de mot de passe ni de code de vérification. Masquez les identifiants et les données personnelles dans les liens et les captures d’écran.",
    emailApp: "Vérifiez votre message dans votre application de messagerie avant de l’envoyer.",
    updates: "Retrouvez les changements publiés sur Brawloop par date.",
  },
  it: {
    report: "Segnala un post o un commento",
    reportHelp: "Guida alle segnalazioni",
    steps: "Seleziona Segnala sul post o sul commento e scegli il motivo. Se il pulsante non appare o l’invio non riesce, invia solo il link del post e il motivo all’indirizzo email qui sopra.",
    safety: "Non inviare password o codici di verifica. Nascondi tag e dati personali nei link e nelle schermate.",
    emailApp: "Controlla il messaggio nell’app di posta prima di inviarlo.",
    updates: "Consulta le modifiche pubblicate su Brawloop in ordine di data.",
  },
  ru: {
    report: "Пожаловаться на публикацию или комментарий",
    reportHelp: "Как подать жалобу",
    steps: "Нажмите «Пожаловаться» у публикации или комментария и выберите причину. Если кнопки нет или жалобу не удалось отправить, пришлите на адрес выше только ссылку на публикацию и причину.",
    safety: "Не отправляйте пароли и коды подтверждения. Скройте теги и личные данные в ссылках и на снимках экрана.",
    emailApp: "Проверьте письмо в почтовом приложении перед отправкой.",
    updates: "Посмотрите, что и когда изменилось на Brawloop.",
  },
} satisfies Record<Locale, SupportCopy>;
