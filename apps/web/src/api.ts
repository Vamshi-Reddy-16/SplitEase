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
let csrfToken = "";
async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const method = options?.method || "GET";
  const response = await fetch(`/api/v1${path}`, {
    credentials: "same-origin",
    headers: {
      "content-type": "application/json",
      ...(csrfToken && !["GET", "HEAD"].includes(method) ? { "x-csrf-token": csrfToken } : {}),
      ...options?.headers,
    },
    ...options,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || "Request failed");
  return (body as Envelope<T>).data;
}
export const api = {
  auth: {
    me: async () => {
      const data = await request<{ user: { id: string; email: string; displayName: string }; csrfToken: string }>(
        "/auth/me"
      );
      csrfToken = data.csrfToken;
      return data.user;
    },
    login: async (email: string, password: string) => {
      const data = await request<{ user: { id: string; email: string; displayName: string }; csrfToken: string }>(
        "/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        }
      );
      csrfToken = data.csrfToken;
      return data.user;
    },
    register: async (email: string, displayName: string, password: string) => {
      const data = await request<{ user: { id: string; email: string; displayName: string }; csrfToken: string }>(
        "/auth/register",
        {
          method: "POST",
          body: JSON.stringify({ email, displayName, password }),
        }
      );
      csrfToken = data.csrfToken;
      return data.user;
    },
    logout: () => request<{ loggedOut: boolean }>("/auth/logout", { method: "POST" }),
    updateProfile: (displayName: string) =>
      request<{ user: any }>("/auth/me/profile", { method: "PATCH", body: JSON.stringify({ displayName }) }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<{ changed: boolean }>("/auth/me/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    sessions: () => request<{ sessions: any[]; currentSessionId?: string }>("/auth/me/sessions"),
    revokeSession: (id: string) => request<{ revoked: boolean }>(`/auth/me/sessions/${id}`, { method: "DELETE" }),
    revokeOthers: () => request<{ revoked: boolean }>("/auth/me/sessions/revoke-others", { method: "POST" }),
  },
  groups: () => request<Group[]>("/groups"),
  createGroup: (input: CreateGroupInput) => request<Group>("/groups", { method: "POST", body: JSON.stringify(input) }),
  expenses: (groupName?: string) =>
    request<Expense[]>(`/expenses${groupName ? `?groupName=${encodeURIComponent(groupName)}` : ""}`),
  createExpense: (input: CreateExpenseInput) =>
    request<Expense>("/expenses", { method: "POST", body: JSON.stringify(input) }),
  createPreciseExpense: (input: CreatePreciseExpenseInput) =>
    request<PreciseExpense>("/precise-expenses", { method: "POST", body: JSON.stringify(input) }),
  summary: (name: string) => request<GroupSummary>(`/groups/${encodeURIComponent(name)}/summary`),
  mlEvaluation: () => request<Record<string, any>>("/ml/evaluation"),
  classifyDescriptions: (descriptions: string[]) =>
    request<Record<string, any>>("/ml/classify", { method: "POST", body: JSON.stringify({ descriptions }) }),
  assistant: (groupName: string, message: string, action?: "draft", conversationId?: string) =>
    request<Record<string, any>>("/assistant/query", {
      method: "POST",
      body: JSON.stringify({ groupName, message, action, conversationId }),
    }),
  conversations: () => request<any[]>("/assistant/conversations"),
  conversation: (id: string) => request<any>(`/assistant/conversations/${id}`),
  deleteConversation: (id: string) => request<any>(`/assistant/conversations/${id}`, { method: "DELETE" }),
  confirmAssistantDraft: (groupName: string, draft: Record<string, any>) =>
    request<Record<string, any>>("/assistant/confirm", { method: "POST", body: JSON.stringify({ groupName, draft }) }),
  members: (groupName: string) =>
    request<{ groupId: string; memberships: Array<{ id: string; userId: string; displayName: string; role: string }> }>(
      `/groups/${encodeURIComponent(groupName)}/members`
    ),
  invite: (groupName: string, days = 7) =>
    request<{ inviteToken: string; expiresAt: number }>(`/groups/${encodeURIComponent(groupName)}/invitations`, {
      method: "POST",
      body: JSON.stringify({ days }),
    }),
  changeRole: (groupName: string, userId: string, role: string) =>
    request<Record<string, any>>(`/groups/${encodeURIComponent(groupName)}/members/${userId}/role`, {
      method: "PATCH",
      body: JSON.stringify({ role }),
    }),
  removeMember: (groupName: string, userId: string, memberName: string) =>
    request<Record<string, any>>(`/groups/${encodeURIComponent(groupName)}/members/${userId}`, {
      method: "DELETE",
      body: JSON.stringify({ memberName }),
    }),
  activity: (groupName: string) => request<any[]>(`/groups/${encodeURIComponent(groupName)}/activity`),
  recurring: (groupName: string) => request<any[]>(`/groups/${encodeURIComponent(groupName)}/recurring`),
  createRecurring: (groupName: string, input: Record<string, any>) =>
    request<Record<string, any>>(`/groups/${encodeURIComponent(groupName)}/recurring`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  toggleRecurring: (groupName: string, id: string, paused: boolean) =>
    request<any>(`/groups/${encodeURIComponent(groupName)}/recurring/${id}/toggle`, {
      method: "POST",
      body: JSON.stringify({ paused }),
    }),
  generateRecurring: (groupName: string, id: string) =>
    request<any>(`/groups/${encodeURIComponent(groupName)}/recurring/${id}/generate`, { method: "POST" }),
  settlements: (groupName: string) => request<any[]>(`/groups/${encodeURIComponent(groupName)}/settlements`),
  report: (groupName: string, from?: string, to?: string) =>
    request<any>(
      `/groups/${encodeURIComponent(groupName)}/reports?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`
    ),
  notifications: () => request<any[]>("/notifications"),
  readNotification: (id: string) => request<any>(`/notifications/${id}/read`, { method: "POST" }),
  receipts: (groupName: string) => request<any[]>(`/groups/${encodeURIComponent(groupName)}/receipts`),
  uploadReceipt: (input: {
    groupName: string;
    filename: string;
    mimeType: string;
    contentBase64: string;
    provider?: string;
  }) => request<any>("/receipts", { method: "POST", body: JSON.stringify(input) }),
  confirmReceipt: (groupName: string, id: string, input: Record<string, any>) =>
    request<any>(`/groups/${encodeURIComponent(groupName)}/receipts/${id}/confirm`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  deleteReceipt: (groupName: string, id: string) =>
    request<any>(`/groups/${encodeURIComponent(groupName)}/receipts/${id}`, { method: "DELETE" }),
};
