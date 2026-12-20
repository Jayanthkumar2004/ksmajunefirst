import { expect, test } from "@playwright/test";

test("public landing page renders hero, features, and programs section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Welcome to KS-MA-JUNE-FIRST/i })).toBeVisible();
  await expect(page.getByText("Practical Learning")).toBeVisible();
  await expect(page.getByText("Real-World Projects")).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore Programs/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Join Community/i })).toBeVisible();
});

test("unauthenticated visitors are redirected from protected portals to /login", async ({ page }) => {
  for (const path of ["/admin", "/student", "/instructor", "/mentor"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
  }
});

test("login and registration forms render accessible inputs", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByLabel(/Email Address/i)).toBeVisible();
  await expect(page.getByLabel(/Password/i)).toBeVisible();

  await page.goto("/register");
  await expect(page.getByLabel(/Full Name/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /Create Account/i })).toBeVisible();
});

test("health endpoint exposes safe configuration flags without secrets", async ({ request }) => {
  const res = await request.get("/api/health");
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  expect(body.status).toBe("ok");
  expect(body.platform).toBe("KS-MA-JUNE-FIRST");
  expect(body).not.toHaveProperty("serviceRoleKey");
});
