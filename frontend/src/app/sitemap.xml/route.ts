import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { siteConfig } from "@/lib/constants/site";
import sitemap from "@/lib/seo/sitemap";
import { isServerApiConfigured } from "@/lib/api/server";

export const dynamic = "force-dynamic";
let lastGood: string | undefined;
const directory = process.env.SITEMAP_CACHE_DIR;
const filename = Buffer.from(siteConfig.url).toString("base64url") + ".xml";

async function persist(xml: string) {
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  const tmp = join(directory, randomUUID());
  await writeFile(tmp, xml);
  await rename(tmp, join(directory, filename));
}

export async function GET() {
  const headers = {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "no-store",
  };
  try {
    const routes = await sitemap();
    if (
      isServerApiConfigured() &&
      (!routes.some((r) => r.url.includes("/zadachi/")) ||
        !routes.some((r) => r.url.includes("/articles/")))
    )
      throw new Error("Missing published content");
    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      routes
        .map(({ url, lastModified, priority, changeFrequency }) => {
          const loc = url
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;");
          const date = lastModified
            ? "<lastmod>" + new Date(lastModified).toISOString() + "</lastmod>"
            : "";
          return `<url><loc>${loc}</loc>${date}<changefreq>${changeFrequency}</changefreq><priority>${priority}</priority></url>`;
        })
        .join("\n") +
      "\n</urlset>";
    if (xml !== lastGood) {
      await persist(xml).catch(() => console.warn("Sitemap snapshot write failed"));
      lastGood = xml;
    }
    return new Response(xml, { headers });
  } catch {
    const previous =
      lastGood ??
      (directory &&
        (await readFile(join(directory, filename), "utf8").catch(() => undefined)));
    if (previous)
      return new Response(previous, {
        headers: { ...headers, "X-Sitemap-Stale": "1" },
      });
    return new Response(null, { status: 503, headers: { "Retry-After": "300" } });
  }
}
