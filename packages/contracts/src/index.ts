import { z } from "zod";

export const memberSchema = z.string().trim().min(1).max(120);
export const groupSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(120),
  members: z.array(memberSchema).min(2).max(100),
  createdAt: z.string(),
  ownerId: z.string().optional(),
});
export const createGroupSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    members: z.array(memberSchema).min(2).max(100),
  })
  .superRefine((value, ctx) => {
    if (new Set(value.members.map((member) => member.toLowerCase())).size !== value.members.length) {
      ctx.addIssue({ code: "custom", path: ["members"], message: "Member names must be unique." });
    }
  });
export const expenseSchema = z.object({
  id: z.string(),
  groupName: z.string(),
  description: z.string().trim().min(1).max(500),
  amount: z.number().finite().positive().max(100000000),
  payer: z.string(),
  splitAmong: z.array(z.string()).min(1),
  createdAt: z.string(),
});
export const createExpenseSchema = z.object({
  groupName: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  amount: z.coerce.number().finite().positive().max(100000000),
  payer: z.string().trim().min(1),
  splitAmong: z.array(z.string()).min(1).max(100),
});
export const splitStrategySchema = z.enum(["equal", "exact", "percentage", "weighted"]);
const minorUnitsSchema = z.string().regex(/^(0|[1-9]\d*)$/, "Use a non-negative integer minor-unit amount.");
const allocationSchema = z.object({ member: memberSchema, amountMinor: minorUnitsSchema });
export const preciseExpenseSchema = z.object({
  id: z.string(),
  ownerId: z.string().optional(),
  groupId: z.string().optional(),
  groupName: z.string(),
  description: z.string().trim().min(1).max(500),
  amountMinor: minorUnitsSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  payer: memberSchema,
  strategy: splitStrategySchema,
  allocations: z.array(allocationSchema).min(1),
  createdAt: z.string(),
  reversedAt: z.string().nullable().optional(),
});
export const createPreciseExpenseSchema = z.object({
  groupName: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  amountMinor: minorUnitsSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  payer: memberSchema,
  splitAmong: z.array(memberSchema).min(1).max(100),
  strategy: splitStrategySchema,
  exactAmounts: z.record(z.string(), z.string()).optional(),
  percentages: z.record(z.string(), z.string()).optional(),
  weights: z.record(z.string(), z.string()).optional(),
  idempotencyKey: z.string().trim().min(8).max(200).optional(),
});
export const balanceSchema = z.object({ paid: z.number(), share: z.number(), net: z.number() });
export const settlementSchema = z.object({ from: z.string(), to: z.string(), amount: z.number() });
export const preciseSettlementSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  from: memberSchema,
  to: memberSchema,
  amountMinor: minorUnitsSchema,
  status: z.enum(["pending", "confirmed", "reversed"]),
  createdAt: z.string(),
  confirmedAt: z.string().nullable().optional(),
  reversedAt: z.string().nullable().optional(),
});
export const createPreciseSettlementSchema = z.object({
  groupName: z.string().trim().min(1).max(120),
  currency: z.string().regex(/^[A-Z]{3}$/),
  from: memberSchema,
  to: memberSchema,
  amountMinor: minorUnitsSchema,
  idempotencyKey: z.string().trim().min(8).max(200).optional(),
});
export const activitySchema = z.object({
  id: z.string(),
  groupId: z.string(),
  actorId: z.string().nullable().optional(),
  type: z.string().min(1),
  message: z.string().min(1).max(500),
  entityId: z.string().optional(),
  createdAt: z.string(),
});
export const notificationSchema = activitySchema.extend({
  userId: z.string(),
  readAt: z.string().nullable().optional(),
});
export const recurringExpenseSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  description: z.string().min(1).max(500),
  amountMinor: minorUnitsSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  payer: memberSchema,
  splitAmong: z.array(memberSchema).min(1),
  cadence: z.enum(["daily", "weekly", "monthly"]),
  nextOccurrence: z.string(),
  pausedAt: z.string().nullable().optional(),
  createdAt: z.string(),
});
export const createRecurringExpenseSchema = recurringExpenseSchema
  .omit({ id: true, groupId: true, createdAt: true, pausedAt: true, nextOccurrence: true })
  .extend({ startDate: z.string().optional() });
export const receiptRecordSchema = z.object({
  id: z.string(),
  groupId: z.string(),
  ownerId: z.string(),
  contentHash: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  receiptId: z.string(),
  status: z.enum(["processing", "ready", "failed"]),
  provider: z.string(),
  extraction: z.record(z.string(), z.unknown()).optional(),
  approvalHistory: z.array(z.record(z.string(), z.unknown())).optional(),
  approvedAt: z.string().optional(),
  createdAt: z.string(),
  error: z.string().optional(),
});
export const groupSummarySchema = z.object({
  group: groupSchema,
  expenses: z.array(expenseSchema),
  balances: z.record(z.string(), balanceSchema),
  settlements: z.array(settlementSchema),
  totalSpending: z.number(),
});
export const apiErrorSchema = z.object({
  success: z.literal(false),
  error: z.object({ code: z.string(), message: z.string() }),
});
export type Group = z.infer<typeof groupSchema>;
export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type Expense = z.infer<typeof expenseSchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type PreciseExpense = z.infer<typeof preciseExpenseSchema>;
export type CreatePreciseExpenseInput = z.infer<typeof createPreciseExpenseSchema>;
export type Balance = z.infer<typeof balanceSchema>;
export type Settlement = z.infer<typeof settlementSchema>;
export type PreciseSettlement = z.infer<typeof preciseSettlementSchema>;
export type CreatePreciseSettlementInput = z.infer<typeof createPreciseSettlementSchema>;
export type Activity = z.infer<typeof activitySchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type RecurringExpense = z.infer<typeof recurringExpenseSchema>;
export type CreateRecurringExpenseInput = z.infer<typeof createRecurringExpenseSchema>;
export type ReceiptRecord = z.infer<typeof receiptRecordSchema>;
export type GroupSummary = z.infer<typeof groupSummarySchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiSuccess<T> = { success: true; data: T };
