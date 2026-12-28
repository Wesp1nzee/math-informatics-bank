import Link from "next/link";
import { ArrowRight, ArrowUpRight, ScanLine } from "lucide-react";
import { REQUEST_PATH } from "@/features/tutor-leads/content";
import { subjectNav } from "@/lib/constants/navigation";
import Image from "next/image";
import { Faq } from "./faq";
import { Cube } from "./cube";
import "./mimir.css";

type TeacherProfile = { name: string; approach: string };

export function LandingPage({ teacher }: { teacher?: TeacherProfile }) {
  return (
    <div className="mimir">
      <div className="mimir-width">
        <section className="intro">
          <div className="intro-text">
            <p className="eyeline">
              <i /> Подготовка к ОГЭ и ЕГЭ
            </p>
            <h1>
              <span>Понять,</span>{" "}
              <span>
                а не{" "}
                <em>
                  заучить
                  <svg viewBox="0 0 345 25" preserveAspectRatio="none" aria-hidden>
                    <path
                      d="M4 20Q128 -4 340 9"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                  </svg>
                  .
                </em>
              </span>
            </h1>
            <p className="summary">
              Математика и информатика для 9–11 классов. Решай задачи, изучай разборы и
              готовься к экзаменам в своём темпе.
            </p>
            <div className="choices">
              <Link href="/zadachi" className="action primary">
                Решать задачи <ArrowRight />
              </Link>
              <Link href="/diagnostika" className="action">
                <ScanLine />
                Пройти диагностику
              </Link>
            </div>
          </div>
          <div className="helix" aria-hidden="true">
            <Image src="/mimir/wave.webp" alt="" fill unoptimized preload />
          </div>
        </section>
        <section className="subjects" id="subjects" aria-label="Предметы">
          {subjectNav.map((subject, i) => (
            <Link className="subject" href={subject.href} key={subject.href}>
              <span className="eyeline">{i === 0 ? "01 / MATH" : "02 / CS"}</span>
              <h2>{subject.label}</h2>
              <p>
                {i === 0
                  ? "Алгебра, геометрия и теория вероятностей"
                  : "Алгоритмы, логика и программирование"}
              </p>
              <span className="go">
                <ArrowUpRight />
              </span>
              <div
                className="form"
                style={{ backgroundImage: `url(/mimir/form${i}.webp)` }}
              />
            </Link>
          ))}
        </section>
        <section className="insight reveal" aria-labelledby="insight-title">
          <div>
            <h2 id="insight-title">
              Сложное становится <em>простым.</em>
            </h2>
            <p>
              У игрального кубика на противоположных гранях в сумме семь точек.
              Проследи, как при сборке единица оказывается напротив шестёрки.
            </p>
            <Link href="/articles">
              Смотреть разборы <ArrowRight size={20} />
            </Link>
          </div>
          <Cube />
        </section>
        <section className="tutor-section reveal" id="apply">
          <div>
            <p className="eyeline">Индивидуальные занятия</p>
            <h2>{teacher?.name ?? "Разберёмся вместе"}</h2>
            <p>
              {teacher?.approach ??
                "На пробном занятии разберём твои решения и составим план подготовки к экзамену."}
            </p>
          </div>
          <div>
            <Link href={REQUEST_PATH} className="action primary">
              Записаться на пробное <ArrowUpRight />
            </Link>
            <Link href="/podgotovka">
              Подробнее о занятиях <ArrowRight size={18} />
            </Link>
          </div>
        </section>
        <Faq />
      </div>
    </div>
  );
}
