import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import mongoose, { Schema } from "mongoose";

const scrypt = promisify(scryptCallback);
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
export type User = { id: string; email: string; displayName: string; createdAt: string };
export type Session = { id: string; userId: string; csrfToken: string; expiresAt: number };

export interface AuthStore {
  createUser(email: string, displayName: string, passwordHash: string): Promise<User>;
  findUserByEmail(email: string): Promise<(User & { passwordHash: string }) | null>;
  findUserById(id: string): Promise<User | null>;
  createSession(userId: string, csrfToken: string, expiresAt: number): Promise<Session>;
  findSession(id: string): Promise<Session | null>;
  deleteSession(id: string): Promise<void>;
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
export async function hashPassword(password: string) {
  if (password.length < 12) throw new Error("Password must contain at least 12 characters.");
  const salt = randomBytes(16).toString("hex");
  const derived = (await (scrypt as any)(password, salt, 64, { N: 16384, r: 8, p: 1 })) as Buffer;
  return `scrypt$N=16384,r=8,p=1$${salt}$${derived.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const [, params, salt, expectedHex] = encoded.split("$");
  if (!params || !salt || !expectedHex) return false;
  const derived = (await (scrypt as any)(password, salt, 64, { N: 16384, r: 8, p: 1 })) as Buffer;
  const expected = Buffer.from(expectedHex, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
export function hashInvitationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export function newToken() {
  return randomBytes(32).toString("base64url");
}

export class MemoryAuthStore implements AuthStore {
  users = new Map<string, User & { passwordHash: string }>();
  sessions = new Map<string, Session>();
  async createUser(email: string, displayName: string, passwordHash: string) {
    if ([...this.users.values()].some((user) => user.email === email))
      throw Object.assign(new Error("Account already exists."), { code: "EMAIL_EXISTS" });
    const user = {
      id: randomBytes(16).toString("hex"),
      email,
      displayName,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    return user;
  }
  async findUserByEmail(email: string) {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }
  async findUserById(id: string) {
    const user = this.users.get(id);
    if (!user) return null;
    const { passwordHash: _passwordHash, ...safe } = user;
    return safe;
  }
  async createSession(userId: string, csrfToken: string, expiresAt: number) {
    const session = { id: newToken(), userId, csrfToken, expiresAt };
    this.sessions.set(session.id, session);
    return session;
  }
  async findSession(id: string) {
    const session = this.sessions.get(id);
    if (!session || session.expiresAt < Date.now()) {
      this.sessions.delete(id);
      return null;
    }
    return session;
  }
  async deleteSession(id: string) {
    this.sessions.delete(id);
  }
}

const userModel: any =
  mongoose.models.SplitEaseUser ||
  mongoose.model(
    "SplitEaseUser",
    new Schema(
      {
        email: { type: String, unique: true, required: true, index: true },
        displayName: { type: String, required: true },
        passwordHash: { type: String, required: true },
      },
      { timestamps: true, collection: "users" }
    )
  );
const sessionModel: any =
  mongoose.models.SplitEaseSession ||
  mongoose.model(
    "SplitEaseSession",
    new Schema(
      {
        userId: { type: String, required: true, index: true },
        csrfToken: String,
        expiresAt: { type: Date, index: { expires: 0 } },
      },
      { collection: "sessions" }
    )
  );
const safeUser = (value: any): User => ({
  id: String(value._id),
  email: value.email,
  displayName: value.displayName,
  createdAt: new Date(value.createdAt).toISOString(),
});
export const mongoAuthStore: AuthStore = {
  createUser: async (email, displayName, passwordHash) =>
    safeUser(await userModel.create({ email, displayName, passwordHash })),
  findUserByEmail: async (email) => {
    const value = await userModel.findOne({ email }).lean();
    return value ? { ...safeUser(value), passwordHash: value.passwordHash } : null;
  },
  findUserById: async (id) => {
    const value = await userModel.findById(id).lean();
    return value ? safeUser(value) : null;
  },
  createSession: async (userId, csrfToken, expiresAt) => {
    const value = await sessionModel.create({ userId, csrfToken, expiresAt: new Date(expiresAt) });
    return { id: String(value._id), userId, csrfToken, expiresAt };
  },
  findSession: async (id) => {
    const value = await sessionModel.findById(id).lean();
    return value && new Date(value.expiresAt).getTime() > Date.now()
      ? {
          id: String(value._id),
          userId: value.userId,
          csrfToken: value.csrfToken,
          expiresAt: new Date(value.expiresAt).getTime(),
        }
      : null;
  },
  deleteSession: async (id) => {
    await sessionModel.deleteOne({ _id: id });
  },
};
