const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateBalances, makeSettlements } = require("../lib/calculations");

test("empty expense history produces zero balances", () => {
  assert.deepEqual(calculateBalances({ members: ["A", "B"] }, []), {
    A: { paid: 0, share: 0, net: 0 },
    B: { paid: 0, share: 0, net: 0 },
  });
});

test("equal split calculates payer credit and participant shares", () => {
  const balances = calculateBalances({ members: ["A", "B", "C"] }, [
    { amount: 90, payer: "A", splitAmong: ["A", "B", "C"] },
  ]);
  assert.equal(balances.A.paid, 90);
  assert.equal(balances.A.share, 30);
  assert.equal(balances.A.net, 60);
  assert.equal(balances.B.net, -30);
  assert.equal(balances.C.net, -30);
});

test("settlement suggestions reconcile debtors and creditors", () => {
  const settlements = makeSettlements({
    A: { net: 60 },
    B: { net: -30 },
    C: { net: -30 },
  });
  assert.deepEqual(settlements, [
    { from: "B", to: "A", amount: 30 },
    { from: "C", to: "A", amount: 30 },
  ]);
  assert.equal(
    settlements.some((settlement) => settlement.from === settlement.to),
    false
  );
  assert.equal(
    settlements.reduce((sum, settlement) => sum + settlement.amount, 0),
    60
  );
});

test("member net balances sum to zero", () => {
  const balances = calculateBalances({ members: ["A", "B", "C"] }, [
    { amount: 90, payer: "A", splitAmong: ["A", "B", "C"] },
    { amount: 30, payer: "B", splitAmong: ["B", "C"] },
  ]);
  const totalNet = Object.values(balances).reduce((sum, balance) => sum + balance.net, 0);
  assert.ok(Math.abs(totalNet) < 0.005);
});

test("existing calculation behavior documents floating-point limitations", () => {
  const balances = calculateBalances({ members: ["A", "B", "C"] }, [
    { amount: 100, payer: "A", splitAmong: ["A", "B", "C"] },
  ]);
  assert.equal(Number(balances.A.share.toFixed(2)), 33.33);
  // Deterministic paise rounding belongs to the dedicated financial-engine phase.
  assert.equal(Number(balances.A.share.toFixed(2)) * 3, 99.99);
});
