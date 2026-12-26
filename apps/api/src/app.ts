import cors from "cors";
import express, { type RequestHandler } from "express";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  createExpenseSchema,
  createGroupSchema,
  createPreciseExpenseSchema,
  createPreciseSettlementSchema,
  createRecurringExpenseSchema,
} from "@splitease/contracts";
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
import { answerAuthorizedQuestion, parseExpenseDraft } from "./assistant.js";
import {
  hashInvitationToken,
  hashPassword,
  normalizeEmail,
  type AuthStore,
  verifyPassword,
  newToken,
  SESSION_TTL_MS,
} from "./auth.js";

const ok = <T>(data: T) => ({ success: true as const, data });
const fail = (code: string, message: string) => ({ success: false as const, error: { code, message } });
const asyncRoute =
  (handler: RequestHandler): RequestHandler =>
  (req, res, next) =>
    Promise.resolve(handler(req, res, next)).catch(next);

type AppOptions = {
  authStore?: AuthStore;
  authRequired?: boolean;
  readiness?: () => Promise<{ status: string; mode: string }>;
};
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
  const readiness = options.readiness || (async () => ({ status: "unknown", mode: "unconfigured" }));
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
    const sessionToken = cookie(req, "splitease.sid");
    if (!sessionToken) return null;
    const session = await authStore.findSession(sessionToken);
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
      return res.json(
        ok(
          await issueSession(
            { id: found.id, email: found.email, displayName: found.displayName, createdAt: found.createdAt },
            req,
            res
          )
        )
      );
    })
  );
  app.post(
    "/api/v1/auth/logout",
    asyncRoute(async (req, res) => {
      const sessionToken = cookie(req, "splitease.sid");
      const auth = await currentUser(req);
      if (authRequired && auth && req.header("x-csrf-token") !== auth.session.csrfToken)
        return res.status(403).json(fail("CSRF_FAILED", "A valid CSRF token is required."));
      if (sessionToken && authStore) await authStore.deleteSession(sessionToken);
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
  app.patch(
    "/api/v1/auth/me/profile",
    asyncRoute(async (req, res) => {
      const auth = (req as any).auth;
      const displayName = String(req.body?.displayName || "").trim();
      if (!displayName || displayName.length < 2 || displayName.length > 120)
        return res.status(400).json(fail("INVALID_PROFILE", "Display name must contain 2–120 characters."));
      const user = await authStore?.updateUserProfile(auth.user.id, displayName);
      return user ? res.json(ok({ user })) : res.status(404).json(fail("USER_NOT_FOUND", "User not found."));
    })
  );
  app.post(
    "/api/v1/auth/me/password",
    asyncRoute(async (req, res) => {
      const auth = (req as any).auth;
      const current = await authStore?.findUserByEmail(auth.user.email);
      const oldPassword = String(req.body?.currentPassword || "");
      const newPassword = String(req.body?.newPassword || "");
      if (!current || !(await verifyPassword(oldPassword, current.passwordHash)))
        return res.status(400).json(fail("INVALID_PASSWORD", "Current password is incorrect."));
      try {
        await authStore?.updatePassword(auth.user.id, await hashPassword(newPassword));
      } catch (error: any) {
        return res.status(400).json(fail("INVALID_PASSWORD", error.message));
      }
      await authStore?.deleteOtherSessions(auth.user.id, auth.session.token);
      return res.json(ok({ changed: true }));
    })
  );
  app.get(
    "/api/v1/auth/me/sessions",
    asyncRoute(async (req, res) => {
      const auth = (req as any).auth;
      return res.json(ok({ sessions: await authStore?.listSessions(auth.user.id), currentSessionId: auth.session.id }));
    })
  );
  app.delete(
    "/api/v1/auth/me/sessions/:id",
    asyncRoute(async (req, res) => {
      const auth = (req as any).auth;
      if (String(req.params.id) === String(auth.session.id))
        return res.status(400).json(fail("CURRENT_SESSION", "Sign out from the current device instead."));
      return res.json(ok({ revoked: await authStore?.deleteSessionById(String(req.params.id), auth.user.id) }));
    })
  );
  app.post(
    "/api/v1/auth/me/sessions/revoke-others",
    asyncRoute(async (req, res) => {
      const auth = (req as any).auth;
      await authStore?.deleteOtherSessions(auth.user.id, auth.session.token);
      return res.json(ok({ revoked: true }));
    })
  );
  app.get("/api/health", (_req, res) => res.json(ok({ status: "ok" })));
  app.get(
    "/api/ready",
    asyncRoute(async (_req, res) => {
      const dependency = await readiness();
      const ready = ["ready", "demo", "test"].includes(dependency.status);
      return res.status(ready ? 200 : 503).json(ok({ dependency }));
    })
  );
  if (process.env.TEST_MODE === "1" && repositories.reset)
    app.post("/api/v1/test/reset", (_req, res) => {
      repositories.reset!();
      res.json(ok({ reset: true }));
    });
  const router = express.Router();
  const authenticatedUserId = (req: express.Request) => (req as any).auth?.user?.id as string | undefined;
  const accessibleGroup = async (req: express.Request, name: string) => {
    const group = await repositories.groups.findByName(name);
    if (!group || !authRequired) return group;
    const current = authenticatedUserId(req);
    if (!current || !authStore) return null;
    return group.ownerId === current || (await authStore.findMembership(group.id, current)) ? group : null;
  };
  const membershipFor = async (req: express.Request, groupId: string) => {
    const current = authenticatedUserId(req);
    return current && authStore ? authStore.findMembership(groupId, current) : null;
  };
  const canManageGroup = async (req: express.Request, groupId: string) => {
    const membership = await membershipFor(req, groupId);
    return membership && (membership.role === "owner" || membership.role === "administrator") ? membership : null;
  };
  const recordActivity = async (
    req: express.Request,
    groupId: string,
    type: string,
    message: string,
    entityId?: string
  ) => {
    const actorId = authenticatedUserId(req) || null;
    const event = await repositories.activity.create({ groupId, actorId, type, message, entityId });
    if (authStore) {
      for (const membership of await authStore.listMembershipsForGroup(groupId)) {
        if (membership.userId !== actorId)
          await repositories.notifications.create({
            userId: membership.userId,
            groupId,
            actorId,
            type,
            message,
            entityId,
          });
      }
    }
    return event;
  };
  const dateRange = (req: express.Request) => {
    const from = req.query.from ? new Date(String(req.query.from)) : null;
    const to = req.query.to ? new Date(String(req.query.to)) : null;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())))
      throw Object.assign(new Error("Dates must be valid ISO values."), { status: 400, code: "INVALID_DATE_RANGE" });
    if (from && to && from > to)
      throw Object.assign(new Error("The report start date must precede its end date."), {
        status: 400,
        code: "INVALID_DATE_RANGE",
      });
    return { from, to };
  };
  const inRange = (createdAt: string, range: { from: Date | null; to: Date | null }) => {
    const value = new Date(createdAt);
    return (!range.from || value >= range.from) && (!range.to || value <= range.to);
  };
  router.get(
    "/groups",
    asyncRoute(async (req, res) => {
      const groups = await repositories.groups.list();
      if (!authRequired || !authStore) return res.json(ok(groups));
      const current = authenticatedUserId(req);
      if (!current) return res.json(ok([]));
      const memberships = await authStore.listMembershipsForUser(current);
      const allowed = new Set(memberships.map((membership) => membership.groupId));
      return res.json(ok(groups.filter((group) => group.ownerId === current || allowed.has(group.id))));
    })
  );
  router.post(
    "/groups",
    asyncRoute(async (req, res) => {
      const parsed = createGroupSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json(fail("INVALID_GROUP", parsed.error.issues[0]?.message || "Invalid group."));
      try {
        const ownerId = authenticatedUserId(req);
        const group = await repositories.groups.create(parsed.data, ownerId);
        if (authRequired && ownerId && authStore) await authStore.addMembership(group.id, ownerId, "owner");
        await recordActivity(req, group.id, "group.created", `Group created: ${group.name}`, group.id);
        return res.status(201).json(ok(group));
      } catch (error: any) {
        if (error.code === "GROUP_EXISTS") return res.status(409).json(fail(error.code, error.message));
        throw error;
      }
    })
  );
  router.get(
    "/ml/evaluation",
    asyncRoute(async (_req, res) => {
      try {
        const content = await readFile(path.resolve(process.cwd(), "services/ml/artifacts/evaluation.json"), "utf8");
        return res.json(ok(JSON.parse(content)));
      } catch {
        return res
          .status(503)
          .json(fail("ML_EVALUATION_UNAVAILABLE", "No generated ML evaluation artifact is available."));
      }
    })
  );
  router.post(
    "/ml/classify",
    asyncRoute(async (req, res) => {
      const descriptions = Array.isArray(req.body?.descriptions) ? req.body.descriptions.map(String) : [];
      if (!descriptions.length || descriptions.length > 50)
        return res.status(400).json(fail("INVALID_ML_REQUEST", "Provide between 1 and 50 descriptions."));
      const serviceUrl = process.env.ML_SERVICE_URL;
      if (!serviceUrl)
        return res.status(503).json(fail("ML_INFERENCE_UNAVAILABLE", "ML inference service is not configured."));
      try {
        const response = await fetch(`${serviceUrl}/v1/ml/classify`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ descriptions }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok)
          return res.status(503).json(fail("ML_INFERENCE_UNAVAILABLE", payload.detail || "ML inference failed."));
        return res.json(ok(payload));
      } catch {
        return res.status(503).json(fail("ML_INFERENCE_UNAVAILABLE", "ML inference service is unavailable."));
      }
    })
  );
  router.post(
    "/assistant/query",
    asyncRoute(async (req, res) => {
      const message = String(req.body?.message || "").trim();
      const groupName = String(req.body?.groupName || "");
      if (!message || !groupName)
        return res.status(400).json(fail("INVALID_ASSISTANT_REQUEST", "A message and group are required."));
      const group = await accessibleGroup(req, groupName);
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const userId = authenticatedUserId(req);
      let conversation = req.body?.conversationId
        ? await repositories.conversations.findById(String(req.body.conversationId), userId || "")
        : null;
      if (req.body?.conversationId && !conversation)
        return res.status(404).json(fail("CONVERSATION_NOT_FOUND", "Conversation not found."));
      if (!conversation && userId) conversation = await repositories.conversations.create(userId, group.id, group.name);
      if (conversation && userId)
        await repositories.conversations.append(conversation.id, userId, {
          role: "user",
          content: message,
          createdAt: new Date().toISOString(),
        });
      const response =
        req.body?.action === "draft"
          ? { draft: parseExpenseDraft(message, group), mode: "fixture" }
          : answerAuthorizedQuestion(message, group, await repositories.expenses.list(group.name));
      if (conversation && userId)
        await repositories.conversations.append(conversation.id, userId, {
          role: "assistant",
          content: JSON.stringify(response),
          createdAt: new Date().toISOString(),
        });
      return res.json(ok({ ...response, conversationId: conversation?.id, mode: (response as any).mode || "fixture" }));
    })
  );
  router.get(
    "/assistant/conversations",
    asyncRoute(async (req, res) => res.json(ok(await repositories.conversations.list(authenticatedUserId(req) || ""))))
  );
  router.post(
    "/assistant/conversations",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.body?.groupName || ""));
      const userId = authenticatedUserId(req);
      if (!group || !userId) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.status(201).json(ok(await repositories.conversations.create(userId, group.id, group.name)));
    })
  );
  router.get(
    "/assistant/conversations/:id",
    asyncRoute(async (req, res) => {
      const conversation = await repositories.conversations.findById(
        String(req.params.id),
        authenticatedUserId(req) || ""
      );
      return conversation
        ? res.json(ok(conversation))
        : res.status(404).json(fail("CONVERSATION_NOT_FOUND", "Conversation not found."));
    })
  );
  router.delete(
    "/assistant/conversations/:id",
    asyncRoute(async (req, res) => {
      const removed = await repositories.conversations.remove(String(req.params.id), authenticatedUserId(req) || "");
      return removed
        ? res.json(ok({ deleted: true }))
        : res.status(404).json(fail("CONVERSATION_NOT_FOUND", "Conversation not found."));
    })
  );
  router.post(
    "/assistant/confirm",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.body?.groupName || ""));
      const draft = req.body?.draft || {};
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const participants = Array.isArray(draft.participants) ? draft.participants.map(String) : [];
      if (
        !draft.description ||
        !draft.amountMinor ||
        !group.members.includes(String(draft.payer)) ||
        participants.length < 1 ||
        participants.some((member: string) => !group.members.includes(member))
      )
        return res
          .status(400)
          .json(fail("INVALID_ASSISTANT_DRAFT", "The draft must be reviewed with a valid payer and participants."));
      const input: any = {
        groupName: group.name,
        description: String(draft.description),
        amountMinor: String(draft.amountMinor),
        currency: String(draft.currency || "INR"),
        payer: String(draft.payer),
        splitAmong: participants,
        strategy: "equal",
        idempotencyKey: String(
          req.body?.idempotencyKey || `assistant-${createHash("sha256").update(JSON.stringify(draft)).digest("hex")}`
        ),
      };
      const parsed = createPreciseExpenseSchema.safeParse(input);
      if (!parsed.success)
        return res
          .status(400)
          .json(fail("INVALID_ASSISTANT_DRAFT", parsed.error.issues[0]?.message || "Invalid draft."));
      const ownerId = authenticatedUserId(req);
      const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
      const existing = await repositories.preciseExpenses.findByIdempotencyKey(
        parsed.data.idempotencyKey || "",
        ownerId,
        group.id
      );
      if (existing) return res.json(ok(existing));
      const allocations = splitEqual(BigInt(parsed.data.amountMinor), parsed.data.splitAmong).map((allocation) => ({
        member: allocation.member,
        amountMinor: allocation.amountMinor.toString(),
      }));
      const expense = await repositories.preciseExpenses.create(
        parsed.data,
        allocations,
        ownerId,
        group.id,
        requestHash
      );
      await recordActivity(
        req,
        group.id,
        "assistant.expense_confirmed",
        `Assistant draft confirmed: ${expense.description}`,
        expense.id
      );
      return res.status(201).json(ok(expense));
    })
  );
  router.post(
    "/receipts",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.body?.groupName || ""));
      const ownerId = authenticatedUserId(req);
      const filename = String(req.body?.filename || "");
      const mimeType = String(req.body?.mimeType || "");
      const contentBase64 = String(req.body?.contentBase64 || "");
      if (!group || !ownerId) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      if (!filename || !["image/jpeg", "image/png", "application/pdf"].includes(mimeType))
        return res.status(415).json(fail("UNSUPPORTED_RECEIPT", "Only JPEG, PNG, and PDF receipts are accepted."));
      if (contentBase64.length > 14_000_000)
        return res.status(413).json(fail("RECEIPT_TOO_LARGE", "Receipt exceeds the upload limit."));
      let content: Buffer;
      try {
        content = Buffer.from(contentBase64, "base64");
      } catch {
        return res.status(400).json(fail("INVALID_RECEIPT", "Receipt content is not valid base64."));
      }
      const contentHash = createHash("sha256").update(content).digest("hex");
      const prior = await repositories.receipts.findByHash(contentHash, group.id, ownerId);
      if (prior) return res.status(200).json(ok({ record: prior, duplicate: true }));
      const serviceToken = process.env.AI_SERVICE_TOKEN;
      if (process.env.NODE_ENV === "production" && !serviceToken)
        return res.status(503).json(fail("AI_BOUNDARY_UNCONFIGURED", "Receipt service trust is not configured."));
      let serviceResponse: Response;
      try {
        serviceResponse = await fetch(`${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/v1/receipts/extract`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(serviceToken ? { "x-splitease-service-token": serviceToken } : {}),
          },
          body: JSON.stringify({
            filename,
            mime_type: mimeType,
            content_base64: contentBase64,
            provider: String(req.body?.provider || "fixture"),
          }),
        });
      } catch {
        return res.status(503).json(fail("RECEIPT_SERVICE_UNAVAILABLE", "Receipt processing service is unavailable."));
      }
      const payload = await serviceResponse.json().catch(() => ({}));
      if (!serviceResponse.ok)
        return res
          .status(serviceResponse.status >= 500 ? 503 : serviceResponse.status)
          .json(fail("RECEIPT_PROCESSING_FAILED", payload.detail || "Receipt processing failed."));
      const record = await repositories.receipts.create({
        groupId: group.id,
        ownerId,
        contentHash,
        filename,
        mimeType,
        receiptId: payload.receipt_id,
        status: "ready",
        provider: String(req.body?.provider || "fixture"),
        extraction: payload.extraction,
        approvalHistory: [
          { action: "processed", provider: String(req.body?.provider || "fixture"), at: new Date().toISOString() },
        ],
      });
      await recordActivity(req, group.id, "receipt.processed", `Receipt processed: ${filename}`, record.id);
      return res
        .status(201)
        .json(ok({ record, extraction: payload.extraction, duplicate: Boolean(payload.duplicate) }));
    })
  );
  router.post(
    "/groups/:name/receipts/:id/confirm",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const ownerId = authenticatedUserId(req);
      const record =
        group && ownerId ? await repositories.receipts.findById(String(req.params.id), group.id, ownerId) : null;
      if (!group || !ownerId || !record) return res.status(404).json(fail("RECEIPT_NOT_FOUND", "Receipt not found."));
      const extraction: any = req.body?.extraction || record.extraction;
      const payer = String(req.body?.payer || "");
      const participants = Array.isArray(req.body?.participants) ? req.body.participants.map(String) : [];
      const totalMinor = String(extraction?.total_minor ?? "");
      const lineItems = Array.isArray(extraction?.line_items) ? extraction.line_items : [];
      const lineTotal = lineItems.reduce((sum: bigint, item: any) => sum + BigInt(String(item.amount_minor || 0)), 0n);
      const subtotal = extraction?.subtotal_minor == null ? null : BigInt(String(extraction.subtotal_minor));
      const expected =
        subtotal == null
          ? null
          : subtotal -
            BigInt(String(extraction.discount_minor || 0)) +
            BigInt(String(extraction.tax_minor || 0)) +
            BigInt(String(extraction.tip_minor || 0));
      if (
        !payer ||
        !participants.length ||
        !group.members.includes(payer) ||
        participants.some((member: string) => !group.members.includes(member))
      )
        return res.status(400).json(fail("INVALID_RECEIPT_REVIEW", "Choose a valid payer and participants."));
      if (
        !/^\d+$/.test(totalMinor) ||
        (subtotal != null && lineTotal !== subtotal) ||
        (expected != null && expected !== BigInt(totalMinor))
      )
        return res
          .status(422)
          .json(fail("RECEIPT_NOT_RECONCILED", "Receipt line items, adjustments, and total do not reconcile."));
      const idempotencyKey = String(req.body?.idempotencyKey || `receipt-${record.id}`);
      const request = {
        groupName: group.name,
        description: String(extraction.merchant || record.filename),
        amountMinor: totalMinor,
        currency: String(extraction.currency || "INR"),
        payer,
        splitAmong: participants,
        strategy: "equal" as const,
        idempotencyKey,
      };
      const parsed = createPreciseExpenseSchema.safeParse(request);
      if (!parsed.success)
        return res
          .status(400)
          .json(fail("INVALID_RECEIPT_REVIEW", parsed.error.issues[0]?.message || "Invalid reviewed receipt."));
      const requestHash = createHash("sha256").update(JSON.stringify(parsed.data)).digest("hex");
      const existing = await repositories.preciseExpenses.findByIdempotencyKey(idempotencyKey, ownerId, group.id);
      if (existing) return res.json(ok({ expense: existing, receipt: record, idempotent: true }));
      const allocations = splitEqual(BigInt(totalMinor), participants).map((allocation) => ({
        member: allocation.member,
        amountMinor: allocation.amountMinor.toString(),
      }));
      const expense = await repositories.preciseExpenses.create(
        parsed.data,
        allocations,
        ownerId,
        group.id,
        requestHash
      );
      const updated = await repositories.receipts.update(record.id, group.id, ownerId, {
        approvedAt: new Date().toISOString(),
        approvalHistory: [
          ...(record.approvalHistory || []),
          { action: "approved", expenseId: expense.id, at: new Date().toISOString() },
        ],
      });
      await recordActivity(req, group.id, "receipt.approved", `Receipt approved: ${record.filename}`, expense.id);
      return res.status(201).json(ok({ expense, receipt: updated || record, idempotent: false }));
    })
  );
  router.get(
    "/groups/:name/receipts",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const ownerId = authenticatedUserId(req);
      if (!group || !ownerId) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.json(ok(await repositories.receipts.list(group.id, ownerId)));
    })
  );
  router.get(
    "/groups/:name/receipts/:id/content",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const ownerId = authenticatedUserId(req);
      const record =
        group && ownerId ? await repositories.receipts.findById(String(req.params.id), group.id, ownerId) : null;
      if (!record) return res.status(404).json(fail("RECEIPT_NOT_FOUND", "Receipt not found."));
      const token = process.env.AI_SERVICE_TOKEN;
      try {
        const response = await fetch(
          `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/v1/receipts/${encodeURIComponent(record.receiptId)}/content`,
          { headers: token ? { "x-splitease-service-token": token } : {} }
        );
        if (!response.ok) return res.status(404).json(fail("RECEIPT_NOT_FOUND", "Receipt content not found."));
        res.setHeader("content-type", record.mimeType);
        return res.send(Buffer.from(await response.arrayBuffer()));
      } catch {
        return res.status(503).json(fail("RECEIPT_SERVICE_UNAVAILABLE", "Receipt storage is unavailable."));
      }
    })
  );
  router.delete(
    "/groups/:name/receipts/:id",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const ownerId = authenticatedUserId(req);
      if (!group || !ownerId) return res.status(404).json(fail("RECEIPT_NOT_FOUND", "Receipt not found."));
      const record = await repositories.receipts.remove(String(req.params.id), group.id, ownerId);
      if (!record) return res.status(404).json(fail("RECEIPT_NOT_FOUND", "Receipt not found."));
      const token = process.env.AI_SERVICE_TOKEN;
      try {
        await fetch(
          `${process.env.AI_SERVICE_URL || "http://127.0.0.1:8000"}/v1/receipts/${encodeURIComponent(record.receiptId)}`,
          { method: "DELETE", headers: token ? { "x-splitease-service-token": token } : {} }
        );
      } catch {
        /* metadata deletion remains scoped and safe */
      }
      return res.json(ok({ deleted: true }));
    })
  );
  router.get(
    "/groups/:name/members",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group || !authStore) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const memberships = await authStore.listMembershipsForGroup(group.id);
      return res.json(
        ok({
          groupId: group.id,
          memberships: await Promise.all(
            memberships.map(async (membership) => ({
              ...membership,
              displayName: (await authStore.findUserById(membership.userId))?.displayName || membership.userId,
            }))
          ),
        })
      );
    })
  );
  router.patch(
    "/groups/:name/members/:userId/role",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group || !authStore || !(await canManageGroup(req, group.id)))
        return res.status(403).json(fail("FORBIDDEN", "Only group managers can change roles."));
      const target = await authStore.findMembership(group.id, String(req.params.userId));
      const actor = await membershipFor(req, group.id);
      if (
        !target ||
        !actor ||
        !["administrator", "member"].includes(String(req.body?.role)) ||
        (target.role === "owner" && actor.role !== "owner")
      )
        return res.status(400).json(fail("INVALID_ROLE_CHANGE", "That role change is not allowed."));
      const updated = await authStore.updateMembershipRole(group.id, target.userId, req.body.role);
      await recordActivity(req, group.id, "member.role_changed", "Group member role changed", target.userId);
      return res.json(ok(updated));
    })
  );
  router.delete(
    "/groups/:name/members/:userId",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group || !authStore) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const actor = await membershipFor(req, group.id);
      const target = await authStore.findMembership(group.id, String(req.params.userId));
      if (!actor || !target || (actor.role !== "owner" && actor.role !== "administrator") || target.role === "owner")
        return res.status(403).json(fail("FORBIDDEN", "That member cannot be removed by this actor."));
      const targetUser = await authStore.findUserById(target.userId);
      const memberName = targetUser?.displayName || String(req.body?.memberName || "");
      const memberExpenses = (await repositories.preciseExpenses.list(group.name)).filter(
        (expense) => !expense.reversedAt
      );
      let net = 0n;
      for (const expense of memberExpenses) {
        if (expense.payer === memberName) net += BigInt(expense.amountMinor);
        const allocation = expense.allocations.find((item) => item.member === memberName);
        if (allocation) net -= BigInt(allocation.amountMinor);
      }
      if (net !== 0n)
        return res.status(409).json(fail("OUTSTANDING_BALANCE", "Member removal requires a zero outstanding balance."));
      const removed = await authStore.removeMembership(group.id, target.userId);
      await recordActivity(req, group.id, "member.removed", "Group member removed", target.userId);
      return res.json(ok(removed));
    })
  );
  router.post(
    "/groups/:name/invitations",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const inviterId = authenticatedUserId(req);
      if (!group || !authStore || !inviterId || !(await canManageGroup(req, group.id)))
        return res.status(403).json(fail("FORBIDDEN", "Only group owners and administrators can invite members."));
      const token = newToken();
      const expiresAt = Date.now() + Math.min(7, Math.max(1, Number(req.body?.days) || 7)) * 24 * 60 * 60 * 1000;
      await authStore.createInvitation(group.id, inviterId, hashInvitationToken(token), expiresAt);
      return res.status(201).json(ok({ inviteToken: token, expiresAt, delivery: "link" }));
    })
  );
  router.post(
    "/invitations/accept",
    asyncRoute(async (req, res) => {
      const current = authenticatedUserId(req);
      const token = String(req.body?.token || "");
      if (!current || !authStore || !token)
        return res.status(400).json(fail("INVALID_INVITATION", "An invitation token is required."));
      const invitation = await authStore.findInvitation(hashInvitationToken(token));
      if (!invitation)
        return res.status(410).json(fail("INVITATION_EXPIRED", "This invitation is expired or revoked."));
      const accepted = await authStore.acceptInvitation(invitation.id, current);
      if (!accepted) return res.status(410).json(fail("INVITATION_EXPIRED", "This invitation is expired or revoked."));
      const membership = await authStore.addMembership(invitation.groupId, current, "member");
      const invitedUser = await authStore.findUserById(current);
      if (invitedUser) await repositories.groups.addMember(invitation.groupId, invitedUser.displayName);
      return res.status(201).json(ok({ membership }));
    })
  );
  router.post(
    "/invitations/:id/revoke",
    asyncRoute(async (req, res) => {
      const invitationId = String(req.params.id);
      const current = authenticatedUserId(req);
      if (!authStore || !current) return res.status(404).json(fail("INVITATION_NOT_FOUND", "Invitation not found."));
      const invitation = await authStore.findInvitationById(invitationId);
      if (!invitation || !(await canManageGroup(req, invitation.groupId)))
        return res.status(404).json(fail("INVITATION_NOT_FOUND", "Invitation not found."));
      await authStore.revokeInvitation(invitationId);
      return res.json(ok({ revoked: true }));
    })
  );
  router.get(
    "/groups/:name/activity",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.json(ok(await repositories.activity.list(group.id)));
    })
  );
  router.get(
    "/notifications",
    asyncRoute(async (req, res) => res.json(ok(await repositories.notifications.list(authenticatedUserId(req) || ""))))
  );
  router.post(
    "/notifications/:id/read",
    asyncRoute(async (req, res) => {
      const item = await repositories.notifications.markRead(String(req.params.id), authenticatedUserId(req) || "");
      if (!item) return res.status(404).json(fail("NOTIFICATION_NOT_FOUND", "Notification not found."));
      return res.json(ok(item));
    })
  );
  router.get(
    "/groups/:name/recurring",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.json(ok(await repositories.recurring.list(group.id)));
    })
  );
  router.post(
    "/groups/:name/recurring",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const parsed = createRecurringExpenseSchema.safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json(fail("INVALID_RECURRING_EXPENSE", parsed.error.issues[0]?.message || "Invalid recurring expense."));
      if (
        !group.members.includes(parsed.data.payer) ||
        parsed.data.splitAmong.some((member) => !group.members.includes(member))
      )
        return res.status(400).json(fail("INVALID_MEMBER", "Recurring expense members must belong to the group."));
      const item = await repositories.recurring.create(parsed.data, group.id);
      await recordActivity(
        req,
        group.id,
        "recurring.created",
        `Recurring expense created: ${item.description}`,
        item.id
      );
      return res.status(201).json(ok(item));
    })
  );
  router.post(
    "/groups/:name/recurring/:id/toggle",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const item = (await repositories.recurring.list(group.id)).find((entry) => entry.id === String(req.params.id));
      if (!item) return res.status(404).json(fail("RECURRING_NOT_FOUND", "Recurring expense not found."));
      return res.json(ok(await repositories.recurring.toggle(item.id, Boolean(req.body?.paused))));
    })
  );
  router.post(
    "/groups/:name/recurring/:id/generate",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      const item =
        group && (await repositories.recurring.list(group.id)).find((entry) => entry.id === String(req.params.id));
      if (!group || !item) return res.status(404).json(fail("RECURRING_NOT_FOUND", "Recurring expense not found."));
      if (item.pausedAt)
        return res
          .status(409)
          .json(fail("RECURRING_PAUSED", "Resume the recurring expense before generating an occurrence."));
      const input: any = {
        groupName: group.name,
        description: item.description,
        amountMinor: item.amountMinor,
        currency: item.currency,
        payer: item.payer,
        splitAmong: item.splitAmong,
        strategy: "equal",
        idempotencyKey: `recurring-${item.id}-${item.nextOccurrence}`,
      };
      const total = BigInt(item.amountMinor);
      const allocations = splitEqual(total, item.splitAmong).map((allocation) => ({
        member: allocation.member,
        amountMinor: allocation.amountMinor.toString(),
      }));
      const existing = await repositories.preciseExpenses.findByIdempotencyKey(
        input.idempotencyKey,
        authenticatedUserId(req),
        group.id
      );
      const expense =
        existing ||
        (await repositories.preciseExpenses.create(
          input,
          allocations,
          authenticatedUserId(req),
          group.id,
          createHash("sha256").update(JSON.stringify(input)).digest("hex")
        ));
      await repositories.recurring.advance(item.id);
      await recordActivity(
        req,
        group.id,
        "recurring.generated",
        `Recurring expense generated: ${item.description}`,
        expense.id
      );
      return res.status(existing ? 200 : 201).json(ok(expense));
    })
  );
  router.get(
    "/expenses",
    asyncRoute(async (req, res) => {
      let expenses = await repositories.expenses.list(
        typeof req.query.groupName === "string" ? req.query.groupName : undefined
      );
      const query = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
      if (query)
        expenses = expenses.filter((expense) =>
          `${expense.description} ${expense.payer}`.toLowerCase().includes(query)
        );
      expenses.sort((a, b) =>
        req.query.sort === "amount" ? b.amount - a.amount : b.createdAt.localeCompare(a.createdAt)
      );
      if (req.query.page || req.query.pageSize) {
        const page = Math.max(1, Number(req.query.page) || 1);
        const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 25));
        const start = (page - 1) * pageSize;
        return res.json(ok({ items: expenses.slice(start, start + pageSize), page, pageSize, total: expenses.length }));
      }
      return res.json(ok(expenses));
    })
  );
  router.post(
    "/expenses",
    asyncRoute(async (req, res) => {
      const parsed = createExpenseSchema.safeParse(req.body);
      if (!parsed.success)
        return res.status(400).json(fail("INVALID_EXPENSE", parsed.error.issues[0]?.message || "Invalid expense."));
      const group = await accessibleGroup(req, parsed.data.groupName);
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
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      return res.json(ok(await repositories.preciseExpenses.list(group.name)));
    })
  );
  router.get(
    "/groups/:name/precise-summary",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const expenses = (await repositories.preciseExpenses.list(group.name)).filter((expense) => !expense.reversedAt);
      const currencies = [...new Set(expenses.map((expense) => expense.currency))];
      const summaries: Record<string, unknown> = {};
      for (const currency of currencies) {
        const balances = Object.fromEntries(
          group.members.map((member) => [member, { paidMinor: 0n, shareMinor: 0n, netMinor: 0n }])
        ) as Record<string, { paidMinor: bigint; shareMinor: bigint; netMinor: bigint }>;
        for (const expense of expenses.filter((item) => item.currency === currency)) {
          balances[expense.payer]!.paidMinor += BigInt(expense.amountMinor);
          for (const allocation of expense.allocations)
            balances[allocation.member]!.shareMinor += BigInt(allocation.amountMinor);
        }
        for (const balance of Object.values(balances)) balance.netMinor = balance.paidMinor - balance.shareMinor;
        const creditors = Object.entries(balances)
          .filter(([, balance]) => balance.netMinor > 0n)
          .map(([member, balance]) => ({ member, amount: balance.netMinor }));
        const debtors = Object.entries(balances)
          .filter(([, balance]) => balance.netMinor < 0n)
          .map(([member, balance]) => ({ member, amount: -balance.netMinor }));
        const settlements: { from: string; to: string; amountMinor: string }[] = [];
        let creditorIndex = 0;
        let debtorIndex = 0;
        while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
          const creditor = creditors[creditorIndex]!;
          const debtor = debtors[debtorIndex]!;
          const amount = creditor.amount < debtor.amount ? creditor.amount : debtor.amount;
          settlements.push({ from: debtor.member, to: creditor.member, amountMinor: amount.toString() });
          creditor.amount -= amount;
          debtor.amount -= amount;
          if (creditor.amount === 0n) creditorIndex++;
          if (debtor.amount === 0n) debtorIndex++;
        }
        summaries[currency] = {
          balances: Object.fromEntries(
            Object.entries(balances).map(([member, balance]) => [
              member,
              {
                paidMinor: balance.paidMinor.toString(),
                shareMinor: balance.shareMinor.toString(),
                netMinor: balance.netMinor.toString(),
              },
            ])
          ),
          settlements,
        };
      }
      return res.json(ok({ group, expenses, currencies: summaries }));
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
      const group = await accessibleGroup(req, input.groupName);
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      if (!group.members.includes(input.payer)) return res.status(400).json(fail("INVALID_PAYER", "Invalid payer."));
      if (input.splitAmong.some((member) => !group.members.includes(member)))
        return res.status(400).json(fail("INVALID_PARTICIPANT", "Choose valid split members."));
      const ownerId = authenticatedUserId(req);
      const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      if (input.idempotencyKey) {
        const existing = await repositories.preciseExpenses.findByIdempotencyKey(
          input.idempotencyKey,
          ownerId,
          group.id
        );
        if (existing) {
          if ((existing as any).requestHash !== requestHash)
            return res
              .status(409)
              .json(fail("IDEMPOTENCY_CONFLICT", "The idempotency key was already used for a different request."));
          return res.status(200).json(ok(existing));
        }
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
        const expense = await repositories.preciseExpenses.create(
          input,
          allocations.map((allocation) => ({
            member: allocation.member,
            amountMinor: allocation.amountMinor.toString(),
          })),
          ownerId,
          group.id,
          requestHash
        );
        await recordActivity(req, group.id, "expense.created", `Expense created: ${expense.description}`, expense.id);
        return res.status(201).json(ok(expense));
      } catch (error: any) {
        return res.status(400).json(fail("INVALID_ALLOCATION", error.message || "Allocation is invalid."));
      }
    })
  );
  router.post(
    "/precise-expenses/:id/reverse",
    asyncRoute(async (req, res) => {
      const expense = await repositories.preciseExpenses.reverse(String(req.params.id));
      if (!expense) return res.status(404).json(fail("EXPENSE_NOT_FOUND", "Expense not found."));
      if (expense.groupId)
        await recordActivity(req, expense.groupId, "expense.reversed", "Expense reversed", expense.id);
      return res.json(ok(expense));
    })
  );
  router.get(
    "/groups/:name/settlements",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const range = dateRange(req);
      return res.json(
        ok((await repositories.settlements.list(group.id)).filter((item) => inRange(item.createdAt, range)))
      );
    })
  );
  router.post(
    "/settlements",
    asyncRoute(async (req, res) => {
      const parsed = createPreciseSettlementSchema.safeParse(req.body);
      if (!parsed.success)
        return res
          .status(400)
          .json(fail("INVALID_SETTLEMENT", parsed.error.issues[0]?.message || "Invalid settlement."));
      const input = parsed.data;
      const group = await accessibleGroup(req, input.groupName);
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      if (input.from === input.to || !group.members.includes(input.from) || !group.members.includes(input.to))
        return res
          .status(400)
          .json(fail("INVALID_SETTLEMENT_PARTIES", "Settlement parties must be distinct group members."));
      const expenses = (await repositories.preciseExpenses.list(group.name)).filter(
        (expense) => expense.currency === input.currency && !expense.reversedAt
      );
      if (expenses.length) {
        const net = new Map(group.members.map((member) => [member, 0n]));
        for (const expense of expenses) {
          net.set(expense.payer, (net.get(expense.payer) || 0n) + BigInt(expense.amountMinor));
          for (const allocation of expense.allocations)
            net.set(allocation.member, (net.get(allocation.member) || 0n) - BigInt(allocation.amountMinor));
        }
        const active = (await repositories.settlements.list(group.id)).filter(
          (item) => item.currency === input.currency && item.status !== "reversed"
        );
        const priorOutgoing = active
          .filter((item) => item.from === input.from)
          .reduce((sum, item) => sum + BigInt(item.amountMinor), 0n);
        const outstanding = -(net.get(input.from) || 0n) - priorOutgoing;
        if (outstanding <= 0n || BigInt(input.amountMinor) > outstanding)
          return res.status(409).json(fail("OVER_SETTLEMENT", "Settlement exceeds the member's outstanding balance."));
      }
      const ownerId = authenticatedUserId(req);
      const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
      if (input.idempotencyKey) {
        const existing = await repositories.settlements.findByIdempotencyKey(input.idempotencyKey, ownerId, group.id);
        if (existing) {
          if ((existing as any).requestHash !== requestHash)
            return res
              .status(409)
              .json(fail("IDEMPOTENCY_CONFLICT", "The idempotency key was already used for a different settlement."));
          return res.json(ok(existing));
        }
      }
      let settlement;
      try {
        settlement = repositories.settlements.createAtomic
          ? await repositories.settlements.createAtomic(input, group.id, ownerId, requestHash)
          : await repositories.settlements.create(input, group.id, ownerId, requestHash);
      } catch (error: any) {
        if (error.code === "OVER_SETTLEMENT" || error.code === "IDEMPOTENCY_CONFLICT")
          return res.status(409).json(fail(error.code, error.message));
        throw error;
      }
      await recordActivity(
        req,
        group.id,
        "settlement.created",
        `Settlement recorded: ${input.amountMinor} ${input.currency}`,
        settlement.id
      );
      return res.status(201).json(ok(settlement));
    })
  );
  router.post(
    "/settlements/:id/confirm",
    asyncRoute(async (req, res) => {
      const existing = await repositories.settlements.findById(String(req.params.id));
      if (
        !existing ||
        (authRequired &&
          (!authStore || !(await authStore.findMembership(existing.groupId, authenticatedUserId(req) || ""))))
      )
        return res.status(404).json(fail("SETTLEMENT_NOT_FOUND", "Settlement not found."));
      const settlement = await repositories.settlements.confirm(String(req.params.id));
      if (!settlement) return res.status(404).json(fail("SETTLEMENT_NOT_FOUND", "Settlement not found."));
      await recordActivity(req, settlement.groupId, "settlement.confirmed", "Settlement confirmed", settlement.id);
      return res.json(ok(settlement));
    })
  );
  router.post(
    "/settlements/:id/reverse",
    asyncRoute(async (req, res) => {
      const existing = await repositories.settlements.findById(String(req.params.id));
      if (
        !existing ||
        (authRequired &&
          (!authStore || !(await authStore.findMembership(existing.groupId, authenticatedUserId(req) || ""))))
      )
        return res.status(404).json(fail("SETTLEMENT_NOT_FOUND", "Settlement not found."));
      const settlement = await repositories.settlements.reverse(String(req.params.id));
      if (!settlement) return res.status(404).json(fail("SETTLEMENT_NOT_FOUND", "Settlement not found."));
      await recordActivity(req, settlement.groupId, "settlement.reversed", "Settlement reversed", settlement.id);
      return res.json(ok(settlement));
    })
  );
  router.get(
    "/groups/:name/summary",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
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
  router.get(
    "/groups/:name/reports",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const range = dateRange(req);
      const precise = (await repositories.preciseExpenses.list(group.name)).filter((item) =>
        inRange(item.createdAt, range)
      );
      const settlements = (await repositories.settlements.list(group.id)).filter((item) =>
        inRange(item.createdAt, range)
      );
      const contributions: Record<string, { paidMinor: string; allocatedMinor: string; netMinor: string }> =
        Object.fromEntries(
          group.members.map((member) => [member, { paidMinor: "0", allocatedMinor: "0", netMinor: "0" }])
        );
      for (const expense of precise) {
        if (expense.reversedAt) continue;
        const row = contributions[expense.payer] || { paidMinor: "0", allocatedMinor: "0", netMinor: "0" };
        row.paidMinor = (BigInt(row.paidMinor) + BigInt(expense.amountMinor)).toString();
        contributions[expense.payer] = row;
        for (const allocation of expense.allocations) {
          const member = contributions[allocation.member] || { paidMinor: "0", allocatedMinor: "0", netMinor: "0" };
          member.allocatedMinor = (BigInt(member.allocatedMinor) + BigInt(allocation.amountMinor)).toString();
          contributions[allocation.member] = member;
        }
      }
      for (const row of Object.values(contributions))
        row.netMinor = (BigInt(row.paidMinor) - BigInt(row.allocatedMinor)).toString();
      return res.json(
        ok({
          group,
          from: req.query.from || null,
          to: req.query.to || null,
          expenses: precise,
          settlements,
          contributions,
        })
      );
    })
  );
  router.get(
    "/groups/:name/expenses.csv",
    asyncRoute(async (req, res) => {
      const group = await accessibleGroup(req, String(req.params.name));
      if (!group) return res.status(404).json(fail("GROUP_NOT_FOUND", "Group not found."));
      const escape = (value: string | number) => {
        const text = String(value);
        const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
        return `"${safe.replaceAll('"', '""')}"`;
      };
      const range = dateRange(req);
      const expenses = (await repositories.expenses.list(group.name)).filter((expense) =>
        inRange(expense.createdAt, range)
      );
      const lines = ["description,amount,payer,participants,createdAt"];
      for (const expense of expenses)
        lines.push(
          [expense.description, expense.amount, expense.payer, expense.splitAmong.join("; "), expense.createdAt]
            .map(escape)
            .join(",")
        );
      res
        .type("text/csv")
        .setHeader(
          "Content-Disposition",
          `attachment; filename="${group.name.replace(/[^a-z0-9_-]/gi, "_")}-expenses.csv"`
        );
      return res.send(`${lines.join("\n")}\n`);
    })
  );
  app.use("/api/v1", router);
  app.use((req, res) => res.status(404).json(fail("NOT_FOUND", "Not found.")));
  app.use((error: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = error.message === "Origin is not allowed by CORS." ? 403 : error.status || 500;
    res
      .status(status)
      .json(
        fail(
          status === 403 ? "CORS_DENIED" : error.code || "INTERNAL_ERROR",
          status === 403 || status === 400 ? error.message : "Internal server error."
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
    `splitease.sid=${session.token}; Max-Age=${SESSION_TTL_MS / 1000}; Path=/; HttpOnly; SameSite=Lax${secure}`,
    `splitease.csrf=${csrfToken}; Max-Age=${SESSION_TTL_MS / 1000}; Path=/; SameSite=Lax${secure}`,
  ]);
  return { user, csrfToken };
}
