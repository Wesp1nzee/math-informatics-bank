import "server-only";
import { cache } from "react";
import Link from "next/link";
import { z } from "zod";
import { Section } from "@/components/layout/section";
import { isServerApiConfigured, serverRequest } from "@/lib/api/server";
import { buildMetadata, type PageMetadataInput } from "./metadata";

const pathPattern = /^\/(?:[a-z0-9_-]+(?:\/[a-z0-9_-]+)*)?$/;
const publication = z.object({
  title: z.string().min(15).max(85),
  description: z.string().min(45).max(220),
  links: z
    .array(
      z.object({
        path: z.string().regex(pathPattern),
        label: z.string().min(2).max(160),
      }),
    )
    .max(3),
});

// Deduplicate the metadata and the links within a single render only.
const readPage = cache(async (path: string) => {
  if (!isServerApiConfigured() || !pathPattern.test(path)) return null;
  try {
    const data = await serverRequest<unknown>("/seo/page", {
      searchParams: { path },
      signal: AbortSignal.timeout(650),
    });
    return publication.nullable().parse(data);
  } catch {
    return null;
  }
});

export async function publishedMetadata(input: PageMetadataInput) {
  const page = input.noIndex ? null : await readPage(input.path);
  return buildMetadata(
    page ? { ...input, title: page.title, description: page.description } : input,
  );
}

export async function PublishedLinks({ path }: { path: string }) {
  const page = await readPage(path);
  if (!page?.links.length) return null;
  return (
    <Section bordered>
      <nav aria-label="По теме" data-seo-links="">
        <h2 className="text-xl font-semibold">По теме</h2>
        <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
          {page.links.map((link) => (
            <li key={link.path}>
              <Link className="underline underline-offset-4" href={link.path}>
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </Section>
  );
}
