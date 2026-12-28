import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { unzipSync } from "fflate";
import { chromium } from "playwright";

const origin = process.env.LESSON_URL || "http://127.0.0.1:3210";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});
const issues = [];
async function open(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    permissions: ["camera", "microphone", "clipboard-read", "clipboard-write"],
  });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (error) => {
    console.error(error);
    issues.push(error.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 250));
  });
  page.on("response", (response) => {
    if (response.status() >= 400)
      console.error(response.url(), response.status());
  });
  return page;
}
const t = await open(1400, 900);
const s = await open(960, 720);
const scene = [];
const images = [];
async function waitForScene(condition, message) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (condition()) return;
    await s.waitForTimeout(100);
  }
  assert.fail(message);
}
let pointerDown = false;
let liveStroke = false;
s.on("websocket", (socket) => {
  const partial = { scene: "", file: "" };
  socket.on("framereceived", ({ payload }) => {
    const packet = JSON.parse(payload);
    if (packet.type !== "board") return;
    const { lane, text, last } = packet.data;
    partial[lane] += text;
    if (!last) return;
    const frame = JSON.parse(partial[lane]);
    partial[lane] = "";
    if (lane === "file") images.push(frame);
    else {
      scene.push(frame);
      if (
        pointerDown &&
        frame.changes.some(
          (el) => el.type === "freedraw" && el.points.length > 2,
        )
      )
        liveStroke = true;
    }
  });
});
const click = (page, name) =>
  page.getByRole("button", { name, exact: true }).first().click();
