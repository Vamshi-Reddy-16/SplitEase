const { test, expect } = require("playwright/test");

test("authenticated assistant history, filtered reports, and account session controls", async ({ page }, testInfo) => {
  await page.context().clearCookies();
  await page.request.post("/api/v1/test/reset");
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  const openNav = async () => {
    if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  };
  await page.goto("/");
  await page.getByRole("button", { name: "Need an account? Register" }).click();
  await page.getByLabel("Display name").fill(`Account ${suffix}`);
  await page.getByLabel("Email").fill(`account-${suffix}@example.test`);
  await page.getByLabel("Password").fill("AccountPassword123!");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await openNav();
  await page.getByRole("link", { name: "Groups" }).click();
  await page.getByLabel("Group name").fill(`Account Group ${suffix}`);
  await page.getByLabel("Members").fill(`Account ${suffix}, Partner`);
  await page.getByRole("button", { name: "Create group" }).click();
  await openNav();
  await page.getByRole("link", { name: "Assistant" }).click();
  await page.getByLabel("Question or draft request").fill("How much have we spent?");
  await page.getByRole("button", { name: "Ask assistant" }).click();
  await expect(page.getByText(/fixture mode|spent/i).first()).toBeVisible();
  await openNav();
  await page.getByRole("link", { name: "Reports" }).click();
  await page.getByLabel("From").fill("2026-01-01");
  await page.getByRole("textbox", { name: "To" }).fill("2026-12-31");
  await expect(page.getByRole("button", { name: "Print statement" })).toBeVisible();
  await page.getByRole("button", { name: "Print statement" }).evaluate(() => {});
  await openNav();
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Profile and security" })).toBeVisible();
  await page.getByLabel("Display name").fill(`Updated ${suffix}`);
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("button", { name: "Revoke other sessions" })).toBeVisible();
  await page.screenshot({ path: `test-results/${testInfo.project.name}-account-settings.png` });
});
