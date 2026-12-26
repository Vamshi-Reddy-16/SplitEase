import type { Expense, Group } from "@splitease/contracts";

export type ExpenseDraft = {
  status: "draft" | "clarification";
  description?: string;
  amountMinor?: string;
  currency: string;
  payer?: string;
  participants?: string[];
  questions: string[];
};

export function parseExpenseDraft(message: string, group: Group): ExpenseDraft {
  const amount = message.match(/(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i)?.[1]?.replaceAll(",", "");
  const amountMinor = amount
    ? (() => {
        const [whole, fraction = ""] = amount.split(".");
        return (BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2))).toString();
      })()
    : undefined;
  const lower = message.toLowerCase();
  const payer = group.members.find((member) => lower.includes(member.toLowerCase()));
  const participants = group.members.filter((member) => lower.includes(member.toLowerCase()));
  const description = message
    .replace(/(?:₹|rs\.?|inr)?\s*[\d,]+(?:\.\d{1,2})?/i, "")
    .replace(/\b(i paid|paid|for|split|equally)\b/gi, " ")
    .trim();
  const questions: string[] = [];
  if (!amountMinor) questions.push("What amount should be recorded?");
  if (!payer) questions.push(`Who paid? Choose one of: ${group.members.join(", ")}.`);
  if (participants.length < 2) questions.push("Which group members participated?");
  return {
    status: questions.length ? "clarification" : "draft",
    description: description || "Shared expense",
    amountMinor,
    currency: "INR",
    payer,
    participants,
    questions,
  };
}

export function answerAuthorizedQuestion(message: string, group: Group, expenses: Expense[]) {
  const lower = message.toLowerCase();
  const references = expenses
    .slice(-5)
    .map((expense) => ({ type: "expense", id: expense.id, label: expense.description }));
  if (lower.includes("how much") || lower.includes("spent")) {
    return {
      answer: `This group has recorded ₹${expenses.reduce((sum, expense) => sum + expense.amount, 0).toFixed(2)} across ${expenses.length} expense(s).`,
      references,
      mode: "fixture-read-only",
    };
  }
  if (lower.includes("who") || lower.includes("owe") || lower.includes("balance")) {
    return {
      answer: "Use the Balances page for the authoritative member balances and settlement suggestions.",
      references,
      mode: "fixture-read-only",
    };
  }
  return {
    answer: "I can answer recorded spending and balance questions, or prepare an expense draft for your confirmation.",
    references,
    mode: "fixture-read-only",
  };
}
