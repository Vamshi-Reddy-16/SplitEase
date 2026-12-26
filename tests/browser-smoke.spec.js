const { test, expect } = require("playwright/test");

async function exerciseDashboard(page, projectName) {
  const consoleErrors = [];
  const failedRequests = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("requestfailed", (request) => failedRequests.push(request.url()));

  await page.goto("/");
  await expect(page).toHaveTitle(/SplitEase/);
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();

  const groupName = `Browser Smoke ${projectName}`;
  const navigate = async (name) => {
    if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
    await page.getByRole("link", { name }).click();
  };
  await navigate("Groups");
  await page.getByLabel("Group name").fill(groupName);
  await page.getByLabel("Members").fill("Asha, Ben, Chen");
  await page.getByRole("button", { name: "Create group" }).click();
  await expect(page.getByRole("link", { name: new RegExp(groupName) })).toBeVisible();
  await page.getByRole("link", { name: new RegExp(groupName) }).click();
  await expect(page.getByRole("heading", { name: groupName })).toBeVisible();

  await navigate("Expenses");
  await page.getByLabel("Description").fill("Hotel");
  await page.getByLabel("Amount (INR)").fill("90");
  await page.getByLabel("Payer").selectOption("Asha");
  await page.getByRole("checkbox", { name: "Asha" }).check();
  await page.getByRole("checkbox", { name: "Ben" }).check();
  await page.getByRole("checkbox", { name: "Chen" }).check();
  await page.getByRole("button", { name: "Save expense" }).click();
  await expect(page.getByText("Hotel")).toBeVisible();

  await navigate("Balances");
  await expect(page.locator(".balance-table").getByText("Asha", { exact: true })).toBeVisible();
  await navigate("Overview");
  await expect(page.getByText("Group spending")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();

  await page.getByRole("button", { name: "Toggle theme" }).click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({ path: `test-results/${projectName}-dark-dashboard.png` });
  await page.getByRole("button", { name: "Toggle theme" }).click();
  if (page.viewportSize().width < 700) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(page.locator(".sidebar.open")).toBeVisible();
    await page.locator(".scrim").click({ force: true });
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow, `horizontal overflow at ${page.viewportSize().width}px`).toBe(false);
  expect(consoleErrors, `browser console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  expect(failedRequests, `failed requests: ${failedRequests.join(" | ")}`).toEqual([]);
}

async function registerIsolatedUser(page, projectName) {
  if (
    await page
      .getByRole("heading", { name: "Welcome back." })
      .isVisible()
      .catch(() => false)
  ) {
    await page.getByRole("button", { name: "Need an account? Register" }).click();
    await page.getByLabel("Display name").fill(`Smoke ${projectName}`);
    await page.getByLabel("Email").fill(`smoke-${projectName}@example.test`);
    await page.getByLabel("Password").fill("SmokePassword123!");
    await page.getByRole("button", { name: "Register", exact: true }).click();
  }
  await expect(page.getByRole("heading", { name: "Your money, in balance." })).toBeVisible();
}

test("SplitEase dashboard core workflow", async ({ page }, testInfo) => {
  await page.context().clearCookies();
  await page.request.post("/api/v1/test/reset");
  await page.goto("/");
  await registerIsolatedUser(page, testInfo.project.name);
  await exerciseDashboard(page, testInfo.project.name);
  await page.screenshot({ path: `test-results/${testInfo.project.name}-dashboard.png` });
});
