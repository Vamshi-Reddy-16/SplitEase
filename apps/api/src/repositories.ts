import type {
  CreateExpenseInput,
  CreateGroupInput,
  CreatePreciseExpenseInput,
  Expense,
  Group,
  PreciseExpense,
} from "@splitease/contracts";
import mongoose, { Schema } from "mongoose";

export interface Repositories {
  reset?(): void;
  groups: {
    list(): Promise<Group[]>;
    findByName(name: string): Promise<Group | null>;
    create(input: CreateGroupInput): Promise<Group>;
  };
  expenses: { list(groupName?: string): Promise<Expense[]>; create(input: CreateExpenseInput): Promise<Expense> };
  preciseExpenses: {
    list(groupName?: string): Promise<PreciseExpense[]>;
    findByIdempotencyKey(key: string): Promise<PreciseExpense | null>;
    reverse(id: string): Promise<PreciseExpense | null>;
    create(
      input: CreatePreciseExpenseInput,
      allocations: { member: string; amountMinor: string }[]
    ): Promise<PreciseExpense>;
  };
}

const now = () => new Date().toISOString();
export class MemoryRepositories implements Repositories {
  private groupsData: Group[] = [];
  private expensesData: Expense[] = [];
  constructor(seed = false) {
    if (seed) {
      const createdAt = now();
      this.groupsData.push({ id: "demo-group", name: "Weekend in Goa", members: ["Asha", "Ben", "Chen"], createdAt });
      this.expensesData.push({
        id: "demo-expense",
        groupName: "Weekend in Goa",
        description: "Hotel",
        amount: 90,
        payer: "Asha",
        splitAmong: ["Asha", "Ben", "Chen"],
        createdAt,
      });
    }
  }
  reset() {
    this.groupsData = [];
    this.expensesData = [];
    this.preciseExpensesData = [];
  }
  groups = {
    list: async () => [...this.groupsData],
    findByName: async (name: string) => this.groupsData.find((group) => group.name === name) ?? null,
    create: async (input: CreateGroupInput) => {
      if (this.groupsData.some((group) => group.name === input.name))
        throw Object.assign(new Error("Group name already exists."), { code: "GROUP_EXISTS" });
      const group = { id: crypto.randomUUID(), ...input, createdAt: now() };
      this.groupsData.push(group);
      return group;
    },
  };
  expenses = {
    list: async (groupName?: string) =>
      this.expensesData.filter((expense) => !groupName || expense.groupName === groupName),
    create: async (input: CreateExpenseInput) => {
      const expense = { id: crypto.randomUUID(), ...input, createdAt: now() };
      this.expensesData.push(expense);
      return expense;
    },
  };
  private preciseExpensesData: PreciseExpense[] = [];
  private preciseIdempotency = new Map<string, PreciseExpense>();
  preciseExpenses = {
    list: async (groupName?: string) =>
      this.preciseExpensesData.filter((expense) => !groupName || expense.groupName === groupName),
    findByIdempotencyKey: async (key: string) => this.preciseIdempotency.get(key) ?? null,
    reverse: async (id: string) => {
      const expense = this.preciseExpensesData.find((item) => item.id === id);
      if (!expense || expense.reversedAt) return expense ?? null;
      expense.reversedAt = now();
      return expense;
    },
    create: async (input: CreatePreciseExpenseInput, allocations: { member: string; amountMinor: string }[]) => {
      const expense: PreciseExpense = {
        id: crypto.randomUUID(),
        groupName: input.groupName,
        description: input.description,
        amountMinor: input.amountMinor,
        currency: input.currency,
        payer: input.payer,
        strategy: input.strategy,
        allocations,
        createdAt: now(),
      };
      this.preciseExpensesData.push(expense);
      if (input.idempotencyKey) this.preciseIdempotency.set(input.idempotencyKey, expense);
      return expense;
    },
  };
}

const groupModel =
  mongoose.models.GroupV1 ||
  mongoose.model<any>(
    "GroupV1",
    new Schema(
      { name: { type: String, required: true, unique: true }, members: { type: [String], required: true } },
      { timestamps: true, collection: "groups" }
    )
  );
const expenseModel =
  mongoose.models.ExpenseV1 ||
  mongoose.model<any>(
    "ExpenseV1",
    new Schema(
      { groupName: String, description: String, amount: Number, payer: String, splitAmong: [String] },
      { timestamps: true, collection: "expenses" }
    )
  );
const preciseExpenseModel =
  mongoose.models.PreciseExpenseV1 ||
  mongoose.model<any>(
    "PreciseExpenseV1",
    new Schema(
      {
        groupName: String,
        description: String,
        amountMinor: { type: String, required: true },
        currency: { type: String, required: true },
        payer: String,
        strategy: String,
        allocations: [{ member: String, amountMinor: String }],
        idempotencyKey: { type: String, index: true, sparse: true, unique: true },
        reversedAt: Date,
      },
      { timestamps: true, collection: "precise_expenses" }
    )
  );
const map = (value: any) => ({
  id: String(value._id),
  ...value.toObject(),
  createdAt: new Date(value.createdAt).toISOString(),
});
export const mongoRepositories: Repositories = {
  groups: {
    list: async () => (await groupModel.find().sort({ createdAt: -1 })).map(map),
    findByName: async (name) => {
      const value = await groupModel.findOne({ name } as any);
      return value ? map(value) : null;
    },
    create: async (input) => map(await groupModel.create(input)),
  },
  expenses: {
    list: async (groupName) =>
      (await expenseModel.find((groupName ? { groupName } : {}) as any).sort({ createdAt: 1 })).map(map),
    create: async (input) => map(await expenseModel.create(input)),
  },
  preciseExpenses: {
    list: async (groupName) =>
      (await preciseExpenseModel.find((groupName ? { groupName } : {}) as any).sort({ createdAt: 1 })).map(map),
    findByIdempotencyKey: async (key) => {
      const value = await preciseExpenseModel.findOne({ idempotencyKey: key } as any);
      return value ? map(value) : null;
    },
    reverse: async (id) => {
      const value = await (preciseExpenseModel as any).findByIdAndUpdate(id, { reversedAt: new Date() }, { new: true });
      return value ? map(value) : null;
    },
    create: async (input, allocations) => map(await preciseExpenseModel.create({ ...input, allocations })),
  },
};
