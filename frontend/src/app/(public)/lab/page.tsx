import { Catalog } from "@/features/lab/catalog";
import { buildMetadata } from "@/lib/seo/metadata";
import { description } from "@/features/lab/registry";
import "@/features/lab/lab.css";
export const metadata = buildMetadata({
  title: "Лаборатория математики и информатики — mimir",
  description,
  path: "/lab",
});
export default function Page() {
  return <Catalog />;
}
