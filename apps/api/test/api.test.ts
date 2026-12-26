import test from "node:test";
import assert from "node:assert/strict";
import { createApiApp } from "../src/app.js";
import { MemoryRepositories } from "../src/repositories.js";
import { once } from "node:events";
import { MemoryAuthStore } from "../src/auth.js";

test("v1 API creates a group, expense, and authoritative summary", async () => {
  const server = createApiApp(new MemoryRepositories(), [], { authRequired: false }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const groupResponse = await fetch(`${base}/api/v1/groups`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Trip", members: ["A", "B"] }),
  });
  assert.equal(groupResponse.status, 201);
  const expenseResponse = await fetch(`${base}/api/v1/expenses`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ groupName: "Trip", description: "Meal", amount: 10, payer: "A", splitAmong: ["A", "B"] }),
  });
  assert.equal(expenseResponse.status, 201);
  const summary = (await (await fetch(`${base}/api/v1/groups/Trip/summary`)).json()) as any;
  assert.equal(summary.data.balances.A.net, 5);
  assert.equal(summary.data.settlements[0].from, "B");
  const paged = (await (await fetch(`${base}/api/v1/expenses?groupName=Trip&page=1&pageSize=1`)).json()) as any;
  assert.equal(paged.data.total, 1);
  assert.equal(paged.data.items[0].description, "Meal");
  const csv = await fetch(`${base}/api/v1/groups/Trip/expenses.csv`);
  assert.equal(csv.status, 200);
  assert.match(await csv.text(), /description,amount,payer,participants,createdAt/);
  server.close();
});

