import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApiApp } from "../src/app.js";
import { MemoryAuthStore } from "../src/auth.js";
import { MemoryRepositories } from "../src/repositories.js";

function cookieValue(response: Response, name: string) {
  const header = response.headers.get("set-cookie") || "";
  const match = header.match(new RegExp(`${name}=([^;]+)`));
  return match?.[1] || "";
}

function cookieHeader(response: Response) {
  return `splitease.sid=${cookieValue(response, "splitease.sid")}; splitease.csrf=${cookieValue(response, "splitease.csrf")}`;
}

test("registration, authentication, CSRF, and logout enforce session security", async () => {
  const auth = new MemoryAuthStore();
  const server = createApiApp(new MemoryRepositories(), [], { authStore: auth, authRequired: true }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;

  const unauthenticated = await fetch(`${base}/api/v1/groups`);
  assert.equal(unauthenticated.status, 401);
  assert.equal((await unauthenticated.json()).error.code, "UNAUTHENTICATED");

  const registration = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: " Owner@Example.com ",
      displayName: "Owner",
      password: "correct horse battery staple",
    }),
  });
  assert.equal(registration.status, 201, "registration");
  const sessionCookies = cookieHeader(registration);
  const csrf = cookieValue(registration, "splitease.csrf");
  assert.ok(cookieValue(registration, "splitease.sid"));
  assert.ok(csrf);

  const duplicate = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      email: "owner@example.com",
      displayName: "Other",
      password: "correct horse battery staple",
    }),
  });
  assert.equal(duplicate.status, 409, "duplicate registration");

  const me = await fetch(`${base}/api/v1/auth/me`, { headers: { cookie: sessionCookies } });
  assert.equal(me.status, 200, "session restoration");
  assert.equal((await me.json()).data.user.email, "owner@example.com");

  const csrfFailure = await fetch(`${base}/api/v1/groups`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: sessionCookies },
    body: JSON.stringify({ name: "Private trip", members: ["Owner", "Guest"] }),
  });
  assert.equal(csrfFailure.status, 403, "CSRF rejection");

  const created = await fetch(`${base}/api/v1/groups`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: sessionCookies, "x-csrf-token": csrf },
    body: JSON.stringify({ name: "Private trip", members: ["Owner", "Guest"] }),
  });
  assert.equal(created.status, 201, "authenticated group creation");

  const logout = await fetch(`${base}/api/v1/auth/logout`, {
    method: "POST",
    headers: { cookie: sessionCookies, "x-csrf-token": csrf },
  });
  assert.equal(logout.status, 200, "logout");
  const afterLogout = await fetch(`${base}/api/v1/auth/me`, { headers: { cookie: sessionCookies } });
  assert.equal(afterLogout.status, 401, "revoked session");
  assert.equal(auth.sessions.size, 0);
  server.close();
});

test("invalid credentials do not reveal whether an account exists", async () => {
  const auth = new MemoryAuthStore();
  const server = createApiApp(new MemoryRepositories(), [], { authStore: auth, authRequired: true }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const body = JSON.stringify({ email: "missing@example.com", password: "correct horse battery staple" });
  const response = await fetch(`${base}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, "INVALID_CREDENTIALS");
  server.close();
});

test("opaque sessions expire and users cannot read another user's group", async () => {
  const auth = new MemoryAuthStore();
  const server = createApiApp(new MemoryRepositories(), [], { authStore: auth, authRequired: true }).listen(0);
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const register = async (email: string) => {
    const response = await fetch(`${base}/api/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, displayName: email.split("@")[0], password: "correct horse battery staple" }),
    });
    const data = (await response.json()) as any;
    assert.equal(response.status, 201);
    assert.equal("passwordHash" in data.data.user, false);
    return { cookie: cookieHeader(response), csrf: cookieValue(response, "splitease.csrf") };
  };
  const owner = await register("owner@example.com");
  const create = await fetch(`${base}/api/v1/groups`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: owner.cookie, "x-csrf-token": owner.csrf },
    body: JSON.stringify({ name: "Owner private", members: ["Owner", "Guest"] }),
  });
  assert.equal(create.status, 201);
  const outsider = await register("outsider@example.com");
  const groups = await fetch(`${base}/api/v1/groups`, { headers: { cookie: outsider.cookie } });
  assert.deepEqual((await groups.json()).data, []);
  const forbidden = await fetch(`${base}/api/v1/groups/Owner%20private/summary`, {
    headers: { cookie: outsider.cookie },
  });
  assert.equal(forbidden.status, 404);
  const invitationResponse = await fetch(`${base}/api/v1/groups/Owner%20private/invitations`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: owner.cookie, "x-csrf-token": owner.csrf },
    body: JSON.stringify({ days: 1 }),
  });
  assert.equal(invitationResponse.status, 201);
  const invitation = (await invitationResponse.json()) as any;
  const accepted = await fetch(`${base}/api/v1/invitations/accept`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: outsider.cookie, "x-csrf-token": outsider.csrf },
    body: JSON.stringify({ token: invitation.data.inviteToken }),
  });
  assert.equal(accepted.status, 201);
  const members = await fetch(`${base}/api/v1/groups/Owner%20private/members`, {
    headers: { cookie: outsider.cookie },
  });
  assert.equal(members.status, 200);
  assert.equal((await members.json()).data.memberships.length, 2);
  const expired = await auth.createSession("missing-user", "csrf", Date.now() - 1);
  assert.equal(await auth.findSession(expired.token), null);
  assert.equal(auth.sessions.has(expired.token), false);
  server.close();
});
