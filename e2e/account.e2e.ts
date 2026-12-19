import { createHash, createHmac, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { expect, seedVerifiedDeletionSession, test } from "./fixtures/auth";

test.skip(!process.env.DATABASE_URL, "Account integration E2E requires a disposable PostgreSQL database.");

test("account page remains optional and private account APIs return a safe DTO", async ({ page, context, syntheticAccount }, testInfo) => {
  await page.goto("/en/account");
  await expect(page.getByRole("heading", { level: 1, name: "Account", exact: true })).toBeVisible();
  await expect(page).toHaveTitle(/Account/i);
  const robots = await page.locator('meta[name="robots"]').getAttribute("content");
  expect(robots).toContain("noindex");

  const origin = String(testInfo.project.use.baseURL);
  const response = await context.request.get("/api/account", { headers: { Origin: origin } });
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.state).toBe("account");
  expect(body.account.id).toBe(syntheticAccount.userId);
  expect(body.account.nickname).toMatch(/^CI-/);
  expect(body.deletionIntentActive).toBe(false);
  expect(JSON.stringify(body)).not.toContain(syntheticAccount.email);
  expect(JSON.stringify(body)).not.toContain(syntheticAccount.sessionToken);
  expect(response.headers()["cache-control"]).toContain("private, no-store");
});

test("dashboard endpoint requires login and only returns account-owned summary", async ({ page, context, syntheticAccount, browser }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const mine = await context.request.get("/api/account/dashboard", { headers: { Origin: origin } });
  expect(mine.status()).toBe(200);
  expect(mine.headers()["cache-control"]).toContain("private, no-store");
  const data = await mine.json();
  expect(data.defaultPlayerTag).toBeNull();
  expect(data.player).toBeNull();
  expect(data.rankings).toHaveLength(6);
  expect(data.rankings.every((item: { rank: number | null }) => item.rank === null)).toBe(true);
  expect(JSON.stringify(data)).not.toContain(syntheticAccount.email);

  const guestContext = await browser.newContext();
  try {
    const anonymous = await guestContext.request.get(origin + "/api/account/dashboard");
    expect(anonymous.status()).toBe(401);
  } finally { await guestContext.close(); }

  const savedTag = await context.request.patch("/api/account/profile", {
    headers: { Origin: origin },
    data: {
      expectedUserId: syntheticAccount.userId,
      expectedRevision: 1,
      nickname: "CI Dashboard",
      defaultPlayerTag: "#2PY",
    },
  });
  expect(savedTag.status()).toBe(200);
  await page.route("**/api/account/dashboard", route => route.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({
      defaultPlayerTag: "2PY",
      player: {
        tag: "2PY", name: "Dashboard Hero", trophies: 2500, highestTrophies: 2700, victories3v3: 200,
        brawlerCount: 15, iconId: null, currentRankedRankName: "MYTHIC II", currentRankedElo: 7000,
        highestRankedRankName: "LEGENDARY I", highestRankedElo: 9000,
      },
      rankings: [
        { gameId: "higher-lower", period: "week", rank: 3, score: 9 },
        { gameId: "release-order", period: "week", rank: null, score: null },
      ],
    }),
  }));
  await page.goto("/en/account");
  await expect(page.getByRole("heading", { name: "My dashboard" })).toBeVisible();
  await expect(page.getByText("Dashboard Hero")).toBeVisible();
  const playerCard = page.getByRole("article", { name: "My player" });
  await expect(playerCard.locator('img[src*="/ranked/regular/Mythic.png"]')).toBeVisible();
  await expect(playerCard.locator('img[src*="/ranked/regular/Legendary.png"]')).toBeVisible();
  await expect(page.getByRole("article", { name: "My verified ranks" })).toContainText("Rank 3 · 9/10");
  await expect(page.getByRole("article", { name: "Recent searches on this device" })).toContainText("Recent searches belong only to this browser");
});

