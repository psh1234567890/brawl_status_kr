import "server-only";
import { getTrustedRequestSubject } from "./accountHttp";

// A rollback can keep reports and password-based withdrawals open without
// allowing new guest content. Existing guest deployments keep both actions.
export function guestAccess() {
  const write = process.env.COMMUNITY_GUEST_WRITES === "1";
  return {
    write,
    withdraw: write || process.env.COMMUNITY_GUEST_WITHDRAWALS === "1",
    report: write || process.env.COMMUNITY_REPORTS_ENABLED === "1",
  };
}

export function communitySubject(request: Request) {
  const subject = getTrustedRequestSubject(request);
  if (!subject.endsWith("-unavailable")) return subject;
  // Only unhosted development or test servers can share the loopback bucket.
  if (subject === "local-unavailable" && !process.env.NETLIFY && !process.env.SITE_ID &&
    !process.env.VERCEL && (process.env.NODE_ENV !== "production" || process.env.CI === "1") &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname)) return subject;
  return null;
}

export function communityCapabilities(request: Request, guest: boolean) {
  const { write, withdraw, report } = guestAccess();
  if (!(write || withdraw || report) || !communitySubject(request)) return {};
  return {
    ...(write && { communityGuestEnabled: true }),
    ...(guest && withdraw && { communityGuestWithdrawalEnabled: true }),
    ...(report && { communityReportsEnabled: true }),
  };
}
