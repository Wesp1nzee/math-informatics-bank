import type { Metadata } from "next";

import { SubjectHub } from "@/features/topics/components/subject-hub";
import { SUBJECT_CONTENT } from "@/features/topics/content";
import { PublishedLinks, publishedMetadata } from "@/lib/seo/live";

const content = SUBJECT_CONTENT.informatika;

// Subject hubs list live tasks and articles, so they must not be frozen at build time.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publishedMetadata({
    title: content.metaTitle,
    description: content.metaDescription,
    path: "/informatika",
  });
}

export default function InformatikaPage() {
  return (
    <>
      <SubjectHub subject="informatika" />
      <PublishedLinks path="/informatika" />
    </>
  );
}