test("logged-in homepage shows one-click search for saved tag after profile save", async ({ page, context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const update = await context.request.patch("/api/account/profile", {
    headers: { Origin: origin },
    data: { expectedUserId: syntheticAccount.userId, expectedRevision: 1, nickname: "Saved Tag Test", defaultPlayerTag: "#2py" },
  });
  expect(update.status()).toBe(200);
  await page.goto("/en/");
  const shortcut = page.getByRole("button", { name: /Search my saved player tag.*#2PY/ });
  await expect(shortcut).toBeVisible();
  const requested = page.waitForRequest(request => request.url().includes("/api/player?tag=2PY"));
  await shortcut.click();
  await requested;
});

test("private account deletion activity expires with the server intent", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const started = await context.request.post("/api/account/deletion/reauth", {
    headers: { Origin: origin },
    data: { expectedUserId: syntheticAccount.userId, callbackURL: "/account" },
  });
  expect(started.status()).toBe(200);
  const pending = await context.request.get("/api/account");
  expect(await pending.json()).toMatchObject({ deletionIntentActive: true, deletionReauthReady: false });
  const ticket = (await context.cookies()).find((cookie) => cookie.name === "brawl-account-deletion");
  expect(ticket).toBeDefined();
  const identifier = "account-deletion:" + createHash("sha256").update(ticket!.value).digest("hex");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await pool.query("UPDATE public.auth_verifications SET expires_at = now() - interval '1 second' WHERE identifier = $1", [identifier]);
    const expired = await context.request.get("/api/account");
    expect(await expired.json()).toMatchObject({ deletionIntentActive: false, deletionReauthReady: false });
  } finally {
    await pool.query("DELETE FROM public.auth_verifications WHERE identifier = $1", [identifier]);
    await pool.end();
  }
});

test("account navigation is keyboard accessible and the account page fits a narrow viewport", async ({ page, syntheticAccount }) => {
  expect(syntheticAccount.userId).toHaveLength(36);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/account");
  const trigger = page.locator('button[aria-haspopup="menu"][aria-label*="CI-"]');
  await expect(trigger).toBeVisible();
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toBeFocused();
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
});

test("profile writes normalize tags, use optimistic revision, and enforce account scope", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const changed = await context.request.patch("/api/account/profile", {
    headers: { Origin: origin },
    data: {
      expectedUserId: syntheticAccount.userId,
      expectedRevision: 1,
      nickname: "  CI Player  ",
      defaultPlayerTag: " #2py ",
    },
  });
  expect(changed.status()).toBe(200);
  expect((await changed.json()).account).toMatchObject({ nickname: "CI Player", defaultPlayerTag: "2PY", profileRevision: 2 });

  const mismatch = await context.request.patch("/api/account/profile", {
    headers: { Origin: origin },
    data: {
      expectedUserId: randomUUID(),
      expectedRevision: 2,
      nickname: "Other account",
      defaultPlayerTag: null,
    },
  });
  expect(mismatch.status()).toBe(403);
  expect((await mismatch.json()).error).toBe("ACCOUNT_MISMATCH");
});

