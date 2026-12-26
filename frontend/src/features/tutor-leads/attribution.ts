import { z } from "zod";
import { clientRequest } from "@/lib/api/client";
import { ANALYTICS_EVENTS, track } from "@/lib/analytics";
import type { TutorLeadInput, TutorLeadDelivery } from "./types";

export function entry(url: URL, referrer: string): z.infer<typeof savedVisit>["value"] {
  const medium = url.searchParams.get("utm_medium")?.toLowerCase();
  let host = "";
  try {
    host = new URL(referrer).hostname;
  } catch {
    /* Direct visit. */
  }
  const paid =
    url.searchParams.has("yclid") ||
    url.searchParams.has("gclid") ||
    /^(cpc|ppc|paid|display|cpm)/.test(medium ?? "");
  const source = paid
    ? "paid"
    : /(^|\.)yandex\.(ru|com|by|kz)$/.test(host) || host === "ya.ru"
      ? "yandex"
      : /(^|\.)google\.(ru|com|by|kz|co\.uk)$/.test(host)
        ? "google"
        : host && host !== url.hostname
          ? "other"
          : "site";
  return {
    source,
    landing_path:
      /^\/(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/.test(url.pathname) &&
      url.pathname.length <= 512
        ? url.pathname
        : undefined,
  };
}

const savedVisit = z.object({
  time: z.number(),
  value: z.object({
    source: z.enum(["site", "other", "paid", "yandex", "google"]),
    landing_path: z
      .string()
      .max(512)
      .regex(/^\/(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/)
      .optional(),
  }),
});
let attribution: z.infer<typeof savedVisit>["value"] | undefined;
export function captureEntry() {
  if (attribution) return attribution;
  attribution = entry(new URL(location.href), document.referrer);
  try {
    const key = "mimir-entry";
    const saved = savedVisit.safeParse(
      JSON.parse(sessionStorage.getItem(key) ?? "null"),
    ).data;
    if (
      saved &&
      Date.now() - saved.time < 1800000 &&
      (attribution.source === "site" ||
        performance
          .getEntriesByType("navigation")
          .some((nav) => (nav as PerformanceNavigationTiming).type === "reload"))
    ) {
      attribution = saved.value;
    } else
      sessionStorage.setItem(
        key,
        JSON.stringify({ time: Date.now(), value: attribution }),
      );
  } catch {
    /* In-memory attribution when storage is disabled. */
  }
  return attribution;
}

export async function saveLead(input: TutorLeadInput) {
  const result = await clientRequest<{ ok: boolean; id: number }>("/tutor-leads", {
    method: "POST",
    body: { ...captureEntry(), ...input },
  });
  if (!result?.ok || !Number.isSafeInteger(result.id) || result.id <= 0)
    throw new Error("Lead was not stored");
}

export function recordDelivery(channel: TutorLeadDelivery) {
  track(
    channel === "api"
      ? ANALYTICS_EVENTS.leadFormSubmit
      : channel === "telegram"
        ? ANALYTICS_EVENTS.telegramOpen
        : ANALYTICS_EVENTS.emailOpen,
    { channel },
  );
}
