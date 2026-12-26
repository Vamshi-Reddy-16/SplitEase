import cors from "cors";
import express, { type RequestHandler } from "express";
import { createExpenseSchema, createGroupSchema, createPreciseExpenseSchema } from "@splitease/contracts";
import {
  allocationTotal,
  calculateBalances,
  makeSettlements,
  splitEqual,
  splitExact,
  splitPercentage,
  splitWeighted,
} from "@splitease/domain";
import type { Repositories } from "./repositories.js";
import { hashPassword, normalizeEmail, type AuthStore, verifyPassword, newToken, SESSION_TTL_MS } from "./auth.js";

const ok = <T>(data: T) => ({ success: true as const, data });
const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } });
const asyncRoute =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

type AppOptions = { authStore?: AuthStore; authRequired?: boolean };
const cookie = (req: express.Request, name: string) =>
  req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
export function createApiApp(repositories: Repositories, origins: string[] = [], options: AppOptions = {}) {
  const app = express();
  const authRequired = options.authRequired ?? true;
  const authStore = options.authStore;
  (app as any).authStore = authStore;
  const authAttempts = new Map<string, { count: number; resetAt: number }>();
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
  const currentUser = async (req: express.Request) => {
    if (!authStore) return null;
    const sessionId = cookie(req, "splitease.sid");
    if (!sessionId) return null;
    const session = await authStore.findSession(sessionId);
    return session ? { session, user: await authStore.findUserById(session.userId) } : null;
  };
  const requireAuth: express.RequestHandler = async (req, res, next) => {
    const auth = await currentUser(req);
    if (!auth?.user) return res.status(401).json(fail("UNAUTHENTICATED", "Authentication is required."));
    (req as any).auth = auth;
    next();
  };
  const csrf: express.RequestHandler = (req, res, next) => {
    if (!authRequired || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    const auth = (req as any).auth;
    if (!auth || req.header("x-csrf-token") !== auth.session.csrfToken)
      return res.status(403).json(fail("CSRF_FAILED", "A valid CSRF token is required."));
    next();
  };
  app.post(
    "/api/v1/auth/register",
    asyncRoute(async (req, res) => {
      if (!authStore) return res.status(503).json(fail("AUTH_UNAVAILABLE", "Authentication storage is unavailable."));
      const email = normalizeEmail(String(req.body?.email || ""));
      const displayName = String(req.body?.displayName || "").trim();
      const password = String(req.body?.password || "");
      if (!/^\S+@\S+\.\S+$/.test(email) || displayName.length < 2)
        return res.status(400).json(fail("INVALID_REGISTRATION", "Provide a valid email and display name."));
      try {
        const user = await authStore.createUser(email, displayName, await hashPassword(password));
        return res.status(201).json(ok(await issueSession(user, req, res)));
      } catch (error: any) {
        return res
          .status(error.code === "EMAIL_EXISTS" ? 409 : 400)
          .json(fail(error.code || "INVALID_REGISTRATION", error.message || "Registration failed."));
      }
    })
  );
  app.post(
    "/api/v1/auth/login",
    asyncRoute(async (req, res) => {
      if (!authStore) return res.status(503).json(fail("AUTH_UNAVAILABLE", "Authentication storage is unavailable."));
      const email = normalizeEmail(String(req.body?.email || ""));
      const attempt = authAttempts.get(email) || { count: 0, resetAt: Date.now() + 15 * 60_000 };
      if (attempt.resetAt < Date.now()) {
        attempt.count = 0;
        attempt.resetAt = Date.now() + 15 * 60_000;
      }
      if (attempt.count >= 8) return res.status(429).json(fail("RATE_LIMITED", "Too many authentication attempts."));
      const found = await authStore.findUserByEmail(email);
      if (!found || !(await verifyPassword(String(req.body?.password || ""), found.passwordHash))) {
        attempt.count++;
        authAttempts.set(email, attempt);
        return res.status(401).json(fail("INVALID_CREDENTIALS", "Invalid email or password."));
      }
      authAttempts.delete(email);
      return res.json(ok(await issueSession(found, req, res)));
    })
  );
  app.post(
    "/api/v1/auth/logout",
    asyncRoute(async (req, res) => {
      const sessionId = cookie(req, "splitease.sid");
      const auth = await currentUser(req);
      if (authRequired && auth && req.header("x-csrf-token") !== auth.session.csrfToken)
        return res.status(403).json(fail("CSRF_FAILED", "A valid CSRF token is required."));
      if (sessionId && authStore) await authStore.deleteSession(sessionId);
      res.setHeader("Set-Cookie", "splitease.sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax");
      return res.json(ok({ loggedOut: true }));
    })
  );
  app.get(
    "/api/v1/auth/me",
    asyncRoute(async (req, res) => {
      const auth = await currentUser(req);
      if (!auth?.user) return res.status(401).json(fail("UNAUTHENTICATED", "Authentication is required."));
      return res.json(ok({ user: auth.user, csrfToken: auth.session.csrfToken }));
    })
  );
  if (authRequired) app.use("/api/v1", requireAuth, csrf);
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
    "/groups/:name/precise-expenses",
    asyncRoute(async (req, res) => {
      const group = await repositories.groups.findByName(String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.json(ok(await repositories.preciseExpenses.list(group.name)));
    })
  );
  router.post(
    "/precise-expenses",
    asyncRoute(async (req, res) => {
      const parsed = createPreciseExpenseSchema.safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json(fail("INVALID_PRECISE_EXPENSE", parsed.error.issues[0]?.message || "Invalid expense."));
      const input = parsed.data;
      const group = await repositories.groups.findByName(input.groupName);
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      if (!group.members.includes(input.payer)) return res.status(400).json(fail("INVALID_PAYER", "Invalid payer."));
      if (input.splitAmong.some((member) => !group.members.includes(member)))
        return res.status(400).json(fail("INVALID_PARTICIPANT", "Choose valid split members."));
      if (input.idempotencyKey) {
        const existing = await repositories.preciseExpenses.findByIdempotencyKey(input.idempotencyKey);
        if (existing) return res.status(200).json(ok(existing));
      }
      try {
        const total = BigInt(input.amountMinor);
        const allocations =
          input.strategy === "equal"
            ? splitEqual(total, input.splitAmong)
            : input.strategy === "exact"
              ? splitExact(
                  total,
                  input.splitAmong.map((member) => ({
                    member,
                    amountMinor: BigInt(input.exactAmounts?.[member] || "-1"),
                  }))
                )
              : input.strategy === "percentage"
                ? splitPercentage(
                    total,
                    input.splitAmong.map((member) => ({ member, percentage: Number(input.percentages?.[member]) }))
                  )
                : splitWeighted(
                    total,
                    input.splitAmong.map((member) => ({ member, weight: Number(input.weights?.[member]) }))
                  );
        if (allocationTotal(allocations) !== total) throw new Error("Allocation did not reconcile.");
        return res.status(201).json(
          ok(
            await repositories.preciseExpenses.create(
              input,
              allocations.map((allocation) => ({
                member: allocation.member,
                amountMinor: allocation.amountMinor.toString(),
              }))
            )
          )
        );
      } catch (error: any) {
        return res.status(400).json(fail("INVALID_ALLOCATION", error.message || "Allocation is invalid."));
      }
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

async function issueSession(
  user: { id: string; email: string; displayName: string; createdAt: string },
  req: express.Request,
  res: express.Response
) {
  const store = (req.app as any).authStore as AuthStore | undefined;
  if (!store) throw new Error("Authentication storage is unavailable.");
  const csrfToken = newToken();
  const session = await store.createSession(user.id, csrfToken, Date.now() + SESSION_TTL_MS);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader("Set-Cookie", [
    `splitease.sid=${session.id}; Max-Age=${SESSION_TTL_MS / 1000}; Path=/; HttpOnly; SameSite=Lax${secure}`,
    `splitease.csrf=${csrfToken}; Max-Age=${SESSION_TTL_MS / 1000}; Path=/; SameSite=Lax${secure}`,
  ]);
  return { user, csrfToken };
}
