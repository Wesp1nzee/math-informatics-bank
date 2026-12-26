import { expect, it, vi } from "vitest";
import { serverRequest } from "@/lib/api/server";
import { publishedMetadata } from "./live";
import { GET } from "@/app/sitemap.xml/route";
import sitemap from "./sitemap";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/server", () => ({
  serverRequest: vi.fn(),
  isServerApiConfigured: () => true,
}));
vi.mock("./sitemap", () => ({ default: vi.fn() }));

it("retains original metadata on invalid API response and never changes canonical or robots", async () => {
  const base = {
    path: "/articles",
    title: "Исходный заголовок",
    description: "Базовый текст",
  };
  const change = {
    title: "Математика и информатика",
    description: "Бесплатные материалы для подготовки к ОГЭ и ЕГЭ по математике.",
    links: [],
  };
  vi.mocked(serverRequest)
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({
      ...change,
      links: [{ path: "//example.org", label: "Пример" }],
    })
    .mockResolvedValueOnce(change);
  expect((await publishedMetadata(base)).title).toBe(base.title);
  expect((await publishedMetadata(base)).title).toBe(base.title);
  const result = await publishedMetadata(base);
  expect(result.title).toBe(change.title);
  expect(result.alternates?.canonical).toMatch(/\/articles$/);
  expect((await publishedMetadata({ ...base, noIndex: true })).robots).toEqual({
    index: false,
    follow: false,
  });
});
it("returns 503 on a cold failure and reuses a complete sitemap on later errors", async () => {
  const good = [
    { url: "https://mimir-lab.ru/zadachi/1" },
    { url: "https://mimir-lab.ru/articles/test" },
  ];
  vi.mocked(sitemap)
    .mockRejectedValueOnce(new Error("down"))
    .mockResolvedValueOnce(good)
    .mockResolvedValueOnce(good.slice(1));
  expect((await GET()).status).toBe(503);
  const xml = await (await GET()).text();
  expect(xml).toContain("/zadachi/1");
  const stale = await GET();
  expect(stale.headers.get("X-Sitemap-Stale")).toBe("1");
  expect(await stale.text()).toBe(xml);
});