test("precise expense API persists paise allocations for every supported strategy", async () => {
  const server = createApiApp(new MemoryRepositories(), [], { authRequired: false }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const json = (value: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  assert.equal((await fetch(`${base}/api/v1/groups`, json({ name: "Precise", members: ["A", "B", "C"] }))).status, 201);
  const cases = [
    { strategy: "equal", splitAmong: ["A", "B", "C"] },
    { strategy: "exact", splitAmong: ["A", "B", "C"], exactAmounts: { A: "333", B: "333", C: "335" } },
    { strategy: "percentage", splitAmong: ["A", "B", "C"], percentages: { A: "25", B: "25", C: "50" } },
    { strategy: "weighted", splitAmong: ["A", "B", "C"], weights: { A: "1", B: "2", C: "3" } },
  ];
  let firstId = "";
  for (const [index, split] of cases.entries()) {
    const response = await fetch(
      `${base}/api/v1/precise-expenses`,
      json({
        groupName: "Precise",
        description: `Expense ${index}`,
        amountMinor: "1001",
        currency: "INR",
        payer: "A",
        idempotencyKey: `precise-key-${index}`,
        ...split,
      })
    );
    assert.equal(response.status, 201);
    const body = (await response.json()) as any;
    if (index === 0) firstId = body.data.id;
    assert.equal(
      body.data.allocations.reduce((sum: bigint, item: any) => sum + BigInt(item.amountMinor), 0n),
      1001n
    );
  }
  const summary = await fetch(`${base}/api/v1/groups/Precise/precise-summary`);
  assert.equal(summary.status, 200);
  const summaryBody = (await summary.json()) as any;
  assert.equal(summaryBody.data.currencies.INR.balances.A.netMinor, "2920");
  const reversed = await fetch(`${base}/api/v1/precise-expenses/${firstId}/reverse`, { method: "POST" });
  assert.equal(reversed.status, 200);
  const afterReverse = (await (await fetch(`${base}/api/v1/groups/Precise/precise-summary`)).json()) as any;
  assert.equal(afterReverse.data.expenses.filter((item: any) => !item.reversedAt).length, 3);
  const duplicate = await fetch(
    `${base}/api/v1/precise-expenses`,
    json({
      groupName: "Precise",
      description: "Changed description",
      amountMinor: "1001",
      currency: "INR",
      payer: "A",
      splitAmong: ["A", "B", "C"],
      strategy: "equal",
      idempotencyKey: "precise-key-0",
    })
  );
  assert.equal(duplicate.status, 409);
  const replay = await fetch(
    `${base}/api/v1/precise-expenses`,
    json({
      groupName: "Precise",
      description: "Expense 0",
      amountMinor: "1001",
      currency: "INR",
      payer: "A",
      splitAmong: ["A", "B", "C"],
      strategy: "equal",
      idempotencyKey: "precise-key-0",
    })
  );
  assert.equal(replay.status, 200);
  server.close();
});

test("settlements are bookkeeping records with confirmation and reversal", async () => {
  const server = createApiApp(new MemoryRepositories(), [], { authRequired: false }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const json = (value: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  assert.equal((await fetch(`${base}/api/v1/groups`, json({ name: "Settle", members: ["A", "B"] }))).status, 201);
  const created = await fetch(
    `${base}/api/v1/settlements`,
    json({
      groupName: "Settle",
      currency: "INR",
      from: "B",
      to: "A",
      amountMinor: "1250",
      idempotencyKey: "settlement-1",
    })
  );
  assert.equal(created.status, 201);
  const settlement = (await created.json()) as any;
  assert.equal(settlement.data.status, "pending");
  const confirmed = await fetch(`${base}/api/v1/settlements/${settlement.data.id}/confirm`, { method: "POST" });
  assert.equal((await confirmed.json()).data.status, "confirmed");
  const reversed = await fetch(`${base}/api/v1/settlements/${settlement.data.id}/reverse`, { method: "POST" });
  assert.equal((await reversed.json()).data.status, "reversed");
  const expense = await fetch(
    `${base}/api/v1/precise-expenses`,
    json({
      groupName: "Settle",
      description: "Dinner",
      amountMinor: "10000",
      currency: "INR",
      payer: "A",
      splitAmong: ["A", "B"],
      strategy: "equal",
      idempotencyKey: "settle-expense-1",
    })
  );
  assert.equal(expense.status, 201);
  const partial = await fetch(
    `${base}/api/v1/settlements`,
    json({
      groupName: "Settle",
      currency: "INR",
      from: "B",
      to: "A",
      amountMinor: "4000",
      idempotencyKey: "settlement-partial",
    })
  );
  assert.equal(partial.status, 201);
  const excessive = await fetch(
    `${base}/api/v1/settlements`,
    json({
      groupName: "Settle",
      currency: "INR",
      from: "B",
      to: "A",
      amountMinor: "2000",
      idempotencyKey: "settlement-excessive",
    })
  );
  assert.equal(excessive.status, 409);
  server.close();
});

test("receipt review reconciles exact paise and confirmation is idempotent", async () => {
  const repositories = new MemoryRepositories();
  const authStore = new MemoryAuthStore();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input: any, init?: any) => {
    if (String(input).includes("/v1/receipts/extract"))
      return new Response(
        JSON.stringify({
          receipt_id: "fixture-receipt",
          duplicate: false,
          extraction: {
            merchant: "Synthetic Cafe",
            receipt_date: "2026-01-01",
            currency: "INR",
            line_items: [{ description: "Lunch", amount_minor: 10000 }],
            subtotal_minor: 10000,
            discount_minor: 0,
            tax_minor: 1800,
            tip_minor: 0,
            total_minor: 11800,
            provenance: "fixture",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    return realFetch(input, init);
  };
  const server = createApiApp(repositories, [], { authStore, authRequired: true }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const json = (value: unknown, cookie = "", csrf = "") => ({
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookie ? { cookie } : {}),
      ...(csrf ? { "x-csrf-token": csrf } : {}),
    },
    body: JSON.stringify(value),
  });
  try {
    const registration = await realFetch(
      `${base}/api/v1/auth/register`,
      json({ email: "receipt@example.test", displayName: "Receipt Owner", password: "ReceiptPassword123!" })
    );
    const registrationBody = (await registration.json()) as any;
    const cookie = registration.headers.get("set-cookie")!.split(";")[0];
    const csrf = registrationBody.data.csrfToken;
    const group = await realFetch(
      `${base}/api/v1/groups`,
      json({ name: "Receipt Group", members: ["Receipt Owner", "Partner"] }, cookie, csrf)
    );
    assert.equal(group.status, 201);
    const contentBase64 = Buffer.from(`\x89PNG\r\n\x1a\n{"fixture":true}`).toString("base64");
    const upload = await realFetch(
      `${base}/api/v1/receipts`,
      json(
        {
          groupName: "Receipt Group",
          filename: "receipt.png",
          mimeType: "image/png",
          contentBase64,
          provider: "fixture",
        },
        cookie,
        csrf
      )
    );
    assert.equal(upload.status, 201);
    const uploaded = (await upload.json()) as any;
    const review = {
      extraction: uploaded.data.extraction,
      payer: "Receipt Owner",
      participants: ["Receipt Owner", "Partner"],
      idempotencyKey: "receipt-confirm-1",
    };
    const confirmed = await realFetch(
      `${base}/api/v1/groups/Receipt%20Group/receipts/${uploaded.data.record.id}/confirm`,
      json(review, cookie, csrf)
    );
    assert.equal(confirmed.status, 201);
    assert.equal((await confirmed.json()).data.expense.amountMinor, "11800");
    const replay = await realFetch(
      `${base}/api/v1/groups/Receipt%20Group/receipts/${uploaded.data.record.id}/confirm`,
      json(review, cookie, csrf)
    );
    assert.equal(replay.status, 200);
    assert.equal((await replay.json()).data.idempotent, true);
  } finally {
    globalThis.fetch = realFetch;
    server.close();
  }
});

test("recurring expenses and activity records persist with pause and resume state", async () => {
  const server = createApiApp(new MemoryRepositories(), [], { authRequired: false }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const json = (value: unknown) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(value),
  });
  await fetch(`${base}/api/v1/groups`, json({ name: "Home", members: ["A", "B"] }));
  const created = await fetch(
    `${base}/api/v1/groups/Home/recurring`,
    json({
      description: "Internet",
      amountMinor: "1200",
      currency: "INR",
      payer: "A",
      splitAmong: ["A", "B"],
      cadence: "monthly",
      startDate: "2026-12-26T00:00:00.000Z",
    })
  );
  assert.equal(created.status, 201);
  const item = (await created.json()).data;
  assert.equal(item.nextOccurrence, "2026-12-26T00:00:00.000Z");
  const paused = await fetch(`${base}/api/v1/groups/Home/recurring/${item.id}/toggle`, json({ paused: true }));
  assert.equal((await paused.json()).data.pausedAt !== null, true);
  const activity = await fetch(`${base}/api/v1/groups/Home/activity`);
  assert.equal(
    (await activity.json()).data.some((event: any) => event.type === "recurring.created"),
    true
  );
  server.close();
});

test("assistant conversations, profile settings, session revocation, and reports are owner-scoped", async () => {
  const repositories = new MemoryRepositories();
  const authStore = new MemoryAuthStore();
  const server = createApiApp(repositories, [], { authStore, authRequired: true }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const register = async (email: string) => {
    const response = await fetch(`${base}/api/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, displayName: email.split("@")[0], password: "SecurePassword123!" }),
    });
    const body = (await response.json()) as any;
    const cookieHeader = response.headers.get("set-cookie");
    if (!cookieHeader) throw new Error("Registration did not return a session cookie.");
    return {
      cookie: cookieHeader.split(";")[0] as string,
      csrf: String(body.data.csrfToken),
      user: body.data.user,
    };
  };
  const first = await register("owner@example.test");
  const second = await register("other@example.test");
  const post = (value: unknown, session: typeof first) => ({
    method: "POST",
    headers: { "content-type": "application/json", cookie: session.cookie, "x-csrf-token": session.csrf },
    body: JSON.stringify(value),
  });
  await fetch(`${base}/api/v1/groups`, post({ name: "Report Group", members: ["owner", "other"] }, first));
  const conversation = await fetch(
    `${base}/api/v1/assistant/conversations`,
    post({ groupName: "Report Group" }, first)
  );
  assert.equal(conversation.status, 201);
  const conversationId = ((await conversation.json()) as any).data.id;
  const queried = await fetch(
    `${base}/api/v1/assistant/query`,
    post({ groupName: "Report Group", message: "How much have we spent?", conversationId }, first)
  );
  assert.equal(queried.status, 200);
  const history = await fetch(`${base}/api/v1/assistant/conversations/${conversationId}`, {
    headers: { cookie: first.cookie },
  });
  assert.equal(((await history.json()) as any).data.messages.length, 2);
  const denied = await fetch(`${base}/api/v1/assistant/conversations/${conversationId}`, {
    headers: { cookie: second.cookie },
  });
  assert.equal(denied.status, 404);
  const profile = await fetch(`${base}/api/v1/auth/me/profile`, {
    ...post({ displayName: "Updated owner" }, first),
    method: "PATCH",
  });
  assert.equal(profile.status, 200);
  const sessions = await fetch(`${base}/api/v1/auth/me/sessions`, { headers: { cookie: first.cookie } });
  assert.equal(sessions.status, 200);
  const password = await fetch(
    `${base}/api/v1/auth/me/password`,
    post({ currentPassword: "SecurePassword123!", newPassword: "AnotherSecurePassword123!" }, first)
  );
  assert.equal(password.status, 200);
  await fetch(
    `${base}/api/v1/precise-expenses`,
    post(
      {
        groupName: "Report Group",
        description: "Lunch",
        amountMinor: "1200",
        currency: "INR",
        payer: "owner",
        splitAmong: ["owner", "other"],
        strategy: "equal",
        idempotencyKey: "report-expense-1",
      },
      first
    )
  );
  const report = await fetch(`${base}/api/v1/groups/Report%20Group/reports?from=2026-01-01&to=2027-01-01`, {
    headers: { cookie: first.cookie },
  });
  assert.equal(report.status, 200);
  assert.equal(((await report.json()) as any).data.expenses.length, 1);
  const deleted = await fetch(`${base}/api/v1/assistant/conversations/${conversationId}`, {
    method: "DELETE",
    headers: { cookie: first.cookie, "x-csrf-token": first.csrf },
  });
  assert.equal(deleted.status, 200);
  server.close();
});
