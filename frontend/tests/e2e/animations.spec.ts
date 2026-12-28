import { expect, test } from "@playwright/test";

test("the cube plays only in view and can be paused", async ({ page }) => {
  await page.goto("/");
  const video = page.locator(".cube video");
  await expect(video).toHaveJSProperty("readyState", 0);
  await video.scrollIntoViewIfNeeded();
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Приостановить анимацию" }).click();
  await expect(video).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Запустить анимацию" }).click();
  await expect(video).toHaveJSProperty("paused", false);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect(video).toHaveJSProperty("paused", true);
});

test("the cube net stays visible if the video fails", async ({ page }) => {
  await page.route("**/cube-*.mp4", (route) => route.abort());
  await page.goto("/");
  const video = page.locator(".cube video");
  await video.scrollIntoViewIfNeeded();
  await expect(video).not.toHaveAttribute("src");
  await expect(video).toHaveAttribute("poster", "/mimir/cube-net.webp");
  await expect(page.locator(".cube button")).toHaveCount(0);
});

test("reduced motion keeps both illustrations still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const figure = page.locator(".intro img");
  await expect(figure).toHaveCount(1);
  await expect(figure).toHaveAttribute("src", "/mimir/wave.webp");
  await figure.hover();
  await expect(figure).toHaveCSS("transform", "none");
  const video = page.locator(".cube video");
  await video.scrollIntoViewIfNeeded();
  await expect(video).not.toHaveAttribute("src");
  await expect(video).toHaveAttribute("poster", "/mimir/cube-net.webp");
  await expect(page.locator(".cube button")).toHaveCount(0);
});

test("dark theme persists across reloads", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Сменить тему" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".cube video")).toHaveAttribute(
    "src",
    "/mimir/cube-dark.mp4",
  );
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
