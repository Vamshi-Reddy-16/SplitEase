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
