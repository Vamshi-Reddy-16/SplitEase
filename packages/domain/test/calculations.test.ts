import test from "node:test";
import assert from "node:assert/strict";
import { calculateBalances, makeSettlements } from "../src/index.js";

test("domain preserves verified equal split and settlement behavior", () => {
  const balances = calculateBalances({ members: ["A", "B", "C"] }, [
    { amount: 90, payer: "A", splitAmong: ["A", "B", "C"] } as never,
  ]);
  assert.equal(balances.A!.net, 60);
  assert.equal(balances.B!.net, -30);
  assert.deepEqual(makeSettlements(balances), [
    { from: "B", to: "A", amount: 30 },
    { from: "C", to: "A", amount: 30 },
  ]);
});
