import { describe, expect, it } from "vitest";
import { locales } from "./config";
import { getDocumentPageMessages } from "./documentPageMessages";
import { privacyRevisionMessages } from "./privacyRevisionMessages";

describe("document page messages", () => {
  it("contains the same pages and section/block structure in every locale", () => {
    const ko = getDocumentPageMessages("ko");
    const pageKeys = Object.keys(ko) as Array<keyof typeof ko>;

    for (const locale of locales) {
      const copy = getDocumentPageMessages(locale);
      expect(Object.keys(copy)).toEqual(Object.keys(ko));

      for (const key of pageKeys) {
        expect(copy[key].metadata.title).toBeTruthy();
        expect(copy[key].metadata.description).toBeTruthy();
        expect(copy[key].sections).toHaveLength(ko[key].sections.length);
        expect(copy[key].sections.map((section) => section.blocks.map((block) => block.type))).toEqual(
          ko[key].sections.map((section) => section.blocks.map((block) => block.type)),
        );
      }
    }
  });

  it("preserves the privacy effective date in every locale", () => {
    for (const locale of locales) {
      expect(getDocumentPageMessages(locale).privacy.effectiveDate).toBe(privacyRevisionMessages[locale].date);
    }
  });

  it("discloses the current providers, storage, retention and request limits in all locales", () => {
    for (const locale of locales) {
      const copy = getDocumentPageMessages(locale).privacy;
      const text = JSON.stringify(copy.sections);
      const revision = privacyRevisionMessages[locale];
      expect(copy.sections.some(section => section.title === revision.securityTitle)).toBe(true);
      for (const value of [revision.cookie, revision.infra, revision.usage, revision.security]) {
        expect(copy.sections.some(section => section.blocks.some(block => block.type === "paragraph" && block.text === value))).toBe(true);
      }
      for (const value of ["Netlify", "Supabase", "PostgreSQL", "GitHub", "Vercel Blob", "AdSense", "localStorage", "sessionStorage", "HMAC", "90", "ZZ"]) expect(text).toContain(value);
      expect(text).not.toContain("\uFFFD");
    }
  });
});
