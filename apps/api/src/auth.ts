import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import mongoose, { Schema } from "mongoose";

const scrypt = promisify(scryptCallback);
export const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14;
export type User = { id: string; email: string; displayName: string; createdAt: string };
export type Session = {
  id?: string;
  token: string;
  userId: string;
  csrfToken: string;
  expiresAt: number;
  createdAt?: string;
};
export type MembershipRole = "owner" | "administrator" | "member";
export type Membership = { id: string; groupId: string; userId: string; role: MembershipRole; createdAt: string };
export type Invitation = {
  id: string;
  groupId: string;
  inviterId: string;
  tokenHash: string;
  expiresAt: number;
  revokedAt?: string;
  acceptedBy?: string;
};

export interface AuthStore {
  createUser(email: string, displayName: string, passwordHash: string): Promise<User>;
  findUserByEmail(email: string): Promise<(User & { passwordHash: string }) | null>;
  findUserById(id: string): Promise<User | null>;
  updateUserProfile(id: string, displayName: string): Promise<User | null>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
  createSession(userId: string, csrfToken: string, expiresAt: number): Promise<Session>;
  findSession(token: string): Promise<Session | null>;
  deleteSession(token: string): Promise<void>;
  listSessions(userId: string): Promise<Array<Omit<Session, "token" | "csrfToken">>>;
  deleteSessionById(id: string, userId: string): Promise<boolean>;
  deleteOtherSessions(userId: string, currentToken: string): Promise<void>;
  addMembership(groupId: string, userId: string, role: MembershipRole): Promise<Membership>;
  listMembershipsForUser(userId: string): Promise<Membership[]>;
  listMembershipsForGroup(groupId: string): Promise<Membership[]>;
  findMembership(groupId: string, userId: string): Promise<Membership | null>;
  updateMembershipRole(groupId: string, userId: string, role: MembershipRole): Promise<Membership | null>;
  removeMembership(groupId: string, userId: string): Promise<Membership | null>;
  createInvitation(groupId: string, inviterId: string, tokenHash: string, expiresAt: number): Promise<Invitation>;
  findInvitation(tokenHash: string): Promise<Invitation | null>;
  findInvitationById(id: string): Promise<Invitation | null>;
  acceptInvitation(id: string, userId: string): Promise<Invitation | null>;
  revokeInvitation(id: string): Promise<void>;
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}
export async function hashPassword(password: string) {
  if (password.length < 12) throw new Error("Password must contain at least 12 characters.");
  const salt = randomBytes(16).toString("hex");
  const params = { N: 32768, r: 8, p: 1 };
  const derived = (await (scrypt as any)(password, salt, 64, { ...params, maxmem: 64 * 1024 * 1024 })) as Buffer;
  return `scrypt$v2$N=${params.N},r=${params.r},p=${params.p}$${salt}$${derived.toString("hex")}`;
}
export async function verifyPassword(password: string, encoded: string) {
  const parts = encoded.split("$");
  const legacy = parts[1]?.startsWith("N=");
  const [, versionOrParams, paramsOrSalt, saltOrExpected, expectedMaybe] = parts;
  const params = legacy ? versionOrParams : paramsOrSalt;
  const salt = legacy ? paramsOrSalt : saltOrExpected;
  const expectedHex = legacy ? saltOrExpected : expectedMaybe;
  if (!params || !salt || !expectedHex) return false;
  const values = Object.fromEntries(params.split(",").map((item) => item.split("=") as [string, string]));
  const N = Number(values.N);
  const r = Number(values.r);
  const p = Number(values.p);
  if (![N, r, p].every(Number.isInteger) || N < 16384 || r < 1 || p < 1) return false;
  const derived = (await (scrypt as any)(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 })) as Buffer;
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
  memberships = new Map<string, Membership>();
  invitations = new Map<string, Invitation>();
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
    const { passwordHash: _passwordHash, ...safe } = user;
    return safe;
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
  async updateUserProfile(id: string, displayName: string) {
    const user = this.users.get(id);
    if (!user) return null;
    user.displayName = displayName;
    const { passwordHash: _passwordHash, ...safe } = user;
    return safe;
  }
  async updatePassword(id: string, passwordHash: string) {
    const user = this.users.get(id);
    if (user) user.passwordHash = passwordHash;
  }
  async createSession(userId: string, csrfToken: string, expiresAt: number) {
    const token = newToken();
    const session = { id: newToken(), token, userId, csrfToken, expiresAt, createdAt: new Date().toISOString() };
    this.sessions.set(hashInvitationToken(token), session);
    return session;
  }
  async findSession(token: string) {
    const key = hashInvitationToken(token);
    const session = this.sessions.get(key);
    if (!session || session.expiresAt < Date.now()) {
      this.sessions.delete(key);
      return null;
    }
    return session;
  }
  async deleteSession(token: string) {
    this.sessions.delete(hashInvitationToken(token));
  }
  async listSessions(userId: string) {
    return [...this.sessions.values()]
      .filter((session) => session.userId === userId && session.expiresAt > Date.now())
      .map(({ token: _token, csrfToken: _csrf, ...safe }) => safe);
  }
  async deleteSessionById(id: string, userId: string) {
    for (const [key, session] of this.sessions) {
      if (session.id === id && session.userId === userId) {
        this.sessions.delete(key);
        return true;
      }
    }
    return false;
  }
  async deleteOtherSessions(userId: string, currentToken: string) {
    for (const [key, session] of this.sessions)
      if (session.userId === userId && session.token !== currentToken) this.sessions.delete(key);
  }
  async addMembership(groupId: string, userId: string, role: MembershipRole) {
    const membership = { id: newToken(), groupId, userId, role, createdAt: new Date().toISOString() };
    this.memberships.set(membership.id, membership);
    return membership;
  }
  async listMembershipsForUser(userId: string) {
    return [...this.memberships.values()].filter((membership) => membership.userId === userId);
  }
  async listMembershipsForGroup(groupId: string) {
    return [...this.memberships.values()].filter((membership) => membership.groupId === groupId);
  }
  async findMembership(groupId: string, userId: string) {
    return (
      [...this.memberships.values()].find(
        (membership) => membership.groupId === groupId && membership.userId === userId
      ) ?? null
    );
  }
  async updateMembershipRole(groupId: string, userId: string, role: MembershipRole) {
    const membership = [...this.memberships.values()].find(
      (item) => item.groupId === groupId && item.userId === userId
    );
    if (!membership) return null;
    membership.role = role;
    return membership;
  }
  async removeMembership(groupId: string, userId: string) {
    const membership = [...this.memberships.values()].find(
      (item) => item.groupId === groupId && item.userId === userId
    );
    if (!membership) return null;
    this.memberships.delete(membership.id);
    return membership;
  }
  async createInvitation(groupId: string, inviterId: string, tokenHash: string, expiresAt: number) {
    const invitation = { id: newToken(), groupId, inviterId, tokenHash, expiresAt };
    this.invitations.set(invitation.id, invitation);
    return invitation;
  }
  async findInvitation(tokenHash: string) {
    return (
      [...this.invitations.values()].find(
        (invitation) => invitation.tokenHash === tokenHash && !invitation.revokedAt && invitation.expiresAt > Date.now()
      ) ?? null
    );
  }
  async findInvitationById(id: string) {
    return this.invitations.get(id) ?? null;
  }
  async acceptInvitation(id: string, userId: string) {
    const invitation = this.invitations.get(id);
    if (!invitation || invitation.revokedAt || invitation.expiresAt <= Date.now()) return null;
    invitation.acceptedBy = userId;
    invitation.revokedAt = new Date().toISOString();
    return invitation;
  }
  async revokeInvitation(id: string) {
    const invitation = this.invitations.get(id);
    if (invitation) invitation.revokedAt = new Date().toISOString();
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
        tokenHash: { type: String, required: true, unique: true, index: true },
        userId: { type: String, required: true, index: true },
        csrfToken: String,
        expiresAt: { type: Date, index: { expires: 0 } },
        createdAt: { type: Date, default: Date.now },
      },
      { collection: "sessions" }
    )
  );
