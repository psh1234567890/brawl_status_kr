import { CommunityError, redactCommunityText } from "./community";

export function checkPublicText(...fields: string[]) {
  const text = fields.join(" ").normalize("NFKC");
  if (/(?:https?:|www\.|[a-z0-9-]+\.[a-z]{2,}\b|@|(?:\+?\d[\s().-]*){8}|카[톡카]|오픈채팅|디스코드|discord|telegram|whatsapp)/iu.test(text)) {
    throw new CommunityError(400, "UNSAFE_CONTENT");
  }
}

export function guestName(value: unknown) {
  if (value === undefined || value === "") return "ㅇㅇ";
  if (typeof value !== "string") throw new CommunityError(400, "INVALID_ALIAS");
  const name = value.trim().normalize("NFC");
  const folded = name.normalize("NFKC").replaceAll("_", "");
  if (!/^[\p{L}\p{N}_]{1,12}$/u.test(name) || !folded ||
    /loop|admin|moderator|staff|운영|관리자|슈퍼셀|supercell|공식|브롤루프|회원/iu.test(folded) ||
    redactCommunityText(folded) !== folded) throw new CommunityError(400, "INVALID_ALIAS");
  checkPublicText(folded);
  return name;
}

export const reportReasons = { spam: 1, abuse: 2, privacy: 4, other: 8 } as const;
