import { afterEach, describe, expect, it, vi } from "vitest";
import { isAutomatedAgent, isAutomatedVisitor } from "./automatedAgent";

const crawlers = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))",
  "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.4; +https://openai.com/gptbot)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (Linux; Android 7.0;) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; PetalBot;+https://webmaster.petalsearch.com/site/petalbot)",
  "Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/126.0.0.0 Safari/537.36",
];
const visitors = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/31.0 Chrome/148.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 11; CUBOT NOTE 20 Build/RP1A.200720.011) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:140.0) Gecko/20100101 Firefox/140.0",
];

describe("isAutomatedAgent", () => {
  it.each(crawlers)("treats a self-identified crawler as automated: %s", userAgent => {
    expect(isAutomatedAgent(userAgent)).toBe(true);
  });
  it.each(visitors)("leaves a visitor's browser alone: %s", userAgent => {
    expect(isAutomatedAgent(userAgent)).toBe(false);
  });
  it("treats a missing User-Agent as a visitor", () => {
    expect(isAutomatedAgent("")).toBe(false);
    expect(isAutomatedAgent(null)).toBe(false);
    expect(isAutomatedAgent(undefined)).toBe(false);
  });
});

describe("isAutomatedVisitor", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("is false where there is no browser", () => {
    vi.stubGlobal("navigator", undefined);
    expect(isAutomatedVisitor()).toBe(false);
  });
  it("reads the browser's own User-Agent", () => {
    vi.stubGlobal("navigator", { userAgent: crawlers[0] });
    expect(isAutomatedVisitor()).toBe(true);
    vi.stubGlobal("navigator", { userAgent: visitors[0] });
    expect(isAutomatedVisitor()).toBe(false);
  });
});
