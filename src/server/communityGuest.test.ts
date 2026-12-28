import { expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ db: {} }));
import { parseGuestInput } from "./communityGuest";
import { listingFilters } from "../utils/communityFilters";
import { checkPublicText } from "../utils/communitySafety";

const post = { kind: "post", password: randomUUID(), title: "질문", body: "같이 해요", locale: "ko", acceptRules: true };
test("guest fields, contact details and aliases are restricted on the server", () => {
  expect(parseGuestInput(post, "POST")).toMatchObject({ action: "create", alias: "ㅇㅇ", category: "free" });
  for (const extra of [{ alias: "ＡＤＭＩＮ" }, { alias: "운_영자" }, { alias:"ＯＦＦＩＣＩＡＬ" },
    { body:"디스 코드 연락" }, { body:"카\u200b톡" }, { body:"０１０\u200b-１２３４-５６７８" }, { password: "short" },
    { acceptRules: false }, { pinned: true }, { title: "x".repeat(101) }, { category: "popular" },
    { imageIds: [randomUUID()] }, { body: "abc@example.invalid" }, { body: "https://example.invalid" },
    { body: "０１０-１２３４-５６７８" }, { body: "x".repeat(4001) }, { author_id: randomUUID() }]) {
    expect(() => parseGuestInput({ ...post, ...extra }, "POST")).toThrow();
  }
  expect(() => checkPublicText("카톡 아이디")).toThrow("UNSAFE_CONTENT");
  expect(() => parseGuestInput({ kind: "comment", password: post.password, postId: randomUUID(), replyTo: "invalid", body: "a", acceptRules: true }, "POST")).toThrow();
  expect(() => parseGuestInput({ kind: "post", password: post.password, id: randomUUID(), revision: -1 }, "DELETE")).toThrow();
});
test("listing rejects unknown fields, sorts and oversized search terms", () => {
  expect(listingFilters(new URLSearchParams({ field: "author", query: "ㅇㅇ" })).query).toBe("ㅇㅇ");
  for (const input of ["field=raw", "sort=unknown", "category=unknown", "query=" + "a".repeat(81)]) {
    expect(() => listingFilters(new URLSearchParams(input))).toThrow("INVALID_BODY");
  }
});
