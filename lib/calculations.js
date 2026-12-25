function calculateBalances(group, expenses) {
  const balances = Object.fromEntries((group.members || []).map((member) => [member, { paid: 0, share: 0, net: 0 }]));
  for (const expense of expenses || []) {
    const amount = Number(expense.amount || 0);
    if (balances[expense.payer]) balances[expense.payer].paid += amount;
    const participants = (expense.splitAmong || []).filter((member) => balances[member]);
    if (participants.length) {
      const share = amount / participants.length;
      participants.forEach((member) => {
        balances[member].share += share;
      });
    }
  }
  Object.values(balances).forEach((balance) => {
    balance.net = balance.paid - balance.share;
    if (Math.abs(balance.net) < 0.005) balance.net = 0;
  });
  return balances;
}

function makeSettlements(balances) {
  const debtors = Object.entries(balances)
    .filter(([, balance]) => balance.net < -0.005)
    .map(([name, balance]) => ({ name, amount: -balance.net }));
  const creditors = Object.entries(balances)
    .filter(([, balance]) => balance.net > 0.005)
    .map(([name, balance]) => ({ name, amount: balance.net }));
  const result = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const amount = Math.min(debtors[debtorIndex].amount, creditors[creditorIndex].amount);
    result.push({ from: debtors[debtorIndex].name, to: creditors[creditorIndex].name, amount });
    debtors[debtorIndex].amount -= amount;
    creditors[creditorIndex].amount -= amount;
    if (debtors[debtorIndex].amount < 0.005) debtorIndex++;
    if (creditors[creditorIndex].amount < 0.005) creditorIndex++;
  }
  return result;
}

module.exports = { calculateBalances, makeSettlements };
