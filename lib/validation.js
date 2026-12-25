function normalizeMembers(members) {
  return Array.isArray(members) ? members.map((member) => String(member).trim()).filter(Boolean) : [];
}

function validateGroupInput(body = {}) {
  const name = String(body.name || "").trim();
  const members = normalizeMembers(body.members);
  if (!name || name.length > 120 || members.length < 2 || members.length > 100) {
    return { error: "Enter a group name and between two and one hundred members." };
  }
  if (new Set(members.map((member) => member.toLowerCase())).size !== members.length) {
    return { error: "Member names must be unique." };
  }
  if (members.some((member) => member.length > 120)) {
    return { error: "Member names must be 120 characters or fewer." };
  }
  return { value: { name, members } };
}

function validateExpenseInput(body = {}) {
  const groupName = String(body.groupName || "").trim();
  const description = String(body.description || "").trim();
  const amount = Number(body.amount);
  const payer = String(body.payer || "").trim();
  const splitAmong = Array.isArray(body.splitAmong) ? body.splitAmong.map((member) => String(member).trim()) : [];

  if (!groupName || groupName.length > 120 || !description || description.length > 500) {
    return { error: "Enter a valid group and expense description." };
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000000) {
    return { error: "Amount must be a positive number within the supported limit." };
  }
  if (!payer || !splitAmong.length || splitAmong.length > 100 || new Set(splitAmong).size !== splitAmong.length) {
    return { error: "Choose a payer and valid split members." };
  }
  return { value: { groupName, description, amount, payer, splitAmong } };
}

function validateExpenseMembership(expense, group) {
  if (!group.members.includes(expense.payer)) return { error: "Invalid payer." };
  if (expense.splitAmong.some((member) => !group.members.includes(member))) {
    return { error: "Choose valid split members." };
  }
  return { value: expense };
}

module.exports = { normalizeMembers, validateGroupInput, validateExpenseInput, validateExpenseMembership };
