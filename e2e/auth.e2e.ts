import { expect, test } from "./fixtures/auth";

test.skip(!process.env.DATABASE_URL, "Auth integration E2E requires a disposable PostgreSQL database.");

test("Google OAuth starts only with an internal account callback and uses the configured provider", async ({ context }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const rejected = await context.request.post("/api/auth/sign-in/social", {
    headers: { Origin: origin },
    data: { provider: "google", callbackURL: "https://attacker.invalid/steal" },
  });
  expect(rejected.status()).toBe(400);
  expect((await rejected.json()).error).toBe("INVALID_CALLBACK");

  const unsupported = await context.request.post("/api/auth/sign-up/email", {
    headers: { Origin: origin },
    data: { email: "not-enabled@example.invalid", password: "not-used" },
  });
  expect(unsupported.status()).toBe(404);

  const started = await context.request.post("/api/auth/sign-in/social", {
    headers: { Origin: origin },
    data: {
      provider: "google",
      callbackURL: "/account",
      errorCallbackURL: "/account",
      newUserCallbackURL: "/account",
      disableRedirect: true,
      confirmEligibility: true,
      eligibilityPolicyVersion: process.env.ACCOUNT_ELIGIBILITY_POLICY_VERSION,
    },
  });
  expect(started.status()).toBe(200);
  const body = await started.json() as { url?: unknown };
  expect(typeof body.url).toBe("string");
  const authorizationUrl = new URL(body.url as string);
  expect(authorizationUrl.protocol).toBe("https:");
  expect(authorizationUrl.hostname).toBe("accounts.google.com");
  expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(`${origin}/api/auth/callback/google`);
  expect(authorizationUrl.searchParams.get("response_type")).toBe("code");
  expect(authorizationUrl.searchParams.get("state")).toBeTruthy();
  expect(authorizationUrl.searchParams.get("code_challenge")).toBeTruthy();
  expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe("S256");
});

test("an existing session must sign out before starting another Google session", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const response = await context.request.post("/api/auth/sign-in/social", {
    headers: { Origin: origin },
    data: { provider: "google", callbackURL: "/account", disableRedirect: true, confirmEligibility: true, eligibilityPolicyVersion: process.env.ACCOUNT_ELIGIBILITY_POLICY_VERSION },
  });
  expect(response.status()).toBe(409);
  expect((await response.json()).error).toBe("ALREADY_SIGNED_IN");
  expect(syntheticAccount.userId).toHaveLength(36);
});

test("normal Google OAuth cannot start without current pre-login eligibility confirmation", async ({ context }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  for (const extra of [{}, { confirmEligibility: false, eligibilityPolicyVersion: process.env.ACCOUNT_ELIGIBILITY_POLICY_VERSION }, { confirmEligibility: true, eligibilityPolicyVersion: "stale-policy" }]) {
    const response = await context.request.post("/api/auth/sign-in/social", {
      headers: { Origin: origin, "x-brawl-eligibility-version": process.env.ACCOUNT_ELIGIBILITY_POLICY_VERSION ?? "" },
      data: { provider: "google", callbackURL: "/account", disableRedirect: true, ...extra },
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toBe("ELIGIBILITY_REQUIRED");
  }
  const guest = await context.request.get("/api/account");
  expect((await guest.json()).signInPolicy.version).toBe(process.env.ACCOUNT_ELIGIBILITY_POLICY_VERSION);
});

test("signing out clears the cookie and revokes the synthetic session", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const before = await context.request.get("/api/account");
  expect(await before.json()).toMatchObject({ state: "account", account: { id: syntheticAccount.userId } });

  const session = (await context.cookies()).find((cookie) => cookie.name === "better-auth.session_token");
  expect(session).toBeDefined();
  const signedOut = await context.request.post("/api/auth/sign-out", {
    headers: { Origin: origin, Accept: "application/json" },
    data: {},
  });
  expect(signedOut.status()).toBe(200);
  const cleared = (await context.cookies()).some((cookie) => cookie.name === "better-auth.session_token");
  expect(cleared).toBe(false);
  expect(await (await context.request.get("/api/account")).json()).toMatchObject({ state: "guest" });

  await context.addCookies([session!]);
  expect(await (await context.request.get("/api/account")).json()).toMatchObject({ state: "guest" });
});

test("deletion reauthentication asks Google for a fresh account authentication", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const reauth = await context.request.post("/api/account/deletion/reauth", {
    headers: { Origin: origin },
    data: { expectedUserId: syntheticAccount.userId, callbackURL: "/en/account" },
  });
  expect(reauth.status()).toBe(200);

  const started = await context.request.post("/api/auth/sign-in/social", {
    headers: { Origin: origin },
    data: {
      provider: "google",
      callbackURL: "/en/account",
      errorCallbackURL: "/en/account",
      newUserCallbackURL: "/en/account",
      disableRedirect: true,
    },
  });
  expect(started.status()).toBe(200);
  const body = await started.json() as { url?: unknown };
  const authorizationURL = new URL(body.url as string);
  expect(authorizationURL.searchParams.get("prompt")).toBe("select_account");
  expect(authorizationURL.searchParams.get("max_age")).toBe("0");
  expect(authorizationURL.searchParams.get("state")).toBeTruthy();
  expect(authorizationURL.searchParams.get("code_challenge_method")).toBe("S256");
});
