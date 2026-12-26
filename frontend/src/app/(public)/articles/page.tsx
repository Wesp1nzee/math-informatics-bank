import type { Metadata } from "next";

import { PageHero } from "@/components/layout/page-hero";
import { Section } from "@/components/layout/section";
import { JsonLd } from "@/components/seo/json-ld";
import { DemoNotice } from "@/components/ui/demo-notice";
import { ArticleCard } from "@/features/articles/components/article-card";
import { getArticles } from "@/features/articles/api";
import { isSeoArticleSlug } from "@/features/seo/pages";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { PublishedLinks, publishedMetadata } from "@/lib/seo/live";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return publishedMetadata({
    title: "Статьи и разборы",
    description:
      "Разборы задач, типичных ошибок и способов мышления по математике и информатике для подготовки к ОГЭ и ЕГЭ.",
    path: "/articles",
  });
}

export default async function ArticlesPage() {
  const { items: allItems, isDemo, unavailable } = await getArticles();
  const items = allItems.filter((article) => !isSeoArticleSlug(article.slug));

  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", path: "/" },
          { name: "Статьи", path: "/articles" },
        ])}
      />
      <PageHero
        illustration="articles"
        breadcrumbs={[{ name: "Главная", href: "/" }, { name: "Статьи" }]}
        eyebrow="Библиотека"
        title={
          <>
            Статьи и <em>разборы</em>
          </>
        }
        description="От первой идеи до ответа. Изучай приёмы решения и проверяй себя на примерах из ОГЭ и ЕГЭ."
      />

      <Section bordered>
        <ul className="desk:grid-cols-3 m-0 grid list-none gap-4 p-0 sm:grid-cols-2 md:gap-6">
          {items.map((article) => (
            <li key={article.slug} className="flex">
              <ArticleCard article={article} />
            </li>
          ))}
        </ul>

        {unavailable && (
          <p role="status">Не удалось загрузить статьи. Попробуйте позже.</p>
        )}
        {isDemo ? (
          <div className="mt-10">
            <DemoNotice>
              Показан встроенный демонстрационный набор статей. Подключите API, чтобы
              читать материалы из базы.
            </DemoNotice>
          </div>
        ) : null}
      </Section>
      <PublishedLinks path="/articles" />
    </>
  );
}
