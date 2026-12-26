import test from "node:test";
import assert from "node:assert/strict";
import { createApiApp } from "../src/app.js";
import { MemoryRepositories } from "../src/repositories.js";
import { once } from "node:events";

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
