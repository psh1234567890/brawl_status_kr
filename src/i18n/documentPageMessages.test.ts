import { describe, expect, it } from "vitest";
import { locales } from "./config";
import { publishedUpdates } from "./publishedUpdates";
import { supportMessages } from "./supportMessages";
import { getCommunityGuestMessages } from "./communityGuestMessages";
import { getDocumentPageMessages } from "./documentPageMessages";
import { privacyRevisionMessages } from "./privacyRevisionMessages";
import { privacyComplianceMessages, privacyReportLabels } from "./privacyComplianceMessages";

describe("document page messages", () => {
  it("links stable contact and privacy sections and names the actual report action in each language", () => {
    for (const locale of locales) {
      const { contact, privacy } = getDocumentPageMessages(locale);
      expect(contact.sections.map(section => section.id).filter(Boolean)).toEqual(["email", "report"]);
      expect(contact.sections[0].blocks).toContainEqual({ type: "paragraph", text: "{email}" });
      expect(supportMessages[locale].steps).toContain(getCommunityGuestMessages(locale).report);
      expect(privacy.sections.filter(section => "id" in section && section.id === "requests"))
        .toEqual([expect.objectContaining({ title: privacyComplianceMessages[locale].title })]);
    }
  });

  it("keeps public release dates unique, newest first and translated", () => {
    const dates = publishedUpdates.map(item => item.date);
    expect(dates.length).toBeGreaterThan(0);
    expect(dates).toEqual([...new Set(dates)].sort().reverse());
    for (const { date, changes } of publishedUpdates) {
      expect(new Date(date).toISOString().slice(0, 10)).toBe(date);
      expect(changes.ko.length).toBeGreaterThan(0);
      for (const locale of locales) {
        expect(changes[locale]).toHaveLength(changes.ko.length);
        expect(changes[locale].every(text => text.trim().length > 0)).toBe(true);
      }
    }
  });

  it("exposes privacy requests, Google data minimization, and operational processing in every locale", () => {
    for (const locale of locales) {
      const notice = privacyComplianceMessages[locale];
      const section = getDocumentPageMessages(locale).privacy.sections.find(s => s.title === notice.title);
      expect(section?.blocks).toEqual([notice.rights, notice.auth, notice.providers].map(text => ({ type: "paragraph", text })));
      expect(notice.rights).toContain("{email}");
      expect(privacyReportLabels[locale]).toBeTruthy();
      for (const provider of ["Supabase", "Netlify", "Vercel Blob", "GitHub Actions", "Google"]) expect(notice.providers).toContain(provider);
      expect(notice.auth).toContain("30");
    }
  });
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
