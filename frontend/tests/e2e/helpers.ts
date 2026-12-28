import type { Page } from "@playwright/test";

export async function openDerivativeTask(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("link", { name: "Решать задачи" }).click();
  await page.getByRole("link", { name: /Производная/ }).first().click();
}