async function devices(page) {
  await page.getByTitle("Включить камеру").click();
  await page.getByTitle("Включить микрофон").click();
  await page.getByTitle("Выключить микрофон").waitFor();
}
try {
  await t.goto(origin + "/login");
  await t.getByLabel("Электронная почта").fill(process.env.LESSON_EMAIL);
  await t.getByLabel("Пароль").fill(process.env.LESSON_PASSWORD);
  await click(t, "Войти");
  await t.getByLabel("Название занятия").fill("Производная функции");
  await click(t, "Создать занятие");
  await t.waitForURL("**/urok/*");
  await t.getByTitle("Включить камеру").waitFor();
  await t.screenshot({ path: "test-results/lobby.png" });
  await devices(t);
  await click(t, "Войти в занятие");
  await t.getByText("Ждём ученика").waitFor();
  console.log("Teacher connected");
  await t.getByTitle("Скопировать ссылку").click();
  await t.getByText("Скопировано", { exact: true }).waitFor();
  const link = await t.evaluate(() => navigator.clipboard.readText());
  assert(link.startsWith(t.url() + "#"));
  await s.goto(link);
  await s.getByLabel("Ваше имя").waitFor();
  await s.screenshot({ path: "test-results/entry.png" });
  await devices(s);
  await s.getByLabel("Ваше имя").fill("Алексей");
  await click(s, "Запросить вход");
  await s.getByText("Ожидаем подтверждения").waitFor();
  assert.equal(await s.locator("canvas").count(), 0);
  await click(t, "Впустить");
  await Promise.all(
    [t, s].map(async (page) => {
      await page.getByText("На связи", { exact: true }).waitFor();
      await page.waitForFunction(
        () => document.querySelector("video:not(.self)")?.videoWidth > 0,
      );
    }),
  );
  console.log("Two-way WebRTC connected");
  assert.equal(await s.getByTitle("Импорт PDF").count(), 0);
  await t.getByTitle("Банк задач").click();
  await t.locator(".results button").first().click();
  await click(t, "Добавить на доску");
  await t.locator(".task-bank").waitFor({ state: "detached" });
  await t.waitForTimeout(1000);
  await t.keyboard.press("p");
  await t.mouse.move(350, 530);
  pointerDown = true;
  await t.mouse.down();
  await t.mouse.move(410, 640, { steps: 10 });
  await t.mouse.move(550, 490, { steps: 10 });
  await t.waitForTimeout(400);
  await s.locator("main").screenshot({ path: "test-results/drawing.png" });
  pointerDown = false;
  assert(liveStroke, "Student did not receive any ink before pointerup");
  assert(images.some((file) => file.mimeType === "image/png"));
  await t.mouse.up();
  await t.waitForTimeout(650);
  await t.screenshot({ path: "test-results/teacher.png" });
  await s.screenshot({ path: "test-results/student.png" });
  await click(t, "Видео");
  await t.locator(".gallery").waitFor();
  const visibleEditorControls = () =>
    t
      .locator(".scene button")
      .evaluateAll((buttons) =>
        buttons.some((button) =>
          button.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          }),
        ),
      );
  assert.equal(await visibleEditorControls(), false);
  await click(t, "Доска");
  assert.equal(await visibleEditorControls(), true);
  for (const [source, viewer] of [
    [t, s],
    [s, t],
  ]) {
    await source.bringToFront();
    await source.getByTitle("Показать экран").click();
    await source.locator("video.display").waitFor({ timeout: 8000 });
    await viewer.waitForFunction(
      () => document.querySelector("video.display")?.videoWidth > 0,
    );
    const track = await source.evaluateHandle(
      () =>
        document.querySelector("video.display").srcObject.getVideoTracks()[0],
    );
    assert(
      await viewer.evaluate(() => {
        const camera = document.querySelector(".video-tile video:not(.self)");
        return (
          camera.videoWidth > 0 &&
          camera.srcObject.getVideoTracks()[0] !==
            document
              .querySelector("video.display")
              .srcObject.getVideoTracks()[0]
        );
      }),
    );
    if (source === t) {
      await s.screenshot({ path: "test-results/screen.png" });
      await t.getByTitle("Выключить камеру").click();
      await s.waitForFunction(
        () =>
          document.querySelector(".video-tile video:not(.self)").style
            .opacity === "0",
      );
      assert.equal(await track.evaluate((t) => t.readyState), "live");
      await t.getByTitle("Включить камеру").click();
    }
    await t.getByTitle("Остановить показ").click();
    for (const page of [source, viewer]) {
      await page.locator("video.display").waitFor({ state: "detached" });
      await page.locator(".scene").waitFor({ state: "visible" });
    }
    assert.equal(await track.evaluate((t) => t.readyState), "ended");
  }
  console.log("Both screen directions and teacher stop OK");
  const lastOrder = () => scene.findLast((frame) => frame.order).order;
  const ink = scene
    .flatMap((f) => f.changes)
    .find((el) => el.type === "freedraw");
  assert(lastOrder().includes(ink.id));
  await t.keyboard.press("Control+z");
  await waitForScene(
    () => !lastOrder().includes(ink.id),
    "Undo was not mirrored",
  );
  await t.keyboard.press("Control+Shift+z");
  await waitForScene(
    () => lastOrder().includes(ink.id),
    "Redo was not mirrored",
  );
  const { y } = scene.at(-1).view;
  await t.mouse.move(550, 490);
  await t.mouse.wheel(0, 100);
  await waitForScene(
    () => scene.at(-1).view.y !== y,
    "Viewport did not follow",
  );
  await t.keyboard.press("k");
  await t.mouse.down();
  await t.mouse.move(620, 550, { steps: 10 });
  await waitForScene(
    () =>
      scene.some(
        (f) =>
          f.cursor?.pointer?.tool === "laser" && f.cursor.button === "down",
      ),
    "Laser pointer was not mirrored",
  );
  await t.mouse.up();
  await t.keyboard.press("v");
  console.log("Undo, redo, pan and laser OK");
  await t.getByTitle("Выключить камеру").click();
  await s.waitForFunction(
    () => document.querySelector("video:not(.self)").style.opacity === "0",
  );
  await t.getByTitle("Показать экран").click();
  await s.waitForFunction(
    () => document.querySelector("video.display")?.videoWidth > 0,
  );
  const oldTrack = await t.evaluateHandle(
    () => document.querySelector("video.display").srcObject.getVideoTracks()[0],
  );
  const count = images.length;
  await s.reload();
  await t.locator("video.display").waitFor({ state: "detached" });
  assert.equal(await oldTrack.evaluate((track) => track.readyState), "ended");
  await click(s, "Войти в занятие");
  await s.getByText("На связи", { exact: true }).waitFor();
  await s.waitForTimeout(1200);
  await s.screenshot({ path: "test-results/reconnected.png" });
  assert(images.length > count);
  assert(
    scene.at(-1).order?.length >= 2 ||
      scene.some((p) => p.changes.some((el) => el.type === "freedraw")),
  );
  console.log("Live ink and reconnect OK");
  await s.setViewportSize({ width: 390, height: 844 });
  await s.screenshot({ path: "test-results/mobile.png" });
  assert(
    await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Selected page");
  pdf.addPage().drawText("Not selected");
  await t
    .locator('input[accept*="application/pdf"]')
    .first()
    .setInputFiles({
      name: "private-original.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
  const modal = t.getByRole("dialog", { name: "Импорт PDF" });
  await modal.getByLabel("Страницы", { exact: true }).fill("1");
  await click(t, "Импортировать");
  await modal.waitFor({ state: "detached" });
  await t
    .getByTitle("Страницы", { exact: true })
    .filter({ hasText: "1" })
    .waitFor();
  await t.waitForTimeout(1000);
  assert(!JSON.stringify(scene).includes("private-original"));
  assert(images.every((f) => f.mimeType.startsWith("image/")));
  await s.screenshot({ path: "test-results/pdf.png" });
  t.on("dialog", (d) => d.accept());
  await click(t, "Завершить");
  await s.getByText("Занятие завершено.").waitFor();
  await t.reload();
  await t.getByText("Локальная доска").waitFor();
  await t.getByTitle("Экспорт PDF").click();
  const download = t.waitForEvent("download");
  await click(t, "Скачать PDF");
  const solution = await download;
  assert(solution.suggestedFilename().endsWith(".pdf"));
  assert.equal(
    (
      await PDFDocument.load(await readFile(await solution.path()))
    ).getPageCount(),
    1,
  );
  await t.getByTitle("Резервная копия").click();
  const backup = t.waitForEvent("download");
  await click(t, "Сохранить копию");
  const copy = await backup;
  assert(copy.suggestedFilename().endsWith(".tutorboard"));
  const files = unzipSync(await readFile(await copy.path()));
  assert(Object.keys(files).some((path) => path.startsWith("pdf/")));
  const saved = JSON.parse(new TextDecoder().decode(files["scene.json"]));
  assert(saved.elements.some((e) => e.type === "freedraw"));
  assert.equal(saved.elements.filter((e) => e.customData?.tutor).length, 1);
  console.log("End and PDF OK");
  assert.deepEqual(issues, []);
} catch (e) {
  for (const [key, p] of [
    ["teacher", t],
    ["student", s],
  ]) {
    console.log(
      key,
      await p
        .locator("body")
        .innerText()
        .then((x) => x.slice(0, 1100)),
    );
    await p.screenshot({ path: "test-results/error-" + key + ".png" });
  }
  throw e;
} finally {
  await browser.close();
}
