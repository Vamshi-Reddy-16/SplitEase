const API = "/api";
let members = [];
let expenses = [];
let groupName = "";
let groups = [];

const $ = (id) => document.getElementById(id);
const money = (n) =>
  "₹" +
  Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

async function request(url, options = {}) {
  const response = await fetch(API + url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

function showStatus(id, message, error = false) {
  $(id).textContent = message;
  $(id).style.color = error ? "#d84b60" : "#13865c";
}

function escapeHTML(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]
  );
}

function renderMembers() {
  $("payer").innerHTML = members.length
    ? members.map((m) => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`).join("")
    : '<option value="">Create a group first</option>';

  $("splitMembers").innerHTML = members
    .map(
      (m) => `
    <label class="member-option">
      <input type="checkbox" name="splitMember" value="${escapeHTML(m)}" checked>
      ${escapeHTML(m)}
    </label>`
    )
    .join("");
}

function calculateBalances() {
  const balances = Object.fromEntries(members.map((m) => [m, { paid: 0, share: 0, net: 0 }]));

  expenses.forEach((e) => {
    if (!balances[e.payer]) return;
    balances[e.payer].paid += Number(e.amount);
    const participants = e.splitAmong || [];
    if (participants.length) {
      participants.forEach((person) => {
        if (balances[person]) {
          balances[person].share += Number(e.amount) / participants.length;
        }
      });
    }
  });

  Object.values(balances).forEach((b) => {
    b.net = b.paid - b.share;
    if (Math.abs(b.net) < 0.005) b.net = 0;
  });
  return balances;
}

function settleUp(balances) {
  const debtors = Object.entries(balances)
    .filter(([, b]) => b.net < -0.005)
    .map(([name, b]) => ({ name, amount: -b.net }));
  const creditors = Object.entries(balances)
    .filter(([, b]) => b.net > 0.005)
    .map(([name, b]) => ({ name, amount: b.net }));

  const result = [];
  let i = 0,
    j = 0;

  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].amount, creditors[j].amount);
    result.push({ from: debtors[i].name, to: creditors[j].name, amount });
    debtors[i].amount -= amount;
    creditors[j].amount -= amount;
    if (debtors[i].amount < 0.005) i++;
    if (creditors[j].amount < 0.005) j++;
  }
  return result;
}

function renderReport() {
  const balances = calculateBalances();

  $("total").textContent = money(expenses.reduce((sum, e) => sum + Number(e.amount), 0));

  $("balances").innerHTML = members.length
    ? members
        .map((m) => {
          const b = balances[m];
          const cls = b.net > 0 ? "positive" : b.net < 0 ? "negative" : "";
          const label = b.net > 0 ? "Gets back " : b.net < 0 ? "Owes " : "";
          return `<tr>
          <td class="fw-semibold">${escapeHTML(m)}</td>
          <td>${money(b.paid)}</td>
          <td>${money(b.share)}</td>
          <td class="${cls}">${label}${money(Math.abs(b.net))}</td>
        </tr>`;
        })
        .join("")
    : '<tr><td colspan="4" class="text-secondary">Create a group to get started.</td></tr>';

  $("expenseList").innerHTML = expenses.length
    ? expenses
        .slice()
        .reverse()
        .map(
          (e) => `
        <div class="expense-item d-flex justify-content-between gap-3">
          <div>
            <div class="fw-semibold">${escapeHTML(e.description)}</div>
            <div class="text-secondary">Paid by ${escapeHTML(e.payer)} · Split between ${(e.splitAmong || []).map(escapeHTML).join(", ")}</div>
          </div>
          <strong>${money(e.amount)}</strong>
        </div>`
        )
        .join("")
    : '<p class="text-secondary small">No expenses added yet.</p>';

  const settlements = settleUp(balances);
  $("settlements").innerHTML = settlements.length
    ? settlements
        .map(
          (s) => `
        <div class="settlement-item">
          <strong>${escapeHTML(s.from)}</strong> pays
          <strong>${escapeHTML(s.to)}</strong>
          <span class="positive">${money(s.amount)}</span>
        </div>`
        )
        .join("")
    : '<p class="text-secondary small">Everyone is settled up!</p>';
}

async function loadGroup(name) {
  const group = groups.find((g) => g.name === name);
  if (!group) return;

  groupName = group.name;
  members = group.members || [];
  expenses = await request("/expenses?groupName=" + encodeURIComponent(groupName));

  $("groupName").value = groupName;
  $("members").value = members.join(", ");
  $("groupStatus").textContent = `Loaded "${groupName}" with ${members.length} members.`;

  renderMembers();
  renderReport();
}

async function loadSavedData() {
  try {
    groups = await request("/groups");

    if (groups.length) {
      const selector = document.createElement("select");
      selector.id = "savedGroups";
      selector.style.cssText = "width:100%;margin:0 0 12px;padding:10px;border:1px solid #ddd;border-radius:8px";
      selector.innerHTML = groups
        .map((g) => `<option value="${escapeHTML(g.name)}">${escapeHTML(g.name)}</option>`)
        .join("");

      const form = $("memberForm");
      if (!$("savedGroups")) form.prepend(selector);
      else $("savedGroups").replaceWith(selector);

      selector.addEventListener("change", () => {
        loadGroup(selector.value).catch((e) => showStatus("groupStatus", e.message, true));
      });

      await loadGroup(groups[0].name);
      selector.value = groups[0].name;
    } else {
      renderMembers();
      renderReport();
    }

    console.log("Saved groups loaded from MongoDB");
  } catch (error) {
    console.error(error);
    showStatus("groupStatus", "Could not load saved data: " + error.message, true);
  }
}

$("memberForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = $("groupName").value.trim();
  const people = $("members")
    .value.split(",")
    .map((m) => m.trim())
    .filter(Boolean);

  if (!name || people.length < 2) {
    showStatus("groupStatus", "Enter a group name and at least two members.", true);
    return;
  }

  if (new Set(people.map((m) => m.toLowerCase())).size !== people.length) {
    showStatus("groupStatus", "Member names must be unique.", true);
    return;
  }

  try {
    const group = await request("/groups", {
      method: "POST",
      body: JSON.stringify({ name, members: people }),
    });

    groups = [group, ...groups.filter((g) => g.name !== group.name)];
    await loadGroup(group.name);

    const selector = $("savedGroups");
    if (selector) {
      selector.innerHTML = groups
        .map((g) => `<option value="${escapeHTML(g.name)}">${escapeHTML(g.name)}</option>`)
        .join("");
      selector.value = group.name;
    }
    showStatus("groupStatus", `Group "${group.name}" saved with ${people.length} members.`);
    showStatus("expenseStatus", "");
  } catch (error) {
    showStatus("groupStatus", error.message, true);
  }
});

$("expenseForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  if (!groupName || members.length < 2) {
    showStatus("expenseStatus", "Create or select a group first.", true);
    return;
  }

  const description = $("description").value.trim();
  const amount = Number($("amount").value);
  const payer = $("payer").value;
  const splitAmong = [...document.querySelectorAll('input[name="splitMember"]:checked')].map((input) => input.value);

  if (!description || !Number.isFinite(amount) || amount <= 0 || !payer || !splitAmong.length) {
    showStatus("expenseStatus", "Enter valid details and select at least one member.", true);
    return;
  }

  try {
    const expense = await request("/expenses", {
      method: "POST",
      body: JSON.stringify({ groupName, description, amount, payer, splitAmong }),
    });

    expenses.push(expense);
    $("description").value = "";
    $("amount").value = "";
    renderReport();
    showStatus("expenseStatus", "Expense saved successfully!");
  } catch (error) {
    showStatus("expenseStatus", error.message, true);
  }
});

renderMembers();
renderReport();
loadSavedData();
