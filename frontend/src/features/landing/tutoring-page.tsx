import Link from "next/link";
import { PageHero } from "@/components/layout/page-hero";
import { Section } from "@/components/layout/section";
import { Button, ButtonArrow } from "@/components/ui/button";
import { TUTORING_FACTS } from "@/features/tutor-leads/content";
import { LeadForm } from "./lead-form";
import { Faq } from "./faq";
import "./mimir.css";
const TRIAL_STEPS = [
  {
    number: "01",
    title: "Диагностика",
    text: "Разбираем несколько задач и находим темы, где теряются баллы.",
  },
  {
    number: "02",
    title: "Пробелы",
    text: "Смотрим, почему решение не сходится и что мешает на экзамене.",
  },
  {
    number: "03",
    title: "План",
    text: "С чего начать, в каком ритме заниматься и как проверять прогресс.",
  },
] as const;

export function TutoringPage() {
  return (
    <>
      <PageHero
        illustration="tutor"
        breadcrumbs={[{ name: "Главная", href: "/" }, { name: "Репетиторство" }]}
        eyebrow="Онлайн · 7–11 классы"
        title={
          <>
            Индивидуальные <em>занятия</em>
          </>
        }
        description="Готовимся к ОГЭ и ЕГЭ по математике и информатике. На первой встрече разберём твои решения и выберем темы, с которых стоит начать."
      >
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild>
            <Link href="#request">
              Обсудить занятия <ButtonArrow />
            </Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href="#trial">Как проходит пробное</Link>
          </Button>
        </div>
      </PageHero>
      <Section id="trial">
        <h2 className="heading-3">Как проходит пробное</h2>
        <ol className="trial-list">
          {TRIAL_STEPS.map((step) => (
            <li key={step.number}>
              <span>{step.number}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </li>
          ))}
        </ol>
      </Section>
      <Section id="about">
        <div className="tutor-grid">
          <h2 className="heading-3">Что разбираем на занятиях</h2>
          <div>
            {TUTORING_FACTS.map((fact) => (
              <article key={fact.title}>
                <h3>{fact.title}</h3>
                <p>{fact.text}</p>
              </article>
            ))}
          </div>
        </div>
      </Section>
      <div className="mimir-width">
        <Faq />
      </div>
      <Section id="request">
        <div className="tutor-grid">
          <div>
            <h2 className="heading-3">Начнём с диагностики</h2>
            <p className="body-large mt-4">
              Оставьте контакт, чтобы договориться о времени пробного занятия.
            </p>
          </div>
          <LeadForm />
        </div>
      </Section>
    </>
  );
}
