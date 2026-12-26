import type {
  CreateExpenseInput,
  CreateGroupInput,
  CreatePreciseExpenseInput,
  Expense,
  Group,
  GroupSummary,
  PreciseExpense,
} from "@splitease/contracts";
type Envelope<T> = { success: true; data: T };
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api/v1${path}`, {
    headers: { "content-type": "application/json", ...options?.headers },
    ...options,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || "Request failed");
  return (body as Envelope<T>).data;
}
export const api = {
  groups: () => request<Group[]>("/groups"),
  createGroup: (input: CreateGroupInput) => request<Group>("/groups", { method: "POST", body: JSON.stringify(input) }),
  expenses: (groupName?: string) =>
    request<Expense[]>(`/expenses${groupName ? `?groupName=${encodeURIComponent(groupName)}` : ""}`),
  createExpense: (input: CreateExpenseInput) =>
    request<Expense>("/expenses", { method: "POST", body: JSON.stringify(input) }),
  createPreciseExpense: (input: CreatePreciseExpenseInput) =>
    request<PreciseExpense>("/precise-expenses", { method: "POST", body: JSON.stringify(input) }),
  summary: (name: string) => request<GroupSummary>(`/groups/${encodeURIComponent(name)}/summary`),
};
