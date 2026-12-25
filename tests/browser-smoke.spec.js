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
  await expect(page.locator("#memberForm")).toBeVisible();

  const groupName = `Browser Smoke ${projectName}`;
  await page.fill("#groupName", groupName);
  await page.fill("#members", "Asha, Ben, Chen");
  await page.locator("#memberForm button[type='submit']").click();
  await expect(page.locator("#groupStatus")).toContainText("saved");

  await page.fill("#description", "Hotel");
  await page.fill("#amount", "90");
  await page.locator("#expenseForm button[type='submit']").click();
  await expect(page.locator("#expenseStatus")).toContainText("successfully");
  await expect(page.locator("#balances")).toContainText("Asha");
  await expect(page.locator("#settlements")).toContainText("pays");

  await page.reload();
  await expect(page.locator("#savedGroups")).toBeVisible();
  await expect(page.locator("#savedGroups")).toContainText(groupName);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow, `horizontal overflow at ${page.viewportSize().width}px`).toBe(false);
  expect(consoleErrors, `browser console errors: ${consoleErrors.join(" | ")}`).toEqual([]);
  expect(failedRequests, `failed requests: ${failedRequests.join(" | ")}`).toEqual([]);
}

test("SplitEase dashboard core workflow", async ({ page }, testInfo) => {
  await exerciseDashboard(page, testInfo.project.name);
  await page.screenshot({ path: `test-results/${testInfo.project.name}-dashboard.png`, fullPage: true });
});
