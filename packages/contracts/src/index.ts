import { z } from "zod";

export const memberSchema = z.string().trim().min(1).max(120);
export const groupSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(120),
  members: z.array(memberSchema).min(2).max(100),
  createdAt: z.string(),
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
export const balanceSchema = z.object({ paid: z.number(), share: z.number(), net: z.number() });
export const settlementSchema = z.object({ from: z.string(), to: z.string(), amount: z.number() });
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
export type Balance = z.infer<typeof balanceSchema>;
export type Settlement = z.infer<typeof settlementSchema>;
export type GroupSummary = z.infer<typeof groupSummarySchema>;
export type ApiError = z.infer<typeof apiErrorSchema>;
export type ApiSuccess<T> = { success: true; data: T };
