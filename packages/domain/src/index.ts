import type { Balance, Expense, Group, Settlement } from "@splitease/contracts";

export function calculateBalances(
  group: Pick<Group, "members">,
  expenses: Pick<Expense, "amount" | "payer" | "splitAmong">[]
): Record<string, Balance> {
  const balances: Record<string, Balance> = Object.fromEntries(
    group.members.map((member) => [member, { paid: 0, share: 0, net: 0 }])
  );
  for (const expense of expenses) {
    if (balances[expense.payer]) balances[expense.payer]!.paid += Number(expense.amount);
    const participants = expense.splitAmong.filter((member) => balances[member]);
    if (participants.length)
      participants.forEach((member) => {
        balances[member]!.share += Number(expense.amount) / participants.length;
      });
  }
  for (const balance of Object.values(balances)) {
    balance.net = balance.paid - balance.share;
    if (Math.abs(balance.net) < 0.005) balance.net = 0;
  }
  return balances;
}

export function makeSettlements(balances: Record<string, Balance>): Settlement[] {
  const debtors = Object.entries(balances)
    .filter(([, b]) => b.net < -0.005)
    .map(([name, b]) => ({ name, amount: -b.net }));
  const creditors = Object.entries(balances)
    .filter(([, b]) => b.net > 0.005)
    .map(([name, b]) => ({ name, amount: b.net }));
  const result: Settlement[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const debtor = debtors[d]!;
    const creditor = creditors[c]!;
    const amount = Math.min(debtor.amount, creditor.amount);
    result.push({ from: debtor.name, to: creditor.name, amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount < 0.005) d++;
    if (creditor.amount < 0.005) c++;
  }
  return result;
}

export * from "./money.js";
