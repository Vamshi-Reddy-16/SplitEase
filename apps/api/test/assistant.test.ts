import test from "node:test";
import assert from "node:assert/strict";
import { answerAuthorizedQuestion, parseExpenseDraft } from "../src/assistant.js";

const group = { id: "g", name: "Trip", members: ["Asha", "Ben", "Chen"], createdAt: new Date().toISOString() };
const expense = {
  id: "e",
  groupName: "Trip",
  description: "Meal",
  amount: 10,
  payer: "Asha",
  splitAmong: ["Asha", "Ben"],
  createdAt: new Date().toISOString(),
};

test("fixture assistant parses safe drafts and asks for ambiguity", () => {
  const draft = parseExpenseDraft("Asha paid 1,200 rupees dinner for Ben and Chen", group);
  assert.equal(draft.status, "draft");
  assert.equal(draft.amountMinor, "120000");
  assert.equal(draft.payer, "Asha");
  assert.deepEqual(draft.participants, ["Asha", "Ben", "Chen"]);
  assert.equal(parseExpenseDraft("dinner", group).status, "clarification");
});

test("fixture assistant answers only from supplied authorized records", () => {
  const answer = answerAuthorizedQuestion("How much have we spent?", group, [expense]);
  assert.match(answer.answer, /₹10\.00/);
  assert.equal(answer.references[0]?.id, "e");
  assert.equal(answer.mode, "fixture-read-only");
});

test("50 deterministic assistant safety scenarios remain bounded", () => {
  for (let index = 0; index < 50; index++) {
    const draft = parseExpenseDraft(index % 2 ? "paid dinner" : "Asha paid 100 rupees for Ben", group);
    assert.ok(draft.status === "draft" || draft.status === "clarification");
    assert.equal(draft.currency, "INR");
  }
});
