import { expect, test } from "@playwright/test";

import { openDerivativeTask } from "./helpers";

test.use({ javaScriptEnabled: false });

test.describe("no-JavaScript fallback", () => {
  test("server-rendered content is visible", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: /Понять,/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Сложное становится простым/ }),
    ).toBeVisible();

    await expect(page.locator(".insight")).toHaveCSS("opacity", "1");
    await expect(page.locator(".cube button")).toBeHidden();
  });

  test("the solution is readable", async ({ page }) => {
    await openDerivativeTask(page);

    await expect(page.getByRole("heading", { name: "Решение" })).toBeVisible();

    const display = await page.evaluate(() => {
      const panel = document.querySelector("[data-solution]");
      return panel ? getComputedStyle(panel).display : null;
    });
    expect(display).toBe("block");
  });

  test("the static sculpture and cube net are available", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".helix img")).toBeVisible();
    await expect(page.locator(".cube video")).toHaveAttribute(
      "poster",
      "/mimir/cube-net.webp",
    );
  });
});