const membershipModel: any =
  mongoose.models.SplitEaseMembership ||
  mongoose.model(
    "SplitEaseMembership",
    new Schema(
      {
        groupId: { type: String, required: true, index: true },
        userId: { type: String, required: true, index: true },
        role: { type: String, enum: ["owner", "administrator", "member"], required: true },
      },
      { timestamps: true, collection: "group_memberships" }
    )
  );
const invitationModel: any =
  mongoose.models.SplitEaseInvitation ||
  mongoose.model(
    "SplitEaseInvitation",
    new Schema(
      {
        groupId: { type: String, required: true, index: true },
        inviterId: { type: String, required: true },
        tokenHash: { type: String, required: true, unique: true, index: true },
        expiresAt: { type: Date, required: true, index: { expires: 0 } },
        revokedAt: Date,
        acceptedBy: String,
      },
      { collection: "group_invitations" }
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
  updateUserProfile: async (id, displayName) => {
    const value = await userModel.findByIdAndUpdate(id, { displayName }, { new: true }).lean();
    return value ? safeUser(value) : null;
  },
  updatePassword: async (id, passwordHash) => {
    await userModel.findByIdAndUpdate(id, { passwordHash });
  },
  createSession: async (userId, csrfToken, expiresAt) => {
    const token = newToken();
    await sessionModel.create({
      tokenHash: hashInvitationToken(token),
      userId,
      csrfToken,
      expiresAt: new Date(expiresAt),
    });
    const value = await sessionModel.findOne({ tokenHash: hashInvitationToken(token) }).lean();
    return {
      id: value ? String(value._id) : undefined,
      token,
      userId,
      csrfToken,
      expiresAt,
      createdAt: new Date().toISOString(),
    };
  },
  findSession: async (token) => {
    const value = await sessionModel.findOne({ tokenHash: hashInvitationToken(token) }).lean();
    return value && new Date(value.expiresAt).getTime() > Date.now()
      ? {
          id: String(value._id),
          token,
          userId: value.userId,
          csrfToken: value.csrfToken,
          expiresAt: new Date(value.expiresAt).getTime(),
          createdAt: value.createdAt ? new Date(value.createdAt).toISOString() : undefined,
        }
      : null;
  },
  deleteSession: async (token) => {
    await sessionModel.deleteOne({ tokenHash: hashInvitationToken(token) });
  },
  listSessions: async (userId) =>
    (
      await sessionModel
        .find({ userId, expiresAt: { $gt: new Date() } })
        .sort({ createdAt: -1 })
        .lean()
    ).map((value: any) => ({
      id: String(value._id),
      userId: value.userId,
      expiresAt: new Date(value.expiresAt).getTime(),
      createdAt: value.createdAt ? new Date(value.createdAt).toISOString() : undefined,
    })),
  deleteSessionById: async (id, userId) => Boolean(await sessionModel.deleteOne({ _id: id, userId })),
  deleteOtherSessions: async (userId, currentToken) => {
    await sessionModel.deleteMany({ userId, tokenHash: { $ne: hashInvitationToken(currentToken) } });
  },
  addMembership: async (groupId, userId, role) => {
    const value = await membershipModel.create({ groupId, userId, role });
    return { id: String(value._id), groupId, userId, role, createdAt: new Date(value.createdAt).toISOString() };
  },
  listMembershipsForUser: async (userId) =>
    (await membershipModel.find({ userId }).lean()).map((value: any) => ({
      id: String(value._id),
      groupId: value.groupId,
      userId: value.userId,
      role: value.role,
      createdAt: new Date(value.createdAt).toISOString(),
    })),
  listMembershipsForGroup: async (groupId) =>
    (await membershipModel.find({ groupId }).lean()).map((value: any) => ({
      id: String(value._id),
      groupId: value.groupId,
      userId: value.userId,
      role: value.role,
      createdAt: new Date(value.createdAt).toISOString(),
    })),
  findMembership: async (groupId, userId) => {
    const value = await membershipModel.findOne({ groupId, userId }).lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          userId: value.userId,
          role: value.role,
          createdAt: new Date(value.createdAt).toISOString(),
        }
      : null;
  },
  updateMembershipRole: async (groupId, userId, role) => {
    const value = await membershipModel.findOneAndUpdate({ groupId, userId }, { role }, { new: true }).lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          userId: value.userId,
          role: value.role,
          createdAt: new Date(value.createdAt).toISOString(),
        }
      : null;
  },
  removeMembership: async (groupId, userId) => {
    const value = await membershipModel.findOneAndDelete({ groupId, userId }).lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          userId: value.userId,
          role: value.role,
          createdAt: new Date(value.createdAt).toISOString(),
        }
      : null;
  },
  createInvitation: async (groupId, inviterId, tokenHash, expiresAt) => {
    const value = await invitationModel.create({ groupId, inviterId, tokenHash, expiresAt: new Date(expiresAt) });
    return { id: String(value._id), groupId, inviterId, tokenHash, expiresAt };
  },
  findInvitation: async (tokenHash) => {
    const value = await invitationModel
      .findOne({ tokenHash, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } })
      .lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          inviterId: value.inviterId,
          tokenHash: value.tokenHash,
          expiresAt: new Date(value.expiresAt).getTime(),
        }
      : null;
  },
  findInvitationById: async (id) => {
    const value = await invitationModel.findById(id).lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          inviterId: value.inviterId,
          tokenHash: value.tokenHash,
          expiresAt: new Date(value.expiresAt).getTime(),
          revokedAt: value.revokedAt?.toISOString(),
          acceptedBy: value.acceptedBy,
        }
      : null;
  },
  acceptInvitation: async (id, userId) => {
    const value = await invitationModel
      .findOneAndUpdate(
        { _id: id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
        { revokedAt: new Date(), acceptedBy: userId },
        { new: true }
      )
      .lean();
    return value
      ? {
          id: String(value._id),
          groupId: value.groupId,
          inviterId: value.inviterId,
          tokenHash: value.tokenHash,
          expiresAt: new Date(value.expiresAt).getTime(),
          revokedAt: value.revokedAt?.toISOString(),
          acceptedBy: value.acceptedBy,
        }
      : null;
  },
  revokeInvitation: async (id) => {
    await invitationModel.updateOne({ _id: id }, { revokedAt: new Date() });
  },
};
