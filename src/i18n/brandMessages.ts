import type { Locale } from "./config";

const messages = {
  ko: ["내 전적,\n바로 확인.", "태그 하나로 전적, 브롤러, 성장 기록까지.", "내 태그는 어디에?", "브롤스타즈에서 왼쪽 위 프로필을 눌러요. 이름 아래 #으로 시작하는 코드가 내 태그예요.", "잠깐, 한 판만!", "몇 명까지\n기억해?", "생각나는 브롤러 이름을 쭉 적어 봐요.", "친구랑 나란히.", "트로피부터 보유 브롤러까지, 두 계정을 한눈에.", "다음 판 준비", "전적", "도감"],
  en: ["Your stats.\nRight here.", "One tag. Your battles, Brawlers and progress.", "Where is my tag?", "Open Brawl Stars and tap your profile in the top left. Your tag starts with # below your name.", "Got a minute?", "Name the\nBrawlers.", "How many can you remember?", "You. Your friend.", "Trophies, Brawlers and upgrades. Side by side.", "Ready for the next match?", "Stats", "Brawlers"],
  ja: ["戦績を、\nすぐに確認。", "タグひとつで戦績も、ブロウラーも、成長記録も。", "タグはどこ？", "ブロスタの左上のプロフィールを開こう。名前の下にある # から始まるコードがタグです。", "ちょっと、一勝負！", "何人まで\n覚えてる？", "思い出せるブロウラーの名前を書いてみよう。", "友達と並べて。", "トロフィーも所持ブロウラーも、2人分を一目で。", "次のバトルに備えよう", "戦績", "図鑑"],
  "pt-br": ["Seu perfil.\nBem aqui.", "Uma tag. Batalhas, brawlers e progresso.", "Onde está minha tag?", "Abra seu perfil no canto superior esquerdo do Brawl Stars. A tag começa com # abaixo do nome.", "Tem um minuto?", "Quantos você\nlembra?", "Escreva os nomes dos brawlers que lembrar.", "Você e seu amigo.", "Troféus, brawlers e melhorias, lado a lado.", "Prepare a próxima partida", "Perfil", "Brawlers"],
  es: ["Tu perfil.\nAquí mismo.", "Una etiqueta. Batallas, brawlers y progreso.", "¿Dónde está mi etiqueta?", "Abre tu perfil arriba a la izquierda en Brawl Stars. La etiqueta empieza por # debajo de tu nombre.", "¿Tienes un minuto?", "¿Cuántos\nrecuerdas?", "Escribe los nombres de los brawlers que recuerdes.", "Tú y tu amigo.", "Trofeos, brawlers y mejoras, lado a lado.", "Prepara la próxima partida", "Perfil", "Brawlers"],
  tr: ["İstatistiklerin.\nTam burada.", "Tek etiket. Savaşların, savaşçıların ve gelişimin.", "Etiketim nerede?", "Brawl Stars'ta sol üstteki profilini aç. Adının altındaki # ile başlayan kod senin etiketin.", "Bir dakikan var mı?", "Kaçını\nhatırlıyorsun?", "Hatırladığın savaşçıların adlarını yaz.", "Arkadaşınla yan yana.", "Kupalar, savaşçılar ve geliştirmeler bir arada.", "Sonraki maça hazırlan", "İstatistikler", "Savaşçılar"],
  de: ["Deine Werte.\nDirekt hier.", "Ein Tag. Kämpfe, Brawler und Fortschritt.", "Wo ist mein Tag?", "Öffne dein Profil oben links in Brawl Stars. Dein Tag beginnt mit # unter deinem Namen.", "Eine Minute Zeit?", "Wie viele\nkennst du?", "Schreibe alle Brawler auf, die dir einfallen.", "Du und dein Freund.", "Trophäen, Brawler und Upgrades im Vergleich.", "Bereit für das nächste Match?", "Statistik", "Brawler"],
  fr: ["Tes stats.\nJuste ici.", "Un tag. Tes combats, brawlers et progrès.", "Où est mon tag ?", "Ouvre ton profil en haut à gauche dans Brawl Stars. Ton tag commence par # sous ton nom.", "Une petite partie ?", "Combien en\nconnais-tu ?", "Écris les noms des brawlers dont tu te souviens.", "Toi et ton ami.", "Trophées, brawlers et améliorations, côte à côte.", "Prépare le prochain combat", "Stats", "Brawlers"],
  it: ["Le tue stats.\nProprio qui.", "Un tag. Battaglie, brawler e progressi.", "Dov'è il mio tag?", "Apri il profilo in alto a sinistra in Brawl Stars. Il tag inizia con # sotto il tuo nome.", "Hai un minuto?", "Quanti ne\nricordi?", "Scrivi i nomi dei brawler che ricordi.", "Tu e il tuo amico.", "Trofei, brawler e miglioramenti a confronto.", "Prepara la prossima partita", "Stats", "Brawler"],
  ru: ["Твоя статистика.\nВсё здесь.", "Один тег. Бои, бойцы и прогресс.", "Где найти мой тег?", "Открой профиль в левом верхнем углу Brawl Stars. Тег — код с # под твоим именем.", "Есть минутка?", "Скольких\nвспомнишь?", "Напиши имена всех бойцов, которых помнишь.", "Ты и твой друг.", "Трофеи, бойцы и улучшения рядом.", "Готовься к следующему бою", "Статистика", "Бойцы"],
} satisfies Record<Locale, readonly string[]>;

export const fanPolicyLabels = {
  ko: "팬 콘텐츠 정책", en: "Fan Content Policy", ja: "ファンコンテンツポリシー",
  "pt-br": "Política de Conteúdo de Fãs", es: "Política de contenido de fans",
  tr: "Hayran İçeriği Politikası", de: "Richtlinien für Fan-Inhalte",
  fr: "Politique relative au contenu des fans", it: "Norme sui contenuti dei fan",
  ru: "Правила создания фанатского контента",
} satisfies Record<Locale, string>;

export function getBrandMessages(locale: Locale) {
  const [hero, intro, tagHelp, tagHelpBody, gamesLead, featuredTitle, featuredBody, compareTitle, compareBody, discover, stats, catalog] = messages[locale];
  const heroLabel = locale === "ko" ? "한 판\n가자!" : "LET’S\nBRAWL!";
  return { hero, heroLabel, intro, tagHelp, tagHelpBody, gamesLead, featuredTitle, featuredBody, compareTitle, compareBody, discover, stats, catalog };
}
