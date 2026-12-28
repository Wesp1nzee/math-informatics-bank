import { Experiment } from "@/features/lab/experiment";
import { getTasks } from "@/features/tasks/api";
import { notFound } from "next/navigation";
import { buildMetadata } from "@/lib/seo/metadata";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbJsonLd } from "@/lib/seo/json-ld";
import { catalog as tools } from "@/features/lab/extra";
import { Workshop } from "@/features/lab/workshop";
import "@/features/lab/lab.css";

type Props = { params: Promise<{ tool: string }> };
export function generateStaticParams() {
  return tools.map((t) => ({ tool: t.id }));
}
async function resolve({ params }: Props) {
  const { tool } = await params;
  return tools.find((t) => t.id === tool) ?? notFound();
}
export async function generateMetadata(props: Props) {
  const t = await resolve(props);
  return buildMetadata({
    title: t.title + " — Лаборатория mimir",
    description: t.description,
    path: "/lab/" + t.id,
  });
}
export default async function Page(props: Props) {
  const t = await resolve(props);
  if ("labels" in t) return <Experiment tool={t} key={t.id} />;
  const pattern = {
    functions: /график|функци|логарифм/i,
    derivative: /производн|касател/i,
    trigonometry: /тригоном|синус/i,
    logic: /логич|истинност/i,
    python: /python|программ|алгоритм/i,
    "number-systems": /счислен|двоич/i,
  }[t.id];
  const related = await getTasks({ subject: t.subject })
    .then(({ items }) =>
      items
        .filter((item) => pattern.test([item.title, ...item.topics].join(" ")))
        .map(({ id, title }) => ({ id, title })),
    )
    .catch(() => []);
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Главная", path: "/" },
          { name: "Лаборатория", path: "/lab" },
          { name: t.title, path: "/lab/" + t.id },
        ])}
      />
      <Workshop key={t.id} tool={t} related={related} />
    </>
  );
}
