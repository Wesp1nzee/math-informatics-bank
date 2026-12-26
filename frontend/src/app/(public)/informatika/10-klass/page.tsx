import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ContentHubPage } from "@/features/seo/components/content-hub-page";
import { getContentHubByPath } from "@/features/seo/content-pages";
import { PublishedLinks, publishedMetadata } from "@/lib/seo/live";

const hub = getContentHubByPath("/informatika/10-klass");

export async function generateMetadata(): Promise<Metadata> {
  return publishedMetadata({
    title: hub?.metaTitle ?? "Информатика 10 класс",
    description:
      hub?.metaDescription ??
      "Темы, задачи и подготовка к ЕГЭ по информатике для 10 класса.",
    path: "/informatika/10-klass",
  });
}

export default function Informatika10KlassPage() {
  if (!hub) notFound();
  return (
    <>
      <ContentHubPage hub={hub} />
      <PublishedLinks path="/informatika/10-klass" />
    </>
  );
}
