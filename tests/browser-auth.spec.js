const { test, expect } = require("playwright/test");

test("authenticated registration, logout, login restoration, and private expense flow", async ({ page }, testInfo) => {
  await page.context().clearCookies();
  await page.request.post("/api/v1/test/reset");
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await page.getByRole("button", { name: "Need an account? Register" }).click();
  await page.getByLabel("Display name").fill(`Member ${suffix}`);
  await page.getByLabel("Email").fill(`member-${suffix}@example.test`);
  await page.getByLabel("Password").fill("MemberPassword123!");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();

  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Groups" }).click();
  await page.getByLabel("Group name").fill(`Private ${suffix}`);
  await page.getByLabel("Members").fill("Member, Partner");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByText(`Private ${suffix}`)).toBeVisible();

  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Expenses" }).click();
  await page.getByLabel("Description").fill("Authenticated dinner");
  await page.getByLabel("Amount (INR)").fill("42");
  await page.getByLabel("Payer").selectOption("Member");
  await page.getByRole("checkbox", { name: "Member" }).check();
  await page.getByRole("checkbox", { name: "Partner" }).check();
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Authenticated dinner")).toBeVisible();

  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back." })).toBeVisible();
  await page.getByLabel("Email").fill(`member-${suffix}@example.test`);
  await page.getByLabel("Password").fill("MemberPassword123!");
  await page.getByRole("button", { name: "Sign in" }).click();
  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();
  await page.screenshot({ path: `test-results/${testInfo.project.name}-authenticated.png` });
});
