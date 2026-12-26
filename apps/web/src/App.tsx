import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NavLink, Route, Routes, useNavigate, useParams } from "react-router-dom";
import {
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  CircleDollarSign,
  FileScan,
  FileText,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  Repeat2,
  Search,
  Sun,
  Settings,
  Users,
  X,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  createExpenseSchema,
  createGroupSchema,
  type CreateExpenseInput,
  type CreateGroupInput,
  type Group,
} from "@splitease/contracts";
import { api } from "./api";

const money = (value: number) =>
  `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function Shell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [dark, setDark] = useState(localStorage.getItem("splitease-theme") === "dark");
  const logout = useMutation({
    mutationFn: api.auth.logout,
    onSuccess: () => window.location.reload(),
  });
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("splitease-theme", dark ? "dark" : "light");
  }, [dark]);
  return (
    <div className="shell">
      <aside className={open ? "sidebar open" : "sidebar"}>
        <div className="brand">
          <span className="brand-mark">S</span>
          <span>
            Split<span>Ease</span>
            <small>SHARED FINANCES</small>
          </span>
        </div>
        <nav>
          <NavLink to="/" onClick={() => setOpen(false)}>
            <LayoutDashboard size={18} />
            Overview
          </NavLink>
          <NavLink to="/groups" onClick={() => setOpen(false)}>
            <Users size={18} />
            Groups
          </NavLink>
          <NavLink to="/expenses" onClick={() => setOpen(false)}>
            <CircleDollarSign size={18} />
            Expenses
          </NavLink>
          <NavLink to="/balances" onClick={() => setOpen(false)}>
            <BarChart3 size={18} />
            Balances
          </NavLink>
          <NavLink to="/analytics" onClick={() => setOpen(false)}>
            <BarChart3 size={18} />
            Analytics
          </NavLink>
          <NavLink to="/assistant" onClick={() => setOpen(false)}>
            <CircleDollarSign size={18} />
            Assistant
          </NavLink>
          <NavLink to="/receipts" onClick={() => setOpen(false)}>
            <FileScan size={18} />
            Receipt studio
          </NavLink>
          <NavLink to="/recurring" onClick={() => setOpen(false)}>
            <Repeat2 size={18} />
            Recurring
          </NavLink>
          <NavLink to="/activity" onClick={() => setOpen(false)}>
            <FileText size={18} />
            Activity
          </NavLink>
          <NavLink to="/notifications" onClick={() => setOpen(false)}>
            <Bell size={18} />
            Notifications
          </NavLink>
          <NavLink to="/reports" onClick={() => setOpen(false)}>
            <FileText size={18} />
            Reports
          </NavLink>
          <NavLink to="/settings" onClick={() => setOpen(false)}>
            <Settings size={18} />
            Settings
          </NavLink>
        </nav>
        <div className="sidebar-foot">
          <span className="status-dot" /> Demo-safe workspace
          {import.meta.env.VITE_AUTH_REQUIRED !== "0" && (
            <button className="text-link" onClick={() => logout.mutate()} disabled={logout.isPending}>
              {logout.isPending ? "Signing out…" : "Sign out"}
            </button>
          )}
        </div>
      </aside>
      {open && <button className="scrim" aria-label="Close navigation" onClick={() => setOpen(false)} />}
      <main className="main">
        <header>
          <button className="icon-button mobile-only" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Menu size={20} />
          </button>
          <div>
            <span className="kicker">WORKSPACE / SPLITEASE</span>
            <h1>Make shared spending feel simple.</h1>
          </div>
          <div className="header-actions">
            <button className="icon-button" onClick={() => setDark(!dark)} aria-label="Toggle theme">
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <NavLink className="primary-button" to="/expenses">
              <Plus size={17} /> Add expense
            </NavLink>
          </div>
        </header>
        <div className="page">{children}</div>
      </main>
    </div>
  );
}
function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="empty error">
      <strong>We couldn’t load this workspace.</strong>
      <span>{message}</span>
      <button className="secondary-button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
function Loading() {
  return (
    <div className="loading-grid">
      <div />
      <div />
      <div />
    </div>
  );
}
function AuthGate({ children }: { children: React.ReactNode }) {
  const required = import.meta.env.VITE_AUTH_REQUIRED !== "0";
  const query = useQuery({ queryKey: ["auth", "me"], queryFn: api.auth.me, enabled: required, retry: false });
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: () =>
      mode === "login" ? api.auth.login(email, password) : api.auth.register(email, displayName, password),
    onSuccess: (user) => client.setQueryData(["auth", "me"], user),
  });
  if (!required) return <>{children}</>;
  if (query.isLoading) return <Loading />;
  if (query.data) return <>{children}</>;
  return (
    <main className="main auth-page">
      <section className="panel auth-panel">
        <span className="eyebrow">SPLITEASE / PRIVATE WORKSPACE</span>
        <h2>{mode === "login" ? "Welcome back." : "Create your workspace."}</h2>
        <p>Use a secure account to keep shared financial records private.</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate();
          }}
        >
          {mode === "register" && (
            <label>
              Display name
              <input
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                minLength={2}
              />
            </label>
          )}
          <label>
            Email
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={12}
            />
          </label>
          <button className="primary-button" disabled={mutation.isPending}>
            {mutation.isPending ? "Working…" : mode === "login" ? "Sign in" : "Register"}
          </button>
          {mutation.isError && <em>{mutation.error.message}</em>}
        </form>
        <button
          className="text-link"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            mutation.reset();
          }}
        >
          {mode === "login" ? "Need an account? Register" : "Already registered? Sign in"}
        </button>
      </section>
    </main>
  );
}
function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{hint}</small>
    </article>
  );
}
function Dashboard() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const [selected, setSelected] = useState("");
  const group = selected || groups.data?.[0]?.name || "";
  const summary = useQuery({
    queryKey: ["summary", group],
    queryFn: () => api.summary(group),
    enabled: Boolean(group),
  });
  if (groups.isLoading) return <Loading />;
  if (groups.isError) return <ErrorState message={groups.error.message} retry={() => groups.refetch()} />;
  const data = summary.data;
  const total = data?.totalSpending || 0;
  return (
    <>
      <section className="hero">
        <div>
          <span className="eyebrow">A CLEARER WAY TO SPLIT</span>
          <h2>Your money, in balance.</h2>
          <p>See recorded spending, shared balances, and the next fair move in one calm view.</p>
        </div>
        <div className="select-wrap">
          <label htmlFor="group-select">Active group</label>
          <select id="group-select" value={group} onChange={(e) => setSelected(e.target.value)}>
            {groups.data?.length ? (
              groups.data.map((item) => <option key={item.id}>{item.name}</option>)
            ) : (
              <option>No groups yet</option>
            )}
          </select>
          <ChevronDown size={16} />
        </div>
      </section>
      {!groups.data?.length ? (
        <EmptyDashboard />
      ) : (
        <>
          <div className="metrics">
            <Metric label="Group spending" value={money(total)} hint="Recorded expenses in this group" />
            <Metric label="Members" value={String(data?.group.members.length || 0)} hint="Named participants" />
            <Metric label="Expenses" value={String(data?.expenses.length || 0)} hint="Recorded transactions" />
            <Metric
              label="To settle"
              value={money(data?.settlements.reduce((sum, item) => sum + item.amount, 0) || 0)}
              hint="Suggested transfers"
            />
          </div>
          <div className="content-grid">
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">RECENT ACTIVITY</span>
                  <h3>Recorded expenses</h3>
                </div>
                <NavLink to="/expenses" className="text-link">
                  View all
                </NavLink>
              </div>
              {data?.expenses.length ? (
                <div className="expense-list">
                  {data.expenses
                    .slice(-5)
                    .reverse()
                    .map((expense) => (
                      <div className="expense-row" key={expense.id}>
                        <span className="avatar">{expense.payer[0]}</span>
                        <div>
                          <strong>{expense.description}</strong>
                          <small>
                            Paid by {expense.payer} · split {expense.splitAmong.length} ways
                          </small>
                        </div>
                        <b>{money(expense.amount)}</b>
                      </div>
                    ))}
                </div>
              ) : (
                <div className="empty">No expenses recorded yet.</div>
              )}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">SETTLEMENT PLAN</span>
                  <h3>Who pays whom</h3>
                </div>
                <NavLink to="/balances" className="text-link">
                  Details
                </NavLink>
              </div>
              {data?.settlements.length ? (
                data.settlements.map((item, index) => (
                  <div className="settlement" key={index}>
                    <span>{item.from}</span>
                    <span className="arrow">→</span>
                    <span>{item.to}</span>
                    <b>{money(item.amount)}</b>
                  </div>
                ))
              ) : (
                <div className="empty">
                  <Check size={18} />
                  Everyone is settled up.
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
function EmptyDashboard() {
  return (
    <section className="empty large">
      <Users size={26} />
      <h3>Create your first group</h3>
      <p>Set up a group with named members, then log shared expenses from there.</p>
      <NavLink to="/groups" className="primary-button">
        Create group
      </NavLink>
    </section>
  );
}
function Groups() {
  const query = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.createGroup,
    onSuccess: () => client.invalidateQueries({ queryKey: ["groups"] }),
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateGroupInput>({ resolver: zodResolver(createGroupSchema), defaultValues: { members: [] } });
  const submit = (value: CreateGroupInput) =>
    mutation.mutate(value, { onSuccess: () => reset({ name: "", members: [] }) });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">GROUPS</span>
          <h2>Your shared spaces.</h2>
        </div>
      </div>
      <div className="two-col">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>New group</h3>
              <p>Add names exactly as they appear in your shared notes.</p>
            </div>
          </div>
          <form onSubmit={handleSubmit(submit)}>
            <label>
              Group name
              <input {...register("name")} placeholder="e.g. Goa weekend" />
              {errors.name && <em>{errors.name.message}</em>}
            </label>
            <label>
              Members
              <input
                placeholder="Asha, Ben, Chen"
                onChange={(e) => {
                  const members = e.target.value
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean);
                  void register("members").onChange({ target: { name: "members", value: members } });
                }}
              />
              {errors.members && <em>{errors.members.message}</em>}
            </label>
            <button className="primary-button" disabled={mutation.isPending}>
              {mutation.isPending ? "Creating…" : "Create group"}
            </button>
            {mutation.isError && <em>{mutation.error.message}</em>}
          </form>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">SAVED GROUPS</span>
              <h3>{query.data?.length || 0} active groups</h3>
            </div>
          </div>
          {query.isLoading ? (
            <Loading />
          ) : query.data?.length ? (
            <div className="group-list">
              {query.data.map((group) => (
                <NavLink className="group-card" to={`/groups/${encodeURIComponent(group.name)}`} key={group.id}>
                  <span className="group-icon">
                    <Users size={18} />
                  </span>
                  <span>
                    <strong>{group.name}</strong>
                    <small>{group.members.length} members</small>
                  </span>
                  <ChevronDown size={17} />
                </NavLink>
              ))}
            </div>
          ) : (
            <div className="empty">Your created groups will appear here.</div>
          )}
        </section>
      </div>
    </>
  );
}
function GroupDetails() {
  const { name = "" } = useParams();
  const summary = useQuery({ queryKey: ["summary", name], queryFn: () => api.summary(name) });
  const members = useQuery({ queryKey: ["members", name], queryFn: () => api.members(name), enabled: Boolean(name) });
  const invite = useMutation({ mutationFn: () => api.invite(name) });
  const client = useQueryClient();
  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: string }) => api.changeRole(name, userId, role),
    onSuccess: () => client.invalidateQueries({ queryKey: ["members", name] }),
  });
  const removeMutation = useMutation({
    mutationFn: ({ userId, memberName }: { userId: string; memberName: string }) =>
      api.removeMember(name, userId, memberName),
    onSuccess: () => client.invalidateQueries({ queryKey: ["members", name] }),
  });
  if (summary.isLoading) return <Loading />;
  if (summary.isError) return <ErrorState message={summary.error.message} retry={() => summary.refetch()} />;
  const data = summary.data!;
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">GROUP DETAIL</span>
          <h2>{data.group.name}</h2>
          <p>{data.group.members.join(" · ")}</p>
        </div>
        <NavLink className="primary-button" to="/expenses">
          <Plus size={17} /> Add expense
        </NavLink>
      </div>
      <div className="metrics">
        <Metric label="Total recorded" value={money(data.totalSpending)} hint={`${data.expenses.length} expenses`} />
        <Metric label="Members" value={String(data.group.members.length)} hint="Equal split available" />
        <Metric
          label="Outstanding"
          value={money(data.settlements.reduce((sum, item) => sum + item.amount, 0))}
          hint="Suggested transfers"
        />
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">BALANCES</span>
            <h3>Member balances</h3>
          </div>
        </div>
        <div className="balance-table">
          {Object.entries(data.balances).map(([member, balance]) => (
            <div key={member}>
              <strong>{member}</strong>
              <span>Paid {money(balance.paid)}</span>
              <span>Share {money(balance.share)}</span>
              <b className={balance.net >= 0 ? "positive" : "negative"}>
                {balance.net >= 0 ? "Gets back " : "Owes "}
                {money(Math.abs(balance.net))}
              </b>
            </div>
          ))}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">MEMBERS</span>
            <h3>Access and roles</h3>
          </div>
          <button className="secondary-button" onClick={() => invite.mutate()} disabled={invite.isPending}>
            {invite.isPending ? "Creating link…" : "Create invite link"}
          </button>
        </div>
        {invite.data && (
          <div className="split-preview">
            Invite link token: <code>{invite.data.inviteToken}</code>
            <br />
            <small>Share privately; expires {new Date(invite.data.expiresAt).toLocaleDateString()}.</small>
          </div>
        )}
        {members.data?.memberships.map((member) => (
          <div className="expense-row" key={member.id}>
            <div>
              <strong>{member.displayName}</strong>
              <small>{member.role}</small>
            </div>
            <select
              value={member.role}
              onChange={(event) => roleMutation.mutate({ userId: member.userId, role: event.target.value })}
              disabled={member.role === "owner"}
            >
              <option value="member">Member</option>
              <option value="administrator">Administrator</option>
            </select>
            <button
              className="text-link"
              onClick={() => removeMutation.mutate({ userId: member.userId, memberName: member.displayName })}
              disabled={member.role === "owner"}
            >
              Remove
            </button>
          </div>
        ))}
      </section>
    </>
  );
}
function Expenses() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const [groupName, setGroupName] = useState("");
  const [search, setSearch] = useState("");
  const [strategy, setStrategy] = useState<"equal" | "exact" | "percentage" | "weighted">("equal");
  const [allocationValues, setAllocationValues] = useState("");
  const group = groups.data?.find((item) => item.name === groupName) || groups.data?.[0];
  const expenses = useQuery({
    queryKey: ["expenses", group?.name],
    queryFn: () => api.expenses(group?.name),
    enabled: Boolean(group),
  });
  const client = useQueryClient();
  const mutation = useMutation({
    mutationFn: api.createExpense,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["expenses"] });
      client.invalidateQueries({ queryKey: ["summary"] });
      reset();
    },
  });
  const preciseMutation = useMutation({
    mutationFn: api.createPreciseExpense,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["expenses"] });
      client.invalidateQueries({ queryKey: ["summary"] });
      reset();
      setAllocationValues("");
      setStrategy("equal");
    },
  });
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<CreateExpenseInput>({
    resolver: zodResolver(createExpenseSchema) as any,
    defaultValues: { splitAmong: [] },
  });
  const selected = watch("splitAmong") || [];
  const filteredExpenses = expenses.data
    ?.slice()
    .reverse()
    .filter((expense) => `${expense.description} ${expense.payer}`.toLowerCase().includes(search.toLowerCase()));
  const submitExpense = (value: CreateExpenseInput) => {
    if (strategy === "equal") return mutation.mutate({ ...value, groupName: group!.name });
    const values = allocationValues.split(",").map((item) => item.trim());
    if (values.length !== selected.length || values.some((item) => !/^\d+(\.\d+)?$/.test(item))) return;
    const minor = (amount: string) => {
      const [whole, fraction = ""] = amount.split(".");
      return `${BigInt(whole!) * 100n + BigInt((fraction + "00").slice(0, 2))}`;
    };
    const mapped: Record<string, string> = Object.fromEntries(
      selected.map((member, index) => [member, values[index]!])
    ) as Record<string, string>;
    preciseMutation.mutate({
      groupName: group!.name,
      description: value.description,
      amountMinor: minor(String(value.amount)),
      currency: "INR",
      payer: value.payer,
      splitAmong: selected,
      strategy,
      ...(strategy === "exact"
        ? { exactAmounts: Object.fromEntries(Object.entries(mapped).map(([key, item]) => [key, minor(item)])) }
        : {}),
      ...(strategy === "percentage" ? { percentages: mapped } : {}),
      ...(strategy === "weighted" ? { weights: mapped } : {}),
    });
  };
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">EXPENSES</span>
          <h2>Every shared payment, recorded.</h2>
        </div>
      </div>
      <div className="two-col">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h3>Add expense</h3>
              <p>Choose a deterministic split; every paise is reconciled by the API.</p>
            </div>
          </div>
          {group ? (
            <form onSubmit={handleSubmit(submitExpense)}>
              <label>
                Group
                <select value={group.name} onChange={(e) => setGroupName(e.target.value)}>
                  {groups.data?.map((item) => (
                    <option key={item.id}>{item.name}</option>
                  ))}
                </select>
              </label>
              <input type="hidden" {...register("groupName")} value={group.name} />
              <label>
                Description
                <input {...register("description")} placeholder="Hotel booking" />
                {errors.description && <em>{errors.description.message}</em>}
              </label>
              <label>
                Amount (INR)
                <input type="number" step="0.01" {...register("amount")} placeholder="0.00" />
                {errors.amount && <em>{errors.amount.message}</em>}
              </label>
              <label>
                Split strategy
                <select value={strategy} onChange={(event) => setStrategy(event.target.value as typeof strategy)}>
                  <option value="equal">Equal</option>
                  <option value="exact">Exact amounts</option>
                  <option value="percentage">Percentages</option>
                  <option value="weighted">Weighted shares</option>
                </select>
              </label>
              <label>
                Payer
                <select {...register("payer")}>
                  <option value="">Choose payer</option>
                  {group.members.map((member) => (
                    <option key={member}>{member}</option>
                  ))}
                </select>
              </label>
              <fieldset>
                <legend>Split between</legend>
                {group.members.map((member) => (
                  <label className="check" key={member}>
                    <input type="checkbox" value={member} {...register("splitAmong")} />
                    <span>{member}</span>
                  </label>
                ))}
              </fieldset>
              {strategy !== "equal" && (
                <label>
                  {strategy === "exact" ? "Amounts (INR)" : strategy === "percentage" ? "Percentages" : "Weights"} — one
                  per selected member
                  <input
                    value={allocationValues}
                    onChange={(event) => setAllocationValues(event.target.value)}
                    placeholder="e.g. 25, 25, 50"
                  />
                </label>
              )}
              <div className="split-preview">
                {selected.length && watch("amount")
                  ? `${money(Number(watch("amount")) / selected.length)} each`
                  : "Select members to preview the equal split."}
              </div>
              <button className="primary-button" disabled={mutation.isPending || preciseMutation.isPending}>
                {mutation.isPending || preciseMutation.isPending ? "Saving…" : "Save expense"}
              </button>
              {mutation.isError && <em>{mutation.error.message}</em>}
              {preciseMutation.isError && <em>{preciseMutation.error.message}</em>}
            </form>
          ) : (
            <div className="empty">Create a group before recording an expense.</div>
          )}
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">ACTIVITY</span>
              <h3>Expense history</h3>
            </div>
            <div className="search-box">
              <Search size={16} />
              <input
                aria-label="Search expenses"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search"
              />
            </div>
          </div>
          {expenses.isLoading ? (
            <Loading />
          ) : filteredExpenses?.length ? (
            <div className="expense-list">
              {filteredExpenses.map((expense) => (
                <div className="expense-row" key={expense.id}>
                  <span className="avatar">{expense.payer[0]}</span>
                  <div>
                    <strong>{expense.description}</strong>
                    <small>
                      {expense.payer} · {expense.splitAmong.join(", ")}
                    </small>
                  </div>
                  <b>{money(expense.amount)}</b>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty">No expenses for this group yet.</div>
          )}
        </section>
      </div>
    </>
  );
}
function SimpleBalances() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const group = groups.data?.[0];
  const summary = useQuery({
    queryKey: ["summary", group?.name],
    queryFn: () => api.summary(group!.name),
    enabled: Boolean(group),
  });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">BALANCES</span>
          <h2>Clear the next move.</h2>
        </div>
      </div>
      {summary.data ? (
        <section className="panel">
          <div className="balance-table">
            {Object.entries(summary.data.balances).map(([member, balance]) => (
              <div key={member}>
                <strong>{member}</strong>
                <span>Paid {money(balance.paid)}</span>
                <span>Share {money(balance.share)}</span>
                <b className={balance.net >= 0 ? "positive" : "negative"}>
                  {balance.net >= 0 ? "Gets back " : "Owes "}
                  {money(Math.abs(balance.net))}
                </b>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <EmptyDashboard />
      )}
    </>
  );
}
function Analytics() {
  const query = useQuery({ queryKey: ["ml-evaluation"], queryFn: api.mlEvaluation });
  const [description, setDescription] = useState("");
  const classify = useMutation({ mutationFn: () => api.classifyDescriptions([description]) });
  if (query.isLoading) return <Loading />;
  if (query.isError) return <ErrorState message={query.error.message} retry={() => query.refetch()} />;
  const data = query.data!;
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">OFFLINE EVALUATION</span>
          <h2>Spending intelligence.</h2>
          <p>Synthetic benchmark results only; these are not personal financial predictions.</p>
        </div>
      </div>
      <div className="metrics">
        <Metric
          label="Dataset"
          value={data.dataset_fingerprint.slice(0, 8)}
          hint="Fingerprint of generated synthetic data"
        />
        <Metric
          label="Classifier F1"
          value={data.classification.models.keyword_baseline.macro_f1.toFixed(2)}
          hint="Keyword baseline macro F1"
        />
        <Metric
          label="Forecast MAE"
          value={`${Math.round(data.forecasting.models.naive.mae_minor)} paise`}
          hint="Naive chronological baseline"
        />
        <Metric
          label="Anomalies"
          value={String(data.anomaly_detection.isolation_forest.flagged_count)}
          hint="Flagged for manual review"
        />
      </div>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">LIMITATIONS</span>
            <h3>How to read this</h3>
          </div>
        </div>
        <p>
          Models are reproducible offline baselines trained and evaluated on synthetic examples. They are not trained on
          SplitEase users, and no automated financial action is attached to a prediction.
        </p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">REVIEWABLE INFERENCE</span>
            <h3>Suggest a category</h3>
          </div>
        </div>
        <label>
          Description
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="shared market basket"
          />
        </label>
        <button
          className="primary-button"
          onClick={() => classify.mutate()}
          disabled={!description.trim() || classify.isPending}
        >
          {classify.isPending ? "Classifying…" : "Classify expense"}
        </button>
        {classify.data && (
          <div className="split-preview">
            Suggested category: <strong>{classify.data.predictions?.[0]}</strong>
            <br />
            <small>
              Model: {classify.data.model} · {classify.data.version}. Review before recording.
            </small>
          </div>
        )}
        {classify.isError && <em>{classify.error.message}</em>}
      </section>
    </>
  );
}
function Assistant() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const [message, setMessage] = useState("");
  const [groupName, setGroupName] = useState("");
  const [result, setResult] = useState<any>(null);
  const [conversationId, setConversationId] = useState<string>();
  const conversations = useQuery({ queryKey: ["conversations"], queryFn: api.conversations });
  const mutation = useMutation({
    mutationFn: () => api.assistant(groupName || groups.data?.[0]?.name || "", message, "draft", conversationId),
    onSuccess: (value) => {
      setResult(value);
      if (value.conversationId) setConversationId(value.conversationId);
      conversations.refetch();
    },
  });
  const confirm = useMutation({
    mutationFn: () => api.confirmAssistantDraft(groupName || groups.data?.[0]?.name || "", result.draft),
    onSuccess: () => setResult(null),
  });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">FIXTURE ASSISTANT</span>
          <h2>Ask about shared spending.</h2>
          <p>
            Read-only answers and drafts are grounded in authorized records. Mutations always require a separate
            confirmation step.
          </p>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <label>
            Conversation
            <select
              value={conversationId || ""}
              onChange={(event) => {
                setConversationId(event.target.value || undefined);
                setResult(null);
              }}
            >
              <option value="">New conversation</option>
              {conversations.data?.map((item: any) => (
                <option key={item.id} value={item.id}>
                  {item.groupName} · {new Date(item.updatedAt).toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          {conversationId && (
            <button
              className="secondary-button"
              onClick={async () => {
                await api.deleteConversation(conversationId);
                setConversationId(undefined);
                setResult(null);
                conversations.refetch();
              }}
            >
              Delete conversation
            </button>
          )}
        </div>
        <label>
          Group
          <select
            value={groupName || groups.data?.[0]?.name || ""}
            onChange={(event) => setGroupName(event.target.value)}
          >
            {groups.data?.map((group) => (
              <option key={group.id}>{group.name}</option>
            ))}
          </select>
        </label>
        <label>
          Question or draft request
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="How much have we spent? or Asha paid 1,200 rupees for Ben"
            rows={4}
          />
        </label>
        <button
          className="primary-button"
          disabled={mutation.isPending || !message.trim()}
          onClick={() => mutation.mutate(undefined, { onSuccess: setResult })}
        >
          {mutation.isPending ? "Thinking…" : "Ask assistant"}
        </button>
        {mutation.isError && <em>{mutation.error.message}</em>}
        {result && (
          <div className="split-preview">
            <strong>{result.answer || result.draft?.status}</strong>
            <br />
            {result.draft?.questions?.join(" ") || "Fixture mode · backend-authorized response"}
            {result.draft?.status === "draft" && (
              <button className="primary-button" onClick={() => confirm.mutate()} disabled={confirm.isPending}>
                {confirm.isPending ? "Creating…" : "Confirm expense draft"}
              </button>
            )}
          </div>
        )}
        {conversationId &&
          conversations.data
            ?.find((item: any) => item.id === conversationId)
            ?.messages?.map((item: any, index: number) => (
              <div className="expense-row" key={`${item.createdAt}-${index}`}>
                <strong>{item.role === "user" ? "You" : "Assistant"}</strong>
                <span>{item.content}</span>
              </div>
            ))}
      </section>
    </>
  );
}
function ReceiptStudio() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const [groupName, setGroupName] = useState("");
  const [result, setResult] = useState<any>(null);
  const [extraction, setExtraction] = useState<any>(null);
  const [payer, setPayer] = useState("");
  const [participants, setParticipants] = useState<string[]>([]);
  const upload = useMutation({ mutationFn: api.uploadReceipt, onSuccess: setResult });
  const group = groupName || groups.data?.[0]?.name || "";
  const selectedGroup = groups.data?.find((item) => item.name === group);
  const confirm = useMutation({
    mutationFn: () =>
      api.confirmReceipt(group, result.record.id, {
        extraction,
        payer,
        participants,
        idempotencyKey: `receipt-${result.record.id}`,
      }),
  });
  useEffect(() => {
    if (!result?.extraction) return;
    setExtraction(result.extraction);
    setPayer(selectedGroup?.members?.[0] || "");
    setParticipants(selectedGroup?.members || []);
  }, [result, selectedGroup]);
  const onFile = (file: File) => {
    if (!file.type || !["image/jpeg", "image/png", "application/pdf"].includes(file.type)) return;
    const reader = new FileReader();
    reader.onload = () => {
      const encoded = String(reader.result).split(",")[1] || "";
      upload.mutate({
        groupName: group,
        filename: file.name,
        mimeType: file.type,
        contentBase64: encoded,
        provider: "fixture",
      });
    };
    reader.readAsDataURL(file);
  };
  const updateItem = (index: number, field: string, value: string) =>
    setExtraction((current: any) => ({
      ...current,
      line_items: current.line_items.map((item: any, itemIndex: number) =>
        itemIndex === index ? { ...item, [field]: field === "amount_minor" ? Number(value || 0) : value } : item
      ),
    }));
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">RECEIPT INTELLIGENCE</span>
          <h2>Receipt studio</h2>
          <p>Upload privately, review extraction, then decide what becomes a financial record.</p>
        </div>
      </div>
      <section className="panel">
        <label>
          Group
          <select value={group} onChange={(event) => setGroupName(event.target.value)}>
            {groups.data?.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="upload-zone">
          Receipt image or PDF
          <input
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            onChange={(event) => event.target.files?.[0] && onFile(event.target.files[0])}
          />
        </label>
        {upload.isPending && <Loading />}
        {upload.isError && <ErrorState message={upload.error.message} retry={() => undefined} />}
        {result && (
          <div className="split-preview receipt-review">
            <strong>Review before creating an expense</strong>
            <label>
              Merchant
              <input
                value={extraction?.merchant || ""}
                onChange={(e) => setExtraction({ ...extraction, merchant: e.target.value })}
              />
            </label>
            <label>
              Date
              <input
                value={extraction?.receipt_date || ""}
                onChange={(e) => setExtraction({ ...extraction, receipt_date: e.target.value })}
              />
            </label>
            <label>
              Currency
              <input
                value={extraction?.currency || "INR"}
                maxLength={3}
                onChange={(e) => setExtraction({ ...extraction, currency: e.target.value.toUpperCase() })}
              />
            </label>
            <label>
              Subtotal (paise)
              <input
                type="number"
                value={extraction?.subtotal_minor ?? 0}
                onChange={(e) => setExtraction({ ...extraction, subtotal_minor: Number(e.target.value) })}
              />
            </label>
            <label>
              Discount (paise)
              <input
                type="number"
                value={extraction?.discount_minor ?? 0}
                onChange={(e) => setExtraction({ ...extraction, discount_minor: Number(e.target.value) })}
              />
            </label>
            <label>
              Tax (paise)
              <input
                type="number"
                value={extraction?.tax_minor ?? 0}
                onChange={(e) => setExtraction({ ...extraction, tax_minor: Number(e.target.value) })}
              />
            </label>
            <label>
              Total (paise)
              <input
                type="number"
                value={extraction?.total_minor ?? 0}
                onChange={(e) => setExtraction({ ...extraction, total_minor: Number(e.target.value) })}
              />
            </label>
            <h4>Line items</h4>
            {(extraction?.line_items || []).map((item: any, index: number) => (
              <div className="expense-row" key={`${item.description}-${index}`}>
                <input value={item.description} onChange={(e) => updateItem(index, "description", e.target.value)} />
                <input
                  type="number"
                  value={item.amount_minor}
                  onChange={(e) => updateItem(index, "amount_minor", e.target.value)}
                />
              </div>
            ))}
            <label>
              Payer
              <select value={payer} onChange={(e) => setPayer(e.target.value)}>
                {selectedGroup?.members.map((member) => (
                  <option key={member}>{member}</option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Participants</legend>
              {selectedGroup?.members.map((member) => (
                <label key={member}>
                  <input
                    type="checkbox"
                    checked={participants.includes(member)}
                    onChange={(e) =>
                      setParticipants(
                        e.target.checked ? [...participants, member] : participants.filter((item) => item !== member)
                      )
                    }
                  />{" "}
                  {member}
                </label>
              ))}
            </fieldset>
            <small>
              Provider: {extraction?.provenance || "fixture"}. Confirmation is idempotent and creates equal paise
              allocations.
            </small>
            {confirm.isError && <em>{confirm.error.message}</em>}
            {confirm.data ? (
              <strong>Expense created from reviewed receipt.</strong>
            ) : (
              <button className="primary-button" onClick={() => confirm.mutate()} disabled={confirm.isPending}>
                {confirm.isPending ? "Confirming…" : "Confirm receipt expense"}
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
function Recurring() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const [groupName, setGroupName] = useState("");
  const group = groups.data?.find((item) => item.name === groupName) || groups.data?.[0];
  const query = useQuery({
    queryKey: ["recurring", group?.name],
    queryFn: () => api.recurring(group!.name),
    enabled: Boolean(group),
  });
  const [description, setDescription] = useState("");
  const [amountMinor, setAmountMinor] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api.createRecurring(group!.name, {
        description,
        amountMinor,
        currency: "INR",
        payer: group!.members[0],
        splitAmong: group!.members,
        cadence: "monthly",
      }),
    onSuccess: () => {
      setDescription("");
      setAmountMinor("");
      query.refetch();
    },
  });
  const toggle = useMutation({
    mutationFn: ({ id, paused }: { id: string; paused: boolean }) => api.toggleRecurring(group!.name, id, paused),
    onSuccess: () => query.refetch(),
  });
  const generate = useMutation({
    mutationFn: (id: string) => api.generateRecurring(group!.name, id),
    onSuccess: () => query.refetch(),
  });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">PLANNED EXPENSES</span>
          <h2>Recurring expenses</h2>
          <p>Generate bookkeeping occurrences when they are due; no payment is executed.</p>
        </div>
      </div>
      <section className="panel">
        <div className="form-grid">
          <label>
            Group
            <select value={group?.name || ""} onChange={(event) => setGroupName(event.target.value)}>
              {groups.data?.map((item) => (
                <option key={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label>
            Description
            <input value={description} onChange={(event) => setDescription(event.target.value)} />
          </label>
          <label>
            Amount (paise)
            <input inputMode="numeric" value={amountMinor} onChange={(event) => setAmountMinor(event.target.value)} />
          </label>
        </div>
        <button
          className="primary-button"
          onClick={() => create.mutate()}
          disabled={!group || !description || !amountMinor || create.isPending}
        >
          Create recurring expense
        </button>
      </section>
      <section className="panel">
        {query.data?.length ? (
          query.data.map((item: any) => (
            <div className="expense-row" key={item.id}>
              <div>
                <strong>{item.description}</strong>
                <small>
                  {item.amountMinor} paise · next {new Date(item.nextOccurrence).toLocaleDateString()}
                </small>
              </div>
              <span>{item.pausedAt ? "Paused" : "Active"}</span>
              <button
                className="secondary-button"
                onClick={() => toggle.mutate({ id: item.id, paused: !item.pausedAt })}
              >
                {item.pausedAt ? "Resume" : "Pause"}
              </button>
              <button className="text-link" onClick={() => generate.mutate(item.id)} disabled={Boolean(item.pausedAt)}>
                Generate
              </button>
            </div>
          ))
        ) : (
          <div className="empty">No recurring expenses configured.</div>
        )}
      </section>
    </>
  );
}
function Activity() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const group = groups.data?.[0];
  const query = useQuery({
    queryKey: ["activity", group?.name],
    queryFn: () => api.activity(group!.name),
    enabled: Boolean(group),
  });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">AUDIT TRAIL</span>
          <h2>Activity</h2>
          <p>Append-only group events and financial changes.</p>
        </div>
      </div>
      <section className="panel">
        {query.data?.length ? (
          query.data
            .slice()
            .reverse()
            .map((event: any) => (
              <div className="expense-row" key={event.id}>
                <div>
                  <strong>{event.message}</strong>
                  <small>
                    {event.type} · {new Date(event.createdAt).toLocaleString()}
                  </small>
                </div>
              </div>
            ))
        ) : (
          <div className="empty">No activity recorded yet.</div>
        )}
      </section>
    </>
  );
}
function Notifications() {
  const query = useQuery({ queryKey: ["notifications"], queryFn: api.notifications });
  const read = useMutation({ mutationFn: api.readNotification, onSuccess: () => query.refetch() });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">INBOX</span>
          <h2>Notifications</h2>
          <p>Updates about groups and recorded financial changes.</p>
        </div>
      </div>
      <section className="panel">
        {query.data?.length ? (
          query.data.map((item: any) => (
            <div className="expense-row" key={item.id}>
              <div>
                <strong>{item.message}</strong>
                <small>
                  {item.readAt ? "Read" : "Unread"} · {new Date(item.createdAt).toLocaleString()}
                </small>
              </div>
              {!item.readAt && (
                <button className="text-link" onClick={() => read.mutate(item.id)}>
                  Mark read
                </button>
              )}
            </div>
          ))
        ) : (
          <div className="empty">No notifications.</div>
        )}
      </section>
    </>
  );
}
function Reports() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: api.groups });
  const group = groups.data?.[0];
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const report = useQuery({
    queryKey: ["report", group?.name, from, to],
    queryFn: () => api.report(group!.name, from, to),
    enabled: Boolean(group),
  });
  const settlements = useQuery({
    queryKey: ["settlements", group?.name],
    queryFn: () => api.settlements(group!.name),
    enabled: Boolean(group),
  });
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">STATEMENTS</span>
          <h2>Reports and settlements</h2>
          <p>Download the authorized group expense statement or review bookkeeping settlements.</p>
        </div>
        {group && (
          <a
            className="primary-button"
            href={`/api/v1/groups/${encodeURIComponent(group.name)}/expenses.csv?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}`}
          >
            Export CSV
          </a>
        )}
      </div>
      <section className="panel report-controls">
        <label>
          From <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          To <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button className="secondary-button" onClick={() => window.print()}>
          Print statement
        </button>
      </section>
      <section className="panel">
        <h3>Member statement</h3>
        {report.data?.contributions &&
          Object.entries(report.data.contributions).map(([member, value]: any) => (
            <div className="expense-row" key={member}>
              <strong>{member}</strong>
              <span>
                Paid {value.paidMinor} paise · Allocated {value.allocatedMinor} paise · Net {value.netMinor} paise
              </span>
            </div>
          ))}
        <h3>Settlement history</h3>
        {report.data?.settlements?.length ? (
          report.data.settlements.map((item: any) => (
            <div className="expense-row" key={item.id}>
              <div>
                <strong>
                  {item.from} → {item.to}
                </strong>
                <small>
                  {item.amountMinor} {item.currency} · {item.status}
                </small>
              </div>
            </div>
          ))
        ) : (
          <div className="empty">No settlements recorded.</div>
        )}
      </section>
    </>
  );
}
function SettingsPage() {
  const me = useQuery({ queryKey: ["auth", "me"], queryFn: api.auth.me });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: api.auth.sessions });
  const [displayName, setDisplayName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const profile = useMutation({ mutationFn: () => api.auth.updateProfile(displayName), onSuccess: () => me.refetch() });
  const password = useMutation({
    mutationFn: () => api.auth.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword("");
      setNewPassword("");
      sessions.refetch();
    },
  });
  useEffect(() => {
    if (me.data) setDisplayName(me.data.displayName);
  }, [me.data]);
  return (
    <>
      <div className="page-title">
        <div>
          <span className="eyebrow">ACCOUNT</span>
          <h2>Profile and security</h2>
          <p>Manage your identity and active sessions.</p>
        </div>
      </div>
      <section className="panel">
        <h3>Profile</h3>
        <label>
          Display name
          <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
        </label>
        <button className="primary-button" onClick={() => profile.mutate()} disabled={profile.isPending}>
          Save profile
        </button>
      </section>
      <section className="panel">
        <h3>Change password</h3>
        <label>
          Current password
          <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
        </label>
        <label>
          New password
          <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
        </label>
        <button className="primary-button" onClick={() => password.mutate()} disabled={password.isPending}>
          Update password
        </button>
      </section>
      <section className="panel">
        <h3>Active sessions</h3>
        <button
          className="secondary-button"
          onClick={async () => {
            await api.auth.revokeOthers();
            sessions.refetch();
          }}
        >
          Revoke other sessions
        </button>
        {sessions.data?.sessions?.map((session: any) => (
          <div className="expense-row" key={session.id}>
            <span>
              {session.id === sessions.data?.currentSessionId ? "Current session" : "Other session"} · expires{" "}
              {new Date(session.expiresAt).toLocaleString()}
            </span>
            {session.id !== sessions.data?.currentSessionId && (
              <button
                className="text-link"
                onClick={async () => {
                  await api.auth.revokeSession(session.id);
                  sessions.refetch();
                }}
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </section>
    </>
  );
}
export default function App() {
  return (
    <AuthGate>
      <Shell>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/groups/:name" element={<GroupDetails />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/balances" element={<SimpleBalances />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/assistant" element={<Assistant />} />
          <Route path="/receipts" element={<ReceiptStudio />} />
          <Route path="/recurring" element={<Recurring />} />
          <Route path="/activity" element={<Activity />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Shell>
    </AuthGate>
  );
}
