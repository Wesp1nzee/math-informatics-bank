import Image from "next/image";
import type { ReactNode } from "react";
import { Container } from "@/components/layout/container";
import { Breadcrumbs, type BreadcrumbItem } from "@/components/seo/breadcrumbs";

const illustrations = {
  matematika: "form0",
  informatika: "form1",
  tasks: "stack",
  articles: "bloom",
  diagnostics: "signal",
  tutor: "wave",
} as const;

type PageHeroProps = {
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  breadcrumbs?: readonly BreadcrumbItem[];
  children?: ReactNode;
  illustration?: keyof typeof illustrations;
};

export function PageHero({
  eyebrow,
  title,
  description,
  breadcrumbs,
  children,
  illustration,
}: PageHeroProps) {
  return (
    <section className="page-intro" data-art={illustration}>
      <Container>
        {breadcrumbs?.length ? <Breadcrumbs items={breadcrumbs} /> : null}
        <div className="page-intro-row">
          <div className="page-copy">
            {eyebrow && <span className="eyebrow">{eyebrow}</span>}
            <h1 className="heading-2">{title}</h1>
            {description && <p className="body-large mt-5">{description}</p>}
            {children}
          </div>
          {illustration && (
            <div className="page-art">
              <Image
                src={`/mimir/${illustrations[illustration]}.webp`}
                alt=""
                unoptimized
                fill
                loading="eager"
              />
            </div>
          )}
        </div>
      </Container>
    </section>
  );
}
