const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { createApp } = require("../app");

function createMemoryModel() {
  const records = [];
  return {
    records,
    async create(value) {
      const record = { ...value, _id: String(records.length + 1), createdAt: new Date().toISOString() };
      records.push(record);
      return record;
    },
    find(filter = {}) {
      return {
        sort: async () =>
          records.filter((record) => Object.entries(filter).every(([key, value]) => record[key] === value)),
      };
    },
    async findOne(filter) {
      return records.find((record) => Object.entries(filter).every(([key, value]) => record[key] === value)) || null;
    },
  };
}

function request(server, method, path, body, extraHeaders = {}, raw = false) {
  return new Promise((resolve, reject) => {
    const payload = body ? (raw ? body : JSON.stringify(body)) : "";
    const req = http.request(
      {
        port: server.address().port,
        method,
        path,
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), ...extraHeaders },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body: data ? JSON.parse(data) : null })
        );
      }
    );
    req.on("error", reject);
    req.end(payload);
  });
}

test("API returns safe validation errors with isolated in-memory data", async () => {
  const groups = createMemoryModel();
  const expenses = createMemoryModel();
  const server = await new Promise((resolve, reject) => {
    const instance = createApp({ config: { corsOrigins: [] }, groupModel: groups, expenseModel: expenses }).listen(
      0,
      "127.0.0.1"
    );
    instance.once("listening", () => resolve(instance));
    instance.on("error", reject);
  });
  try {
    const group = await request(server, "POST", "/api/groups", { name: "", members: [] });
    assert.equal(group.status, 400);
    assert.match(group.body.message, /group name/);

    const expense = await request(server, "POST", "/api/expenses", { amount: 0, splitAmong: [] });
    assert.equal(expense.status, 400);
    assert.equal(expense.body.message, "Enter a valid group and expense description.");

    const createdGroup = await request(server, "POST", "/api/groups", { name: "Trip", members: ["A", "B"] });
    assert.equal(createdGroup.status, 201);
    const duplicateGroup = await request(server, "POST", "/api/groups", { name: "Trip", members: ["A", "A"] });
    assert.equal(duplicateGroup.status, 400);

    const invalidPayer = await request(server, "POST", "/api/expenses", {
      groupName: "Trip",
      description: "Meal",
      amount: 10,
      payer: "C",
      splitAmong: ["A"],
    });
    assert.equal(invalidPayer.status, 400);
    const invalidParticipant = await request(server, "POST", "/api/expenses", {
      groupName: "Trip",
      description: "Meal",
      amount: 10,
      payer: "A",
      splitAmong: ["C"],
    });
    assert.equal(invalidParticipant.status, 400);

    const createdExpense = await request(server, "POST", "/api/expenses", {
      groupName: "Trip",
      description: "Meal",
      amount: 10,
      payer: "A",
      splitAmong: ["A", "B"],
    });
    assert.equal(createdExpense.status, 201);
    const retrievedExpenses = await request(server, "GET", "/api/expenses?groupName=Trip");
    assert.equal(retrievedExpenses.status, 200);
    assert.equal(retrievedExpenses.body.length, 1);

    const health = await request(server, "GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.headers["x-content-type-options"], "nosniff");
    const disallowedCors = await request(server, "GET", "/api/health", undefined, {
      Origin: "https://untrusted.example",
    });
    assert.equal(disallowedCors.status, 403);
    const malformed = await request(server, "POST", "/api/groups", "not-json", {}, true);
    assert.equal(malformed.status, 400);
  } finally {
    server.close();
  }
});
