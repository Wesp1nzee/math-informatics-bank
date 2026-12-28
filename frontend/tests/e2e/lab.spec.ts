import { test, expect } from "@playwright/test";
test.use({ reducedMotion: "reduce" });
test("Каталог, фильтры, ссылки и темы", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/lab");
  await expect(page.locator(".lab-card")).toHaveCount(24);
  await page.getByRole("button", { name: "Информатика", exact: true }).click();
  await expect(page.locator(".lab-card")).toHaveCount(12);
  await page.locator("header").getByRole("button", { name: "Сменить тему" }).click();
  for (const path of [
    "functions",
    "derivative",
    "trigonometry",
    "python",
    "number-systems",
    "logic",
  ]) {
    await page.goto("/lab/" + path);
    await page.getByRole("button", { name: "Песочница" }).click();
    await expect(page.locator(".lab-bench")).toBeVisible();
    await page.getByRole("button", { name: "Практика" }).click();
    await expect(page.getByLabel("Упражнение")).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
test("Изменения графика, проверка и прогресс", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/lab/functions");
  await page.getByRole("button", { name: "Практика" }).click();
  await page.getByText("Проверить", { exact: true }).click();
  await expect(page.getByText(/Пока не получилось/)).toBeVisible();
  await expect(page.getByText("Разобрать решение")).toHaveCount(0);
  await page.getByRole("spinbutton", { name: "h", exact: true }).fill("-2");
  await page.getByRole("spinbutton", { name: "k", exact: true }).fill("3");
  await page.getByText("Проверить", { exact: true }).click();
  await expect(page.getByText(/Верно!/)).toBeVisible();
  await page.getByText("Поделиться", { exact: true }).click();
  await expect(page.getByText("Ссылка скопирована")).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await page.goto(link);
  await expect(page.getByRole("button", { name: "Песочница" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("spinbutton", { name: "h", exact: true })).toHaveValue(
    "-2",
  );
  await page.goto("/lab");
  await expect(page.getByText(/Решено 1 из 10/)).toBeVisible();
});
test("Выполнение своего Python в Worker и шаг назад", async ({ page }) => {
  await page.goto("/lab/python");
  await page.getByRole("button", { name: "Песочница" }).click();
  await page.getByLabel("Код Python").fill("a = [3, 5]\nprint(a[-1])");
  await page.getByRole("button", { name: "Шаг", exact: true }).click();
  await expect(page.getByText("a = [3, 5]", { exact: true }).last()).toBeVisible();
  await page.getByRole("button", { name: "Шаг", exact: true }).click();
  await expect(page.locator(".lab-terminal")).toHaveText("5");
  await page.getByRole("button", { name: "Предыдущий шаг" }).click();
  await expect(page.locator(".lab-terminal")).toHaveText("—");
  await page.getByLabel("Код Python").fill("import js");
  await page.getByText("Запустить", { exact: true }).click();
  await expect(page.locator(".lab [role=alert]")).toContainText("учебный Python");
});
test("Ввод угла, работа с битами и логикой", async ({ page }) => {
  await page.goto("/lab/trigonometry");
  await page.getByRole("button", { name: "Песочница" }).click();
  await page.getByRole("spinbutton", { name: "Угол, °" }).fill("450");
  await expect(page.getByText("не определено", { exact: false })).toBeVisible();
  await page.locator(".lab-circle").press("ArrowRight");
  await expect(page.getByRole("spinbutton", { name: "Угол, °" })).toHaveValue("480");
  await page.goto("/lab/number-systems");
  await page.getByRole("button", { name: "Песочница" }).click();
  await page.getByRole("button", { name: "Разряд 0" }).click();
  await expect(page.getByLabel("Число без знака")).toHaveValue("44");
  await page.goto("/lab/logic");
  await page.getByRole("button", { name: "Песочница" }).click();
  await page.getByLabel("Выражение", { exact: true }).fill("A and (B or C) -> D");
  await expect(page.locator("tbody tr")).toHaveCount(16);
  await page.getByLabel("Выражение", { exact: true }).fill("A and (");
  await expect(page.locator(".lab [role=alert]")).toBeVisible();
});
test("Проверка таблицы и двоичных разрядов до открытия решения", async ({ page }) => {
  await page.goto("/lab/logic");
  await page.getByText("Практика", { exact: true }).click();
  await page.getByLabel("Упражнение").selectOption("1");
  for (const [i, v] of [..."0110"].entries())
    await page
      .getByRole("button", { name: "Строка " + (i + 1) + ", ответ " + v })
      .click();
  await page.getByText("Проверить", { exact: true }).click();
  await expect(page.getByText(/Верно!/)).toBeVisible();
  await page.goto("/lab/number-systems");
  await page.getByText("Практика", { exact: true }).click();
  for (const power of [8, 4, 1])
    await page.getByRole("button", { name: "Вес " + power, exact: true }).click();
  await page.getByText("Проверить", { exact: true }).click();
  await expect(page.getByText(/Верно!/)).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(4);
});
test("Секущая и излом, ручной ввод и масштаб", async ({ page }) => {
  await page.goto("/lab/derivative");
  await page.getByLabel("Эксперимент").selectOption("4");
  await expect(page.locator(".lab-info")).toContainText("Касательной в этой точке нет");
  await page.getByRole("spinbutton", { name: "h", exact: true }).fill("-0.1");
  await expect(page.locator(".lab-info")).toContainText("= -1");
  await page.getByLabel("Эксперимент").selectOption("2");
  const path = page.locator(".lab-plot > svg > path").nth(1);
  const before = await path.getAttribute("d");
  await page.getByRole("button", { name: "Увеличить" }).click();
  await expect(path).not.toHaveAttribute("d", before!);
});
test("Прогноз следующего шага и остановка цикла", async ({ page }) => {
  await page.goto("/lab/python");
  await page.getByRole("button", { name: "Песочница" }).click();
  await page.getByLabel("Код Python").fill("a = 3\na += 4\nprint(a)");
  await page.getByRole("button", { name: "Шаг", exact: true }).click();
  await page.getByText("Предскажи результат", { exact: true }).click();
  await page.locator(".lab-forecast input").fill("7");
  await page.getByText("Проверить прогноз").click();
  await expect(page.locator(".lab-forecast")).toContainText("Верно!");
  await page.getByText("Перейти к шагу").click();
  await expect(page.locator(".lab-panel")).toContainText("a = 7");
  await page.getByLabel("Код Python").fill("while True:\n    pass");
  await page.getByText("Запустить", { exact: true }).click();
  await expect(page.locator(".lab [role=alert]")).toContainText("500 шагов");
  await page.getByRole("button", { name: "Остановить" }).click();
  await expect(page.locator(".lab [role=alert]")).toHaveCount(0);
});
test("Поворот точки, перемещение плоскости и произвольная функция", async ({
  page,
  isMobile,
}) => {
  await page.goto("/lab/trigonometry");
  await page.getByText("Песочница", { exact: true }).click();
  const circle = page.locator(".lab-circle");
  await circle.scrollIntoViewIfNeeded();
  const bounds = (await circle.boundingBox())!;
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y - 72);
  else {
    await page.mouse.move(x + 72, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 72, { steps: 10 });
    await page.mouse.up();
  }
  await expect(page.getByRole("spinbutton", { name: "Угол, °" })).toHaveValue("90");
  await page.goto("/lab/functions");
  await page.getByText("Песочница", { exact: true }).click();
  await page.locator(".lab-panel select").selectOption("12");
  await page.getByLabel("Выражение от x").fill("sin(x)+abs(x)/3");
  const plane = page.locator(".lab-plot>svg");
  await plane.scrollIntoViewIfNeeded();
  const box = (await plane.boundingBox())!;
  const axes = plane.locator(":scope>path").first();
  const before = await axes.getAttribute("d");
  await page.mouse.move(box.x + 30, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + 75, box.y + 65, { steps: 5 });
  await page.mouse.up();
  await expect(axes).not.toHaveAttribute("d", before!);
  await page.getByRole("button", { name: "Исходный масштаб" }).click();
  await expect(axes).toHaveAttribute("d", before!);
  await page.getByLabel("Выражение от x").fill("alert(x)");
  await expect(page.locator(".lab [role=alert]")).toBeVisible();
});
test("Новые лаборатории открываются и пересчитываются", async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/lab");
  const urls = await page
    .locator(".lab-card")
    .evaluateAll((links) => links.slice(6).map((a) => a.getAttribute("href")!));
  expect(urls).toHaveLength(18);
  for (const url of urls) {
    await page.goto(url);
    await page.getByText("Песочница", { exact: true }).click();
    await expect(page.locator(".lab-stage svg")).toBeVisible();
    const slider = page.getByRole("slider").first();
    const before = await slider.inputValue();
    await slider.press("ArrowRight");
    await expect(slider).not.toHaveValue(before);
    await page.getByText("Практика", { exact: true }).click();
    await page.getByLabel("Упражнение").selectOption("6");
    await page.getByText("Проверить", { exact: true }).click();
    await expect(page.getByText(/Попробуй ещё раз/)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
  }
  expect(errors).toEqual([]);
});
