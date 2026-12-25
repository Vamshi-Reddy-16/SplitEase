import cors from "cors";
import express, { type RequestHandler } from "express";
import { createExpenseSchema, createGroupSchema } from "@splitease/contracts";
import { calculateBalances, makeSettlements } from "@splitease/domain";
import type { Repositories } from "./repositories.js";

const ok = <T>(data: T) => ({ success: true as const, data });
const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } });
const asyncRoute =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

export function createApiApp(repositories: Repositories, origins: string[] = []) {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
    res.setHeader("X-Request-Id", req.header("X-Request-Id") || crypto.randomUUID());
    next();
  });
  app.use(
    cors({
      origin: (origin, callback) =>
        !origin || origins.includes(origin)
          ? callback(null, true)
          : callback(new Error("Origin is not allowed by CORS.")),
    })
  );
  app.use(express.json({ limit: "100kb" }));
  app.get("/api/health", (_req, res) => res.json(ok({ status: "ok" })));
  app.get("/api/ready", (_req, res) => res.status(200).json(ok({ database: "ready" })));
  if (process.env.TEST_MODE === "1" && repositories.reset)
    app.post("/api/v1/test/reset", (_req, res) => {
      repositories.reset!();
      res.json(ok({ reset: true }));
    });
  const router = express.Router();
  router.get(
    "/groups",
    asyncRoute(async (_req, res) => res.json(ok(await repositories.groups.list())))
  );
  router.post(
    "/groups",
    asyncRoute(async (req, res) => {
      const parsed = createGroupSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json(fail("INVALID_GROUP", parsed.error.issues[0]?.message || "Invalid group."));
      try {
        return res.status(201).json(ok(await repositories.groups.create(parsed.data)));
      } catch (error: any) {
        if (error.code === "GROUP_EXISTS") return res.status(409).json(fail(error.code, error.message));
        throw error;
      }
    })
  );
  router.get(
    "/expenses",
    asyncRoute(async (req, res) =>
      res.json(
        ok(await repositories.expenses.list(typeof req.query.groupName === "string" ? req.query.groupName : undefined))
      )
    )
  );
  router.post(
    "/expenses",
    asyncRoute(async (req, res) => {
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json(fail("INVALID_EXPENSE", parsed.error.issues[0]?.message || "Invalid expense."));
      const group = await repositories.groups.findByName(parsed.data.groupName);
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      if (!group.members.includes(parsed.data.payer))
        return res.status(400).json(fail("INVALID_PAYER", "Invalid payer."));
      if (parsed.data.splitAmong.some((member) => !group.members.includes(member)))
        return res.status(400).json(fail("INVALID_PARTICIPANT", "Choose valid split members."));
      return res.status(201).json(ok(await repositories.expenses.create(parsed.data)));
    })
  );
  router.get(
    "/groups/:name/summary",
    asyncRoute(async (req, res) => {
      const group = await repositories.groups.findByName(String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const expenses = await repositories.expenses.list(group.name);
      const balances = calculateBalances(group, expenses);
      return res.json(
        ok({
          group,
          expenses,
          balances,
          settlements: makeSettlements(balances),
          totalSpending: expenses.reduce((sum, expense) => sum + expense.amount, 0),
        })
      );
    })
  );
  app.use("/api/v1", router);
  app.use((req, res) => res.status(404).json(fail("NOT_FOUND", "Not found.")));
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error.message === "Origin is not allowed by CORS." ? 403 : 500;
    res
      .status(status)
      .json(
        fail(
          status === 403 ? "CORS_DENIED" : "INTERNAL_ERROR",
          status === 403 ? error.message : "Internal server error."
        )
      );
  });
  return app;
}
