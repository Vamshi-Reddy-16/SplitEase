const test = require("node:test");
const assert = require("node:assert/strict");
const { validateGroupInput, validateExpenseInput, validateExpenseMembership } = require("../lib/validation");

test("group validation accepts two distinct members", () => {
  assert.deepEqual(validateGroupInput({ name: "Trip", members: ["A", "B"] }).value, {
    name: "Trip",
    members: ["A", "B"],
  });
});

test("group validation rejects duplicate members case-insensitively", () => {
  assert.match(validateGroupInput({ name: "Trip", members: ["A", "a"] }).error, /unique/);
});

test("expense validation rejects invalid amounts", () => {
  assert.match(
    validateExpenseInput({ groupName: "Trip", description: "Meal", amount: 0, payer: "A", splitAmong: ["A"] }).error,
    /Amount/
  );
  assert.match(
    validateExpenseInput({ groupName: "Trip", description: "Meal", amount: -10, payer: "A", splitAmong: ["A"] }).error,
    /Amount/
  );
});

test("expense validation rejects missing or duplicate participants", () => {
  assert.match(
    validateExpenseInput({ groupName: "Trip", description: "Meal", amount: 10, payer: "A", splitAmong: [] }).error,
    /payer/
  );
  assert.match(
    validateExpenseInput({ groupName: "Trip", description: "Meal", amount: 10, payer: "A", splitAmong: ["A", "A"] })
      .error,
    /payer/
  );
});

test("expense membership validation rejects invalid payer and participants", () => {
  const group = { members: ["A", "B"] };
  const expense = { groupName: "Trip", description: "Meal", amount: 10, payer: "C", splitAmong: ["A"] };
  assert.equal(validateExpenseMembership(expense, group).error, "Invalid payer.");
  assert.equal(
    validateExpenseMembership({ ...expense, payer: "A", splitAmong: ["C"] }, group).error,
    "Choose valid split members."
  );
});
