import type { Metadata } from "next";

import { PageHero } from "@/components/layout/page-hero";
import { Section } from "@/components/layout/section";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { DemoNotice } from "@/components/ui/demo-notice";
import { StateMessage } from "@/components/ui/state-message";
import { getTasks, type TaskFilters } from "@/features/tasks/api";
import { Pagination } from "@/features/tasks/components/pagination";
import { TaskFilters as TaskFiltersBar } from "@/features/tasks/components/task-filters";
import { TaskList } from "@/features/tasks/components/task-list";
import {
  parsePageParam,
  parseTaskFilters,
  type RawSearchParams,
} from "@/features/tasks/search-params";
import { describeApiError } from "@/lib/api/errors";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { PublishedLinks, publishedMetadata } from "@/lib/seo/live";
import { formatTaskCount } from "@/lib/utils/format";
import { buildQueryHref } from "@/lib/utils/url";
import Link from "next/link";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const filters = parseTaskFilters(params);
  const paged = page > 1 && !filters.subject && !filters.level;
  return publishedMetadata({
    title:
      "Банк задач по математике и информатике" + (paged ? ` — страница ${page}` : ""),
    description:
      "Задачи ОГЭ и ЕГЭ по математике и информатике с ответами и пошаговыми решениями. Фильтры по предмету и сложности, без регистрации.",
    path: paged ? `/zadachi?page=${page}` : "/zadachi",
  });
}

const BASE_PATH = "/zadachi";

function catalogueHref(filters: TaskFilters, page: number): string {
  return buildQueryHref(BASE_PATH, {
    subject: filters.subject,
    level: filters.level,
    page: page > 1 ? page : undefined,
  });
}

async function TaskCatalogue({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const params = await searchParams;
  const filters = parseTaskFilters(params);
  const page = parsePageParam(params.page);

  let result;
  try {
    result = await getTasks(filters, page);
  } catch (error) {
    return (
      <StateMessage
        title="Не удалось загрузить задачи"
        description={describeApiError(error)}
        action={
          <Button asChild variant="secondary" size="sm">
            <Link href={BASE_PATH}>Сбросить фильтры</Link>
          </Button>
        }
      />
    );
  }

  const isFiltered = Boolean(filters.subject || filters.level);

  return (
    <div>
      <TaskFiltersBar basePath={BASE_PATH} filters={filters} />

      {result.items.length === 0 ? (
        <StateMessage
          title="Ничего не найдено"
          description="По выбранным фильтрам задач нет. Попробуйте изменить условия."
          action={
            isFiltered ? (
              <Button asChild variant="secondary" size="sm">
                <Link href={BASE_PATH}>Показать все задачи</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <p className="text-ink-soft mb-6 text-sm">
            {formatTaskCount(result.total)}
            {result.pageCount > 1
              ? ` · страница ${result.page} из ${result.pageCount}`
              : null}
          </p>

          <TaskList tasks={result.items} />

          <Pagination
            className="mt-12"
            page={result.page}
            pageCount={result.pageCount}
            hrefForPage={(targetPage) => catalogueHref(filters, targetPage)}
          />
        </>
      )}

      {result.isDemo ? (
        <div className="mt-10">
          <DemoNotice>
            Показан встроенный демонстрационный набор задач. Он будет заменён содержимым
            банка, как только будет подключён API.
          </DemoNotice>
        </div>
      ) : null}
    </div>
  );
}

export default function TasksPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", path: "/" },
          { name: "Задачи", path: "/zadachi" },
        ])}
      />
      <PageHero
        illustration="tasks"
        breadcrumbs={[{ name: "Главная", href: "/" }, { name: "Задачи" }]}
        eyebrow="Практика · ОГЭ и ЕГЭ"
        title={
          <>
            Банк <em>задач</em>
          </>
        }
        description="Выбери предмет и сложность. Реши задачу, проверь ответ и сравни своё решение с пошаговым разбором."
      />
      <Section bordered>
        <TaskCatalogue searchParams={searchParams} />
      </Section>
      <PublishedLinks path="/zadachi" />
    </>
  );
}
