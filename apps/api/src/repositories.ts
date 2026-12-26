import type {
  CreateExpenseInput,
  CreateGroupInput,
  CreatePreciseExpenseInput,
  CreatePreciseSettlementInput,
  CreateRecurringExpenseInput,
  Activity,
  Notification,
  RecurringExpense,
  ReceiptRecord,
  Expense,
  Group,
  PreciseExpense,
  PreciseSettlement,
} from "@splitease/contracts";
import mongoose, { Schema } from "mongoose";

export interface Repositories {
  reset?(): void;
  groups: {
    list(ownerId?: string): Promise<Group[]>;
    findByName(name: string, ownerId?: string): Promise<Group | null>;
    findById(id: string): Promise<Group | null>;
    create(input: CreateGroupInput, ownerId?: string): Promise<Group>;
    addMember(id: string, member: string): Promise<Group | null>;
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
  settlements: {
    list(groupId: string): Promise<PreciseSettlement[]>;
    findById(id: string): Promise<PreciseSettlement | null>;
    findByIdempotencyKey(key: string, ownerId?: string, groupId?: string): Promise<PreciseSettlement | null>;
    create(
      input: CreatePreciseSettlementInput,
      groupId: string,
      ownerId?: string,
      requestHash?: string
    ): Promise<PreciseSettlement>;
    createAtomic?(
      input: CreatePreciseSettlementInput,
      groupId: string,
      ownerId?: string,
      requestHash?: string
    ): Promise<PreciseSettlement>;
    confirm(id: string): Promise<PreciseSettlement | null>;
    reverse(id: string): Promise<PreciseSettlement | null>;
  };
  activity: {
    list(groupId: string): Promise<Activity[]>;
    create(event: Omit<Activity, "id" | "createdAt">): Promise<Activity>;
  };
  notifications: {
    list(userId: string): Promise<Notification[]>;
    create(event: Omit<Notification, "id" | "createdAt" | "readAt">): Promise<Notification>;
    markRead(id: string, userId: string): Promise<Notification | null>;
  };
  recurring: {
    list(groupId: string): Promise<RecurringExpense[]>;
    create(input: CreateRecurringExpenseInput, groupId: string): Promise<RecurringExpense>;
    toggle(id: string, paused: boolean): Promise<RecurringExpense | null>;
    advance(id: string): Promise<RecurringExpense | null>;
  };
  receipts: {
    list(groupId: string, ownerId: string): Promise<ReceiptRecord[]>;
    create(record: Omit<ReceiptRecord, "id" | "createdAt">): Promise<ReceiptRecord>;
    findById(id: string, groupId: string, ownerId: string): Promise<ReceiptRecord | null>;
    findByHash(contentHash: string, groupId: string, ownerId: string): Promise<ReceiptRecord | null>;
    update(id: string, groupId: string, ownerId: string, patch: Partial<ReceiptRecord>): Promise<ReceiptRecord | null>;
    remove(id: string, groupId: string, ownerId: string): Promise<ReceiptRecord | null>;
  };
  conversations: {
    list(userId: string): Promise<Conversation[]>;
    findById(id: string, userId: string): Promise<Conversation | null>;
    create(userId: string, groupId: string, groupName: string): Promise<Conversation>;
    append(id: string, userId: string, message: ConversationMessage): Promise<Conversation | null>;
    remove(id: string, userId: string): Promise<boolean>;
  };
}

export type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  references?: string[];
};
export type Conversation = {
  id: string;
  userId: string;
  groupId: string;
  groupName: string;
  messages: ConversationMessage[];
  createdAt: string;
  updatedAt: string;
};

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
    this.settlementsData = [];
    this.activityData = [];
    this.notificationsData = [];
    this.recurringData = [];
    this.receiptsData = [];
    this.conversationsData = [];
  }
  groups = {
    list: async (ownerId?: string) => this.groupsData.filter((group) => !ownerId || group.ownerId === ownerId),
    findByName: async (name: string, ownerId?: string) =>
      this.groupsData.find((group) => group.name === name && (!ownerId || group.ownerId === ownerId)) ?? null,
    findById: async (id: string) => this.groupsData.find((group) => group.id === id) ?? null,
    create: async (input: CreateGroupInput, ownerId?: string) => {
      if (this.groupsData.some((group) => group.name === input.name))
        throw Object.assign(new Error("Group name already exists."), { code: "GROUP_EXISTS" });
      const group = { id: crypto.randomUUID(), ...input, ownerId, createdAt: now() };
      this.groupsData.push(group);
      return group;
    },
    addMember: async (id: string, member: string) => {
      const group = this.groupsData.find((item) => item.id === id);
      if (!group || group.members.includes(member)) return group ?? null;
      group.members.push(member);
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
  private settlementsData: PreciseSettlement[] = [];
  private settlementIdempotency = new Map<string, PreciseSettlement>();
  settlements = {
    list: async (groupId: string) => this.settlementsData.filter((settlement) => settlement.groupId === groupId),
    findById: async (id: string) => this.settlementsData.find((settlement) => settlement.id === id) ?? null,
    findByIdempotencyKey: async (key: string, ownerId?: string, groupId?: string) =>
      this.settlementIdempotency.get(`${ownerId || "legacy"}:${groupId || "legacy"}:${key}`) ?? null,
    create: async (input: CreatePreciseSettlementInput, groupId: string, ownerId?: string, requestHash?: string) => {
      const settlement: PreciseSettlement = {
        id: crypto.randomUUID(),
        groupId,
        ...input,
        status: "pending",
        createdAt: now(),
      };
      (settlement as any).ownerId = ownerId;
      (settlement as any).requestHash = requestHash;
      this.settlementsData.push(settlement);
      if (input.idempotencyKey)
        this.settlementIdempotency.set(`${ownerId || "legacy"}:${groupId}:${input.idempotencyKey}`, settlement);
      return settlement;
    },
    createAtomic: async (
      input: CreatePreciseSettlementInput,
      groupId: string,
      ownerId?: string,
      requestHash?: string
    ) => {
      const existing = await this.settlements.findByIdempotencyKey(input.idempotencyKey || "", ownerId, groupId);
      if (existing) {
        if ((existing as any).requestHash !== requestHash)
          throw Object.assign(new Error("The idempotency key was already used for a different settlement."), {
            code: "IDEMPOTENCY_CONFLICT",
          });
        return existing;
      }
      const expenses = (await this.preciseExpenses.list()).filter(
        (expense) => expense.groupId === groupId && expense.currency === input.currency && !expense.reversedAt
      );
      const net = new Map<string, bigint>();
      for (const expense of expenses) {
        net.set(expense.payer, (net.get(expense.payer) || 0n) + BigInt(expense.amountMinor));
        for (const allocation of expense.allocations)
          net.set(allocation.member, (net.get(allocation.member) || 0n) - BigInt(allocation.amountMinor));
      }
      const priorOutgoing = (await this.settlements.list(groupId))
        .filter((item) => item.currency === input.currency && item.status !== "reversed" && item.from === input.from)
        .reduce((sum, item) => sum + BigInt(item.amountMinor), 0n);
      const outstanding = -(net.get(input.from) || 0n) - priorOutgoing;
      if (expenses.length && (outstanding <= 0n || BigInt(input.amountMinor) > outstanding))
        throw Object.assign(new Error("Settlement exceeds the member's outstanding balance."), {
          code: "OVER_SETTLEMENT",
        });
      return this.settlements.create(input, groupId, ownerId, requestHash);
    },
    confirm: async (id: string) => {
      const settlement = this.settlementsData.find((item) => item.id === id);
      if (!settlement || settlement.status === "reversed") return settlement ?? null;
      settlement.status = "confirmed";
      settlement.confirmedAt = now();
      return settlement;
    },
    reverse: async (id: string) => {
      const settlement = this.settlementsData.find((item) => item.id === id);
      if (!settlement || settlement.status === "reversed") return settlement ?? null;
      settlement.status = "reversed";
      settlement.reversedAt = now();
      return settlement;
    },
  };
  private activityData: Activity[] = [];
  private notificationsData: Notification[] = [];
  private recurringData: RecurringExpense[] = [];
  activity = {
    list: async (groupId: string) => this.activityData.filter((event) => event.groupId === groupId),
    create: async (event: Omit<Activity, "id" | "createdAt">) => {
      const value = { id: crypto.randomUUID(), ...event, createdAt: now() };
      this.activityData.push(value);
      return value;
    },
  };
  notifications = {
    list: async (userId: string) => this.notificationsData.filter((item) => item.userId === userId),
    create: async (event: Omit<Notification, "id" | "createdAt" | "readAt">) => {
      const value = { id: crypto.randomUUID(), ...event, readAt: null, createdAt: now() };
      this.notificationsData.push(value);
      return value;
    },
    markRead: async (id: string, userId: string) => {
      const value = this.notificationsData.find((item) => item.id === id && item.userId === userId);
      if (!value) return null;
      value.readAt = now();
      return value;
    },
  };
  recurring = {
    list: async (groupId: string) => this.recurringData.filter((item) => item.groupId === groupId),
    create: async (input: CreateRecurringExpenseInput, groupId: string) => {
      const value: RecurringExpense = {
        id: crypto.randomUUID(),
        groupId,
        ...input,
        nextOccurrence: input.startDate || now(),
        createdAt: now(),
      };
      this.recurringData.push(value);
      return value;
    },
    toggle: async (id: string, paused: boolean) => {
      const value = this.recurringData.find((item) => item.id === id);
      if (!value) return null;
      value.pausedAt = paused ? now() : null;
      return value;
    },
    advance: async (id: string) => {
      const value = this.recurringData.find((item) => item.id === id);
      if (!value || value.pausedAt) return value ?? null;
      const current = new Date(value.nextOccurrence);
      if (value.cadence === "daily") current.setUTCDate(current.getUTCDate() + 1);
      else if (value.cadence === "weekly") current.setUTCDate(current.getUTCDate() + 7);
      else current.setUTCMonth(current.getUTCMonth() + 1);
      value.nextOccurrence = current.toISOString();
      return value;
    },
  };
  private receiptsData: ReceiptRecord[] = [];
  receipts = {
    list: async (groupId: string, ownerId: string) =>
      this.receiptsData.filter((record) => record.groupId === groupId && record.ownerId === ownerId),
    create: async (record: Omit<ReceiptRecord, "id" | "createdAt">) => {
      const value = { id: crypto.randomUUID(), ...record, createdAt: now() };
      this.receiptsData.push(value);
      return value;
    },
    findById: async (id: string, groupId: string, ownerId: string) =>
      this.receiptsData.find(
        (record) => record.id === id && record.groupId === groupId && record.ownerId === ownerId
      ) ?? null,
    findByHash: async (contentHash: string, groupId: string, ownerId: string) =>
      this.receiptsData.find(
        (record) => record.contentHash === contentHash && record.groupId === groupId && record.ownerId === ownerId
      ) ?? null,
    update: async (id: string, groupId: string, ownerId: string, patch: Partial<ReceiptRecord>) => {
      const value = this.receiptsData.find(
        (record) => record.id === id && record.groupId === groupId && record.ownerId === ownerId
      );
      if (!value) return null;
      Object.assign(value, patch);
      return value;
    },
    remove: async (id: string, groupId: string, ownerId: string) => {
      const index = this.receiptsData.findIndex(
        (record) => record.id === id && record.groupId === groupId && record.ownerId === ownerId
      );
      return index < 0 ? null : (this.receiptsData.splice(index, 1)[0] ?? null);
    },
  };
  private conversationsData: Conversation[] = [];
  conversations = {
    list: async (userId: string) =>
      this.conversationsData
        .filter((item) => item.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    findById: async (id: string, userId: string) =>
      this.conversationsData.find((item) => item.id === id && item.userId === userId) ?? null,
    create: async (userId: string, groupId: string, groupName: string) => {
      const createdAt = now();
      const value: Conversation = {
        id: crypto.randomUUID(),
        userId,
        groupId,
        groupName,
        messages: [],
        createdAt,
        updatedAt: createdAt,
      };
      this.conversationsData.push(value);
      return value;
    },
    append: async (id: string, userId: string, message: ConversationMessage) => {
      const value = this.conversationsData.find((item) => item.id === id && item.userId === userId);
      if (!value) return null;
      value.messages.push(message);
      value.updatedAt = message.createdAt;
      return value;
    },
    remove: async (id: string, userId: string) => {
      const index = this.conversationsData.findIndex((item) => item.id === id && item.userId === userId);
      if (index < 0) return false;
      this.conversationsData.splice(index, 1);
      return true;
    },
  };
}

const groupModel: any =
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
const settlementModel: any =
  mongoose.models.PreciseSettlementV1 ||
  mongoose.model<any>(
    "PreciseSettlementV1",
    new Schema(
      {
        ownerId: String,
        groupId: { type: String, required: true, index: true },
        groupName: String,
        currency: String,
        from: String,
        to: String,
        amountMinor: String,
        status: String,
        idempotencyKey: String,
        requestHash: String,
        confirmedAt: Date,
        reversedAt: Date,
      },
      { timestamps: true, collection: "settlements" }
    )
  );
settlementModel.schema.index({ ownerId: 1, groupId: 1, idempotencyKey: 1 }, { unique: true, sparse: true });
const activityModel: any =
  mongoose.models.SplitEaseActivity ||
  mongoose.model<any>(
    "SplitEaseActivity",
    new Schema(
      { groupId: String, actorId: String, type: String, message: String, entityId: String },
      { timestamps: true, collection: "activity" }
    )
  );
const notificationModel: any =
  mongoose.models.SplitEaseNotification ||
  mongoose.model<any>(
    "SplitEaseNotification",
    new Schema(
      {
        userId: String,
        groupId: String,
        actorId: String,
        type: String,
        message: String,
        entityId: String,
        readAt: Date,
      },
      { timestamps: true, collection: "notifications" }
    )
  );
const recurringModel: any =
  mongoose.models.SplitEaseRecurring ||
  mongoose.model<any>(
    "SplitEaseRecurring",
    new Schema(
      {
        groupId: String,
        description: String,
        amountMinor: String,
        currency: String,
        payer: String,
        splitAmong: [String],
        cadence: String,
        nextOccurrence: String,
        pausedAt: Date,
      },
      { timestamps: true, collection: "recurring_expenses" }
    )
  );
const receiptModel: any =
  mongoose.models.SplitEaseReceipt ||
  mongoose.model<any>(
    "SplitEaseReceipt",
    new Schema(
      {
        groupId: String,
        ownerId: String,
        contentHash: String,
        filename: String,
        mimeType: String,
        receiptId: String,
        status: String,
        provider: String,
        extraction: Schema.Types.Mixed,
        approvalHistory: { type: [Schema.Types.Mixed], default: [] },
        approvedAt: Date,
        error: String,
      },
      { timestamps: true, collection: "receipts" }
    )
  );
const conversationModel: any =
  mongoose.models.SplitEaseConversation ||
  mongoose.model<any>(
    "SplitEaseConversation",
    new Schema(
      {
        userId: { type: String, required: true, index: true },
        groupId: String,
        groupName: String,
        messages: [{ role: String, content: String, createdAt: Date, references: [String] }],
      },
      { timestamps: true, collection: "assistant_conversations" }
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
    findById: async (id) => {
      const value = await groupModel.findById(id);
      return value ? map(value) : null;
    },
    create: async (input, ownerId) => map(await groupModel.create({ ...input, ownerId })),
    addMember: async (id, member) => {
      const value = await groupModel.findByIdAndUpdate(id, { $addToSet: { members: member } }, { new: true });
      return value ? map(value) : null;
    },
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
  settlements: {
    list: async (groupId) => (await settlementModel.find({ groupId }).sort({ createdAt: 1 })).map(map),
    findById: async (id) => {
      const value = await settlementModel.findById(id);
      return value ? map(value) : null;
    },
    findByIdempotencyKey: async (key, ownerId, groupId) => {
      const value = await settlementModel.findOne({
        idempotencyKey: key,
        ...(ownerId ? { ownerId } : {}),
        ...(groupId ? { groupId } : {}),
      });
      return value ? map(value) : null;
    },
    create: async (input, groupId, ownerId, requestHash) =>
      map(await settlementModel.create({ ...input, groupId, ownerId, requestHash })),
    createAtomic: async (input, groupId, ownerId, requestHash) => {
      const connection = mongoose.connection;
      return connection.transaction(async (session) => {
        const lock = await groupModel
          .findByIdAndUpdate(groupId, { $inc: { financialVersion: 1 } }, { new: true, session })
          .lean();
        if (!lock) throw Object.assign(new Error("Group not found."), { code: "GROUP_NOT_FOUND" });
        const existing = input.idempotencyKey
          ? await settlementModel.findOne({ idempotencyKey: input.idempotencyKey, ownerId, groupId }).session(session)
          : null;
        if (existing) {
          if (existing.requestHash !== requestHash)
            throw Object.assign(new Error("The idempotency key was already used for a different settlement."), {
              code: "IDEMPOTENCY_CONFLICT",
            });
          return map(existing);
        }
        const expenses = await (preciseExpenseModel as any)
          .find({ groupId, currency: input.currency, reversedAt: { $exists: false } })
          .session(session)
          .lean();
        const net = new Map<string, bigint>();
        for (const expense of expenses) {
          net.set(expense.payer, (net.get(expense.payer) || 0n) + BigInt(expense.amountMinor));
          for (const allocation of expense.allocations || [])
            net.set(allocation.member, (net.get(allocation.member) || 0n) - BigInt(allocation.amountMinor));
        }
        const active = await settlementModel
          .find({ groupId, currency: input.currency, from: input.from, status: { $ne: "reversed" } })
          .session(session)
          .lean();
        const priorOutgoing = active.reduce((sum: bigint, item: any) => sum + BigInt(item.amountMinor), 0n);
        const outstanding = -(net.get(input.from) || 0n) - priorOutgoing;
        if (expenses.length && (outstanding <= 0n || BigInt(input.amountMinor) > outstanding))
          throw Object.assign(new Error("Settlement exceeds the member's outstanding balance."), {
            code: "OVER_SETTLEMENT",
          });
        try {
          const created = await settlementModel.create([{ ...input, groupId, ownerId, requestHash }], { session });
          return map(created[0]);
        } catch (error: any) {
          if (error?.code !== 11000 || !input.idempotencyKey) throw error;
          const replay = await settlementModel
            .findOne({ idempotencyKey: input.idempotencyKey, ownerId, groupId })
            .session(session);
          if (!replay) throw error;
          if (replay.requestHash !== requestHash)
            throw Object.assign(new Error("The idempotency key was already used for a different settlement."), {
              code: "IDEMPOTENCY_CONFLICT",
            });
          return map(replay);
        }
      });
    },
    confirm: async (id) =>
      map(await settlementModel.findByIdAndUpdate(id, { status: "confirmed", confirmedAt: new Date() }, { new: true })),
    reverse: async (id) =>
      map(await settlementModel.findByIdAndUpdate(id, { status: "reversed", reversedAt: new Date() }, { new: true })),
  },
  activity: {
    list: async (groupId) => (await activityModel.find({ groupId }).sort({ createdAt: 1 })).map(map),
    create: async (event) => map(await activityModel.create(event)),
  },
  notifications: {
    list: async (userId) => (await notificationModel.find({ userId }).sort({ createdAt: -1 })).map(map),
    create: async (event) => map(await notificationModel.create(event)),
    markRead: async (id, userId) => {
      const value = await notificationModel.findOneAndUpdate(
        { _id: id, userId },
        { readAt: new Date() },
        { new: true }
      );
      return value ? map(value) : null;
    },
  },
  recurring: {
    list: async (groupId) => (await recurringModel.find({ groupId }).sort({ createdAt: 1 })).map(map),
    create: async (input, groupId) =>
      map(await recurringModel.create({ ...input, groupId, nextOccurrence: input.startDate || now() })),
    toggle: async (id, paused) =>
      map(await recurringModel.findByIdAndUpdate(id, { pausedAt: paused ? new Date() : null }, { new: true })),
    advance: async (id) => {
      const value = await recurringModel.findById(id);
      if (!value || value.pausedAt) return value ? map(value) : null;
      const current = new Date(value.nextOccurrence);
      if (value.cadence === "daily") current.setUTCDate(current.getUTCDate() + 1);
      else if (value.cadence === "weekly") current.setUTCDate(current.getUTCDate() + 7);
      else current.setUTCMonth(current.getUTCMonth() + 1);
      value.nextOccurrence = current.toISOString();
      await value.save();
      return map(value);
    },
  },
  receipts: {
    list: async (groupId, ownerId) => (await receiptModel.find({ groupId, ownerId }).sort({ createdAt: -1 })).map(map),
    create: async (record) => map(await receiptModel.create(record)),
    findById: async (id, groupId, ownerId) => {
      const value = await receiptModel.findOne({ _id: id, groupId, ownerId });
      return value ? map(value) : null;
    },
    findByHash: async (contentHash, groupId, ownerId) => {
      const value = await receiptModel.findOne({ contentHash, groupId, ownerId });
      return value ? map(value) : null;
    },
    update: async (id, groupId, ownerId, patch) => {
      const value = await receiptModel.findOneAndUpdate({ _id: id, groupId, ownerId }, patch, { new: true });
      return value ? map(value) : null;
    },
    remove: async (id, groupId, ownerId) => {
      const value = await receiptModel.findOneAndDelete({ _id: id, groupId, ownerId });
      return value ? map(value) : null;
    },
  },
  conversations: {
    list: async (userId) =>
      (await conversationModel.find({ userId }).sort({ updatedAt: -1 }).lean()).map(mapConversation),
    findById: async (id, userId) => {
      const value = await conversationModel.findOne({ _id: id, userId }).lean();
      return value ? mapConversation(value) : null;
    },
    create: async (userId, groupId, groupName) =>
      mapConversation(await conversationModel.create({ userId, groupId, groupName, messages: [] })),
    append: async (id, userId, message) => {
      const value = await conversationModel
        .findOneAndUpdate(
          { _id: id, userId },
          { $push: { messages: message }, $set: { updatedAt: new Date() } },
          { new: true }
        )
        .lean();
      return value ? mapConversation(value) : null;
    },
    remove: async (id, userId) => Boolean(await conversationModel.deleteOne({ _id: id, userId })),
  },
};

function mapConversation(value: any): Conversation {
  return {
    id: String(value._id),
    userId: value.userId,
    groupId: value.groupId,
    groupName: value.groupName,
    messages: (value.messages || []).map((item: any) => ({
      role: item.role,
      content: item.content,
      createdAt: new Date(item.createdAt).toISOString(),
      references: item.references,
    })),
    createdAt: new Date(value.createdAt).toISOString(),
    updatedAt: new Date(value.updatedAt).toISOString(),
  };
}