test("Mini Game cloud PB writes are monotonic, idempotent, and account scoped", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const write = (operationId: string, score: number, total: number) => context.request.post("/api/account/minigame-bests", {
    headers: { Origin: origin },
    data: {
      operationId,
      expectedUserId: syntheticAccount.userId,
      rulesetVersion: 1,
      candidate: { gameId: "brawler-quiz", mode: "3m", rulesetVersion: 1, score, total, clientRecordedAt: "not-a-date" },
    },
  });

  const arbitraryRuleset = await context.request.post("/api/account/minigame-bests", {
    headers: { Origin: origin },
    data: {
      operationId: randomUUID(),
      expectedUserId: syntheticAccount.userId,
      rulesetVersion: 2,
      candidate: { gameId: "map-quiz", mode: "standard", rulesetVersion: 2, score: 9, total: 10, clientRecordedAt: null },
    },
  });
  expect(arbitraryRuleset.status()).toBe(400);
  expect((await arbitraryRuleset.json()).error).toBe("INVALID_RULESET_VERSION");

  const mismatchedRuleset = await context.request.post("/api/account/minigame-bests", {
    headers: { Origin: origin },
    data: {
      operationId: randomUUID(),
      expectedUserId: syntheticAccount.userId,
      rulesetVersion: 2,
      candidate: { gameId: "map-quiz", mode: "standard", rulesetVersion: 1, score: 9, total: 10, clientRecordedAt: null },
    },
  });
  expect(mismatchedRuleset.status()).toBe(400);
  expect((await mismatchedRuleset.json()).error).toBe("INVALID_RULESET");

  const operationId = randomUUID();
  const first = await write(operationId, 9, 10);
  expect(first.status()).toBe(200);
  expect((await first.json()).personalBests[0]).toMatchObject({ score: 9, total: 10, clientRecordedAt: null, revision: 1 });

  const retry = await write(operationId, 9, 10);
  expect(retry.status()).toBe(200);
  expect((await retry.json()).personalBests[0].revision).toBe(1);

  const conflict = await write(operationId, 10, 10);
  expect(conflict.status()).toBe(409);
  expect((await conflict.json()).error).toBe("IDEMPOTENCY_CONFLICT");

  const stale = await write(randomUUID(), 8, 10);
  expect(stale.status()).toBe(200);
  expect((await stale.json()).personalBests[0]).toMatchObject({ score: 9, total: 10, revision: 1 });

  // Only the fixture needs to alter immutable receipt timestamps. The application
  // and all API calls still use DATABASE_URL with the restricted writer role.
  const fixtureAdmin = process.env.NETLIFY_WRITER_TEST_ADMIN_URL;
  if (fixtureAdmin) {
    const admin = new URL(fixtureAdmin);
    const writer = new URL(process.env.DATABASE_URL ?? "");
    if (process.env.CI !== "1" || admin.hostname !== "127.0.0.1" ||
        writer.hostname !== "127.0.0.1" || admin.pathname !== "/brawloop_writer_app_test" ||
        writer.pathname !== admin.pathname || admin.port !== "5432" || writer.port !== admin.port ||
        admin.username !== "postgres" || writer.username !== "brawl_netlify_writer" ||
        !["postgres:", "postgresql:"].includes(admin.protocol) ||
        !["postgres:", "postgresql:"].includes(writer.protocol) || admin.search || writer.search) {
      throw new Error("Receipt fixture admin requires the isolated writer CI database");
    }
  }
  const pool = new Pool({ connectionString: fixtureAdmin ?? process.env.DATABASE_URL, max: 1 });
  try {
    await pool.query(
      "UPDATE public.account_sync_receipts SET created_at = now() - interval '2 seconds', expires_at = now() - interval '1 second' WHERE user_id = $1 AND operation_id = $2",
      [syntheticAccount.userId, operationId],
    );
  } finally {
    await pool.end();
  }
  const expiredReplay = await write(operationId, 9, 10);
  expect(expiredReplay.status()).toBe(200);
  expect((await expiredReplay.json()).personalBests[0]).toMatchObject({ score: 9, total: 10, revision: 1 });

  const betterEquivalentRatio = await write(randomUUID(), 90, 100);
  expect(betterEquivalentRatio.status()).toBe(200);
  expect((await betterEquivalentRatio.json()).personalBests[0]).toMatchObject({ score: 90, total: 100, revision: 2 });
  const exactTie = await write(randomUUID(), 90, 100);
  expect(exactTie.status()).toBe(200);
  expect((await exactTie.json()).personalBests[0]).toMatchObject({ score: 90, total: 100, revision: 2 });

  const checkPool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  let constraintCode: string | undefined;
  try {
    await checkPool.query(
      "INSERT INTO public.minigame_personal_bests (user_id, game_id, mode, ruleset_version, score, total, source) VALUES ($1, 'map-quiz', 'standard', 2, 8, 10, 'client_play')",
      [syntheticAccount.userId],
    );
  } catch (error) {
    constraintCode = error && typeof error === "object" && "code" in error
      ? String(error.code)
      : undefined;
  } finally {
    await checkPool.end();
  }
  expect(constraintCode).toBe("23514");
});

