import { expect, test } from "@playwright/test";

test("changing x moves the point and resets the answer", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.getByText("Верно.", { exact: true })).toBeVisible();
  const slider = page.getByRole("slider", { name: "Значение x" });
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("3");
  await expect(page.locator(".plot .target-point")).toHaveAttribute(
    "transform",
    "translate(362 38)",
  );
  await expect(page.getByText("Верно.", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "8", exact: true }).click();
  await expect(page.getByText("Верно.", { exact: true })).toBeVisible();
});

test("the plot starts in view and manual input stops the animation", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".plot").scrollIntoViewIfNeeded();
  const marker = page.locator(".plot .marker");
  const first = await marker.getAttribute("transform");
  await expect.poll(() => marker.getAttribute("transform")).not.toBe(first);
  await page.getByRole("button", { name: "Пауза" }).click();
  await expect(marker).toHaveCount(0);
  await page.getByRole("button", { name: "Запустить" }).click();
  await expect(marker).toBeVisible();
  await page.getByRole("slider").press("ArrowLeft");
  await expect(marker).toHaveCount(0);
  await expect(page.locator(".target-point")).toHaveAttribute(
    "transform",
    "translate(254 206)",
  );
});

test("reduced motion keeps the single sculpture still and the graph usable", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const figure = page.locator(".intro img");
  await expect(figure).toHaveCount(1);
  await expect(figure).toHaveAttribute("src", "/mimir/wave.webp");
  await figure.hover();
  await expect(figure).toHaveCSS("transform", "none");
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.getByRole("slider")).toHaveValue("1");
  await expect(page.locator(".plot .marker")).toHaveCount(0);
});

test("dark theme persists across reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Сменить тему" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
