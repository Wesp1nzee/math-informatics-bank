import { expect, test } from "@playwright/test";

test("changing x moves the point and resets the answer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.getByText("Верно.", { exact: true })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Значение x" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("3");
  await expect(page.locator(".plot circle")).toHaveAttribute("cy", "34");
  await expect(page.getByText("Верно.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.getByText("Верно.", { exact: true })).toBeVisible();
});

test("reduced motion uses static figures and preserves navigation", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Следующая фигура" }).click();
  await expect(page.getByText("Лемниската")).toBeVisible();
  await expect(page.locator(".poster")).toHaveCSS("background-image", /knot1.webp/);
  await page.getByRole("button", { name: "Предыдущая фигура" }).click();
  await expect(page.getByText("Трилистник")).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.getByRole("slider")).toHaveValue("1");
});

test("dark theme persists across reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Сменить тему" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