test("concurrent Mini Game improvements converge on the best score", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  const write = (score: number) => context.request.post("/api/account/minigame-bests", {
    headers: { Origin: origin },
    data: {
      operationId: randomUUID(),
      expectedUserId: syntheticAccount.userId,
      rulesetVersion: 1,
      candidate: { gameId: "map-quiz", mode: "standard", rulesetVersion: 1, score, total: 10, clientRecordedAt: null },
    },
  });
  const responses = await Promise.all([write(8), write(10)]);
  expect(responses.every((response) => response.status() === 200)).toBe(true);
  const final = await context.request.get("/api/account/minigame-bests", { headers: { Origin: origin } });
  expect(final.status()).toBe(200);
  expect((await final.json()).personalBests).toContainEqual(expect.objectContaining({
    gameId: "map-quiz",
    mode: "standard",
    score: 10,
    total: 10,
  }));
});

test("account deletion requires explicit confirmation and invalidates the session", async ({ context, syntheticAccount }, testInfo) => {
  const origin = String(testInfo.project.use.baseURL);
  await seedVerifiedDeletionSession(context, syntheticAccount, origin);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try {
    await pool.query(
      "UPDATE public.auth_accounts SET account_id = $2 WHERE user_id = $1 AND provider_id = 'google'",
      [syntheticAccount.userId, "different-google-subject"],
    );
    const differentGoogleAccount = await context.request.delete("/api/account", {
      headers: { Origin: origin },
      data: { expectedUserId: syntheticAccount.userId, confirmation: true },
    });
    expect(differentGoogleAccount.status()).toBe(403);
    expect((await differentGoogleAccount.json()).error).toBe("FRESH_GOOGLE_SIGN_IN_REQUIRED");
    await pool.query(
      "UPDATE public.auth_accounts SET account_id = $2 WHERE user_id = $1 AND provider_id = 'google'",
      [syntheticAccount.userId, syntheticAccount.googleSubject],
    );

    await pool.query(
      "INSERT INTO public.minigame_personal_bests (user_id, game_id, mode, ruleset_version, score, total, source) VALUES ($1, 'brawler-quiz', '3m', 1, 8, 10, 'client_play')",
      [syntheticAccount.userId],
    );
    await pool.query(
      "INSERT INTO public.account_sync_receipts (user_id, operation_id, payload_hash, expires_at) VALUES ($1, $2, $3, now() + interval '7 days')",
      [syntheticAccount.userId, randomUUID(), "a".repeat(64)],
    );
    const response = await context.request.delete("/api/account", {
      headers: { Origin: origin },
      data: { expectedUserId: syntheticAccount.userId, confirmation: true },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    const account = await context.request.get("/api/account", { headers: { Origin: origin } });
    expect((await account.json()).state).toBe("guest");
    const remaining = await pool.query<{
      users: string;
      accounts: string;
      sessions: string;
      personal_bests: string;
      receipts: string;
      tombstones: string;
      safety_ledger: string;
    }>(
      "SELECT (SELECT count(*) FROM public.auth_users WHERE id = $1) AS users, (SELECT count(*) FROM public.auth_accounts WHERE user_id = $1) AS accounts, (SELECT count(*) FROM public.auth_sessions WHERE user_id = $1) AS sessions, (SELECT count(*) FROM public.minigame_personal_bests WHERE user_id = $1) AS personal_bests, (SELECT count(*) FROM public.account_sync_receipts WHERE user_id = $1) AS receipts, (SELECT count(*) FROM public.account_deletion_tombstones WHERE user_id = $1) AS tombstones, (SELECT count(*) FROM account_safety.deletion_ledger WHERE user_id = $1) AS safety_ledger",
      [syntheticAccount.userId],
    );
    expect(remaining.rows[0]).toEqual({
      users: "0",
      accounts: "0",
      sessions: "0",
      personal_bests: "0",
      receipts: "0",
      tombstones: "1",
      safety_ledger: "1",
    });
    const limiterSecret = process.env.ACCOUNT_RATE_LIMIT_SECRET;
    expect(limiterSecret).toBeTruthy();
    const deletionLimitHash = createHmac("sha256", limiterSecret!)
      .update("account-delete-user")
      .update("\0")
      .update(syntheticAccount.userId)
      .digest("hex");
    const remainingDeletionLimit = await pool.query(
      "SELECT count(*) FROM public.account_rate_limits WHERE scope = 'account-delete-user' AND subject_hash = $1",
      [deletionLimitHash],
    );
    expect(remainingDeletionLimit.rows[0].count).toBe("0");
  } finally {
    await pool.end();
  }
});
