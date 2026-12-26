import { afterEach, expect, it, vi } from "vitest";
import { entry, recordDelivery, saveLead } from "./attribution";
import { clientRequest } from "@/lib/api/client";

vi.mock("@/lib/api/client", () => ({ clientRequest: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  delete window.ym;
});

it("retains only the entry path and separates organic visits from advertising", () => {
  const url = new URL("https://mimir-lab.ru/diagnostika?email=private#question");
  expect(entry(url, "https://www.google.com/search?q=private")).toEqual({
    source: "google",
    landing_path: "/diagnostika",
  });
  expect(entry(url, "https://yandex.ru/").source).toBe("yandex");
  expect(entry(url, "https://fakegoogle.com/").source).toBe("other");
  url.searchParams.set("yclid", "123");
  expect(entry(url, "https://yandex.ru/").source).toBe("paid");
});
it("does not accept an empty or honeypot response as a lead", async () => {
  const data = { exam: "other", consent: true, contact: "@example" } as const;
  vi.mocked(clientRequest)
    .mockResolvedValueOnce({ ok: true, id: 0 })
    .mockResolvedValueOnce({ ok: true, id: 34 });
  await expect(saveLead(data)).rejects.toThrow();
  await expect(saveLead(data)).resolves.toBeUndefined();
});
it("counts a saved lead separately from contact clicks", () => {
  vi.stubEnv("NEXT_PUBLIC_YM_ID", "42");
  const ym = vi.fn();
  window.ym = ym;
  recordDelivery("telegram");
  recordDelivery("email");
  recordDelivery("api");
  expect(ym.mock.calls.map((args) => args[2])).toEqual([
    "lead_telegram_open",
    "lead_email_open",
    "lead_form_submit",
  ]);
});
