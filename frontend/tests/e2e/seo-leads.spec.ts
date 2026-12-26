import { expect, test } from "@playwright/test";

test("organic attribution survives a visit to a lesson and keeps only its path", async ({
  page,
  isMobile,
}) => {
  test.skip(!process.env.NEXT_PUBLIC_API_BASE_URL, "Requires a configured form API");
  await page.route("**/api/v1/tutor-leads", async (route) => {
    await route.fulfill({ status: 201, json: { ok: true, id: 31 } });
  });
  await page.goto("/matematika/oge/zadanie-6?check=private", {
    referer: "https://yandex.ru/",
  });
  await page.waitForFunction(() => Boolean(sessionStorage.getItem("mimir-entry")));
  if (isMobile) await page.getByRole("button", { name: "Открыть меню" }).click();
  await page.locator('a[href="/podgotovka#request"]:visible').first().click();
  await page.locator("#name").fill("Тест");
  await page.locator("#contact").fill("@example_name");
  await page.locator("#consent").check({ force: true });
  const request = page.waitForRequest(
    (req) => req.url().endsWith("/tutor-leads") && req.method() === "POST",
  );
  await page.locator("#form button[type=submit]").click();
  const body = (await request).postDataJSON();
  expect(body.source).toBe("yandex");
  expect(body.landing_path).toBe("/matematika/oge/zadanie-6");
  await expect(page.locator("#form [role=status]")).toContainText("Заявка отправлена");
});
