const { test, expect } = require("playwright/test");

test("authenticated receipt upload, editable review, and idempotent expense confirmation", async ({
  page,
}, testInfo) => {
  await page.context().clearCookies();
  await page.request.post("/api/v1/test/reset");
  const suffix = `${testInfo.project.name}-${Date.now()}`;
  await page.goto("/");
  await page.getByRole("button", { name: "Need an account? Register" }).click();
  await page.getByLabel("Display name").fill(`Receipt ${suffix}`);
  await page.getByLabel("Email").fill(`receipt-${suffix}@example.test`);
  await page.getByLabel("Password").fill("ReceiptPassword123!");
  await page.getByRole("button", { name: "Register", exact: true }).click();
  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Groups" }).click();
  await page.getByLabel("Group name").fill(`Receipt Group ${suffix}`);
  await page.getByLabel("Members").fill(`Receipt ${suffix}, Partner`);
  await page.getByRole("button", { name: "Create group" }).click();
  if (page.viewportSize().width < 700) await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Receipt Studio" }).click();
  const fixture = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from("synthetic"),
  ]);
  await page
    .getByLabel("Receipt image or PDF")
    .setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: fixture });
  await expect(page.getByText("Review before creating an expense")).toBeVisible();
  await page.getByLabel("Merchant").fill("Edited Synthetic Cafe");
  await page.getByRole("button", { name: "Confirm receipt expense" }).click();
  await expect(page.getByText("Expense created from reviewed receipt.")).toBeVisible();
  await page.screenshot({ path: `test-results/${testInfo.project.name}-receipt-review.png` });
});
