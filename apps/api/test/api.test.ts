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
    assert.equal(
      body.data.allocations.reduce((sum: bigint, item: any) => sum + BigInt(item.amountMinor), 0n),
      1001n
    );
  }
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
  assert.equal(duplicate.status, 200);
  server.close();
});
