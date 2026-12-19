// Crawlers and link-preview fetchers that identify themselves in the User-Agent.
// "bot/" matches Googlebot/2.1, GPTBot/1.4 and similar without catching device names such as "CUBOT".
const AUTOMATED_AGENT = /bot\/|petalbot|spider|crawler|indexer|externalhit|externalagent|externalfetcher|headlesschrome|lighthouse/i;

export function isAutomatedAgent(userAgent: string | null | undefined) {
  return Boolean(userAgent) && AUTOMATED_AGENT.test(userAgent as string);
}

/** True when this browser is a self-identified crawler. Always false on the server. */
export function isAutomatedVisitor() {
  return typeof navigator !== "undefined" && isAutomatedAgent(navigator.userAgent);
}
