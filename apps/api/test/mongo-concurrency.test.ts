import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import { mongoRepositories } from "../src/repositories.js";
import { splitEqual } from "@splitease/domain";

const uri = process.env.MONGODB_TEST_URI;
const run = uri ? test : test.skip;

run("Mongo replica-set settlement mutations remain zero-sum under concurrency", { timeout: 30000 }, async () => {
  await mongoose.connect(uri!, { serverSelectionTimeoutMS: 5000 });
  try {
    const suffix = Date.now().toString();
    const group = await mongoRepositories.groups.create(
      { name: `Concurrency ${suffix}`, members: ["A", "B"] },
      `owner-${suffix}`
    );
    const expenseInput = {
      groupName: group.name,
      description: "Concurrent test expense",
      amountMinor: "10000",
      currency: "INR",
      payer: "A",
      splitAmong: ["A", "B"],
      strategy: "equal" as const,
      idempotencyKey: `expense-${suffix}`,
    };
    const allocations = splitEqual(10000n, ["A", "B"]).map((item) => ({
      member: item.member,
      amountMinor: item.amountMinor.toString(),
    }));
    await mongoRepositories.preciseExpenses.create(
      expenseInput,
      allocations,
      `owner-${suffix}`,
      group.id,
      createHash("sha256").update(JSON.stringify(expenseInput)).digest("hex")
    );
    const settlement = (key: string) =>
      mongoRepositories.settlements.createAtomic!(
        {
          groupName: group.name,
          currency: "INR",
          from: "B",
          to: "A",
          amountMinor: "5000",
          idempotencyKey: key,
        },
        group.id,
        `owner-${suffix}`,
        `hash-${key}`
      );
    const attempts = await Promise.allSettled([
      settlement(`settlement-a-${suffix}`),
      settlement(`settlement-b-${suffix}`),
    ]);
    assert.equal(attempts.filter((item) => item.status === "fulfilled").length, 1);
    assert.equal(attempts.filter((item) => item.status === "rejected").length, 1);
    const active = (await mongoRepositories.settlements.list(group.id)).filter((item) => item.status !== "reversed");
    assert.equal(
      active.reduce((sum, item) => sum + BigInt(item.amountMinor), 0n),
      5000n
    );

    const replayKey = String((active[0] as any).idempotencyKey);
    const replayInput = {
      groupName: group.name,
      currency: "INR",
      from: "B",
      to: "A",
      amountMinor: "5000",
      idempotencyKey: replayKey,
    };
    const replayHash = String((active[0] as any).requestHash);
    const first = await mongoRepositories.settlements.createAtomic!(
      replayInput,
      group.id,
      `owner-${suffix}`,
      replayHash
    );
    const second = await mongoRepositories.settlements.createAtomic!(
      replayInput,
      group.id,
      `owner-${suffix}`,
      replayHash
    );
    assert.equal(first.id, second.id);
    await assert.rejects(
      mongoRepositories.settlements.createAtomic!(
        { ...replayInput, amountMinor: "1" },
        group.id,
        `owner-${suffix}`,
        "different"
      ),
      (error: any) => error.code === "IDEMPOTENCY_CONFLICT"
    );
  } finally {
    await mongoose.disconnect();
  }
});
