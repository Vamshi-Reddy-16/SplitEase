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
    list(ownerId?: string): Promise<Group[]>;
    findByName(name: string, ownerId?: string): Promise<Group | null>;
    create(input: CreateGroupInput, ownerId?: string): Promise<Group>;
  };
  expenses: { list(groupName?: string): Promise<Expense[]>; create(input: CreateExpenseInput): Promise<Expense> };
  preciseExpenses: {
    list(groupName?: string): Promise<PreciseExpense[]>;
    findByIdempotencyKey(key: string, ownerId?: string, groupId?: string): Promise<PreciseExpense | null>;
    reverse(id: string): Promise<PreciseExpense | null>;
    create(
      input: CreatePreciseExpenseInput,
      allocations: { member: string; amountMinor: string }[],
      ownerId?: string,
      groupId?: string,
      requestHash?: string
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
    list: async (ownerId?: string) => this.groupsData.filter((group) => !ownerId || group.ownerId === ownerId),
    findByName: async (name: string, ownerId?: string) =>
      this.groupsData.find((group) => group.name === name && (!ownerId || group.ownerId === ownerId)) ?? null,
    create: async (input: CreateGroupInput, ownerId?: string) => {
      if (this.groupsData.some((group) => group.name === input.name))
        throw Object.assign(new Error("Group name already exists."), { code: "GROUP_EXISTS" });
      const group = { id: crypto.randomUUID(), ...input, ownerId, createdAt: now() };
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
    findByIdempotencyKey: async (key: string, ownerId?: string, groupId?: string) =>
      this.preciseIdempotency.get(`${ownerId || "legacy"}:${groupId || "legacy"}:${key}`) ?? null,
    reverse: async (id: string) => {
      const expense = this.preciseExpensesData.find((item) => item.id === id);
      if (!expense || expense.reversedAt) return expense ?? null;
      expense.reversedAt = now();
      return expense;
    },
    create: async (
      input: CreatePreciseExpenseInput,
      allocations: { member: string; amountMinor: string }[],
      ownerId?: string,
      groupId?: string,
      requestHash?: string
    ) => {
      const expense: PreciseExpense = {
        id: crypto.randomUUID(),
        ownerId,
        groupId,
        groupName: input.groupName,
        description: input.description,
        amountMinor: input.amountMinor,
        currency: input.currency,
        payer: input.payer,
        strategy: input.strategy,
        allocations,
        createdAt: now(),
      };
      (expense as any).requestHash = requestHash;
      this.preciseExpensesData.push(expense);
      if (input.idempotencyKey)
        this.preciseIdempotency.set(`${ownerId || "legacy"}:${groupId || "legacy"}:${input.idempotencyKey}`, expense);
      return expense;
    },
  };
}

const groupModel =
  mongoose.models.GroupV1 ||
  mongoose.model<any>(
    "GroupV1",
    new Schema(
      {
        name: { type: String, required: true, unique: true },
        members: { type: [String], required: true },
        ownerId: { type: String, index: true },
      },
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
        ownerId: String,
        groupId: String,
        groupName: String,
        description: String,
        amountMinor: { type: String, required: true },
        currency: { type: String, required: true },
        payer: String,
        strategy: String,
        allocations: [{ member: String, amountMinor: String }],
        idempotencyKey: { type: String, index: true, sparse: true },
        requestHash: String,
        reversedAt: Date,
      },
      { timestamps: true, collection: "precise_expenses" }
    )
  );
preciseExpenseModel.schema.index({ ownerId: 1, groupId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
const map = (value: any) => ({
  id: String(value._id),
  ...value.toObject(),
  createdAt: new Date(value.createdAt).toISOString(),
});
export const mongoRepositories: Repositories = {
  groups: {
    list: async (ownerId) =>
      (await groupModel.find((ownerId ? { ownerId } : {}) as any).sort({ createdAt: -1 })).map(map),
    findByName: async (name, ownerId) => {
      const value = await groupModel.findOne({ name, ...(ownerId ? { ownerId } : {}) } as any);
      return value ? map(value) : null;
    },
    create: async (input, ownerId) => map(await groupModel.create({ ...input, ownerId })),
  },
  expenses: {
    list: async (groupName) =>
      (await expenseModel.find((groupName ? { groupName } : {}) as any).sort({ createdAt: 1 })).map(map),
    create: async (input) => map(await expenseModel.create(input)),
  },
  preciseExpenses: {
    list: async (groupName) =>
      (await preciseExpenseModel.find((groupName ? { groupName } : {}) as any).sort({ createdAt: 1 })).map(map),
    findByIdempotencyKey: async (key, ownerId, groupId) => {
      const value = await preciseExpenseModel.findOne({
        idempotencyKey: key,
        ...(ownerId ? { ownerId } : {}),
        ...(groupId ? { groupId } : {}),
      } as any);
      return value ? map(value) : null;
    },
    reverse: async (id) => {
      const value = await (preciseExpenseModel as any).findByIdAndUpdate(id, { reversedAt: new Date() }, { new: true });
      return value ? map(value) : null;
    },
    create: async (input, allocations, ownerId, groupId, requestHash) =>
      map(await preciseExpenseModel.create({ ...input, ownerId, groupId, requestHash, allocations })),
  },
};
