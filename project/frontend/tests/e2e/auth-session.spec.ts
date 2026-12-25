import { expect, test } from "@playwright/test";

const user = {
  id: "session-fan",
  name: "Session Fan",
  email: "session-fan@example.test",
  role: "fan",
};

test("restores a valid signed-in session after a page refresh", async ({ page }) => {
  let sessionExpired = false;
  await page.route("http://localhost:3000/api/auth/login", (route) =>
    route.fulfill({
      json: { token: "test-session-token", user },
    }),
  );
  await page.route("http://localhost:3000/api/users/me", (route) =>
    sessionExpired
      ? route.fulfill({ status: 401, json: { message: "Unauthorized" } })
      : route.fulfill({ json: user }),
  );
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/match\/demo$/);
  await expect(page.getByRole("button", { name: "Open account menu" })).toContainText(user.name);

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Open account menu" })).toContainText(user.name);

  sessionExpired = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open account menu" })).toHaveCount(0);
});
