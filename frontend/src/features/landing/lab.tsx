"use client";
import { Plot } from "./plot";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function Lab() {
  const [x, setX] = useState(2);
  const [answer, setAnswer] = useState<number>();
  const y = x * x - 1;
  return (
    <section className="lab reveal">
      <div>
        <p className="eyeline">Мини-практика</p>
        <h2>Попробуй сам</h2>
        <p>
          <span className="js-only">
            Меняй x ползунком и следи за оранжевой точкой.{" "}
          </span>
          Чему равна функция при x = {x}?
        </p>
        <p className="formula-plain">f(x) = x² − 1</p>
        <p className="no-js-only">При x = 2 получаем 2² − 1 = 3.</p>
        <div role="group" aria-label="Варианты ответа">
          {[-1, 0, 3, 8].map((n) => (
            <button key={n} aria-pressed={answer === n} onClick={() => setAnswer(n)}>
              {n}
            </button>
          ))}
        </div>
        <div aria-live="polite" className="result">
          {answer === undefined ? (
            <Link href="/articles">
              Читать разборы <ArrowRight size={18} />
            </Link>
          ) : answer === y ? (
            <>
              <b>Верно.</b> ({x})² − 1 = {y}.{" "}
              <Link href="/zadachi">
                Ещё задачи <ArrowRight size={18} />
              </Link>
            </>
          ) : (
            <>
              <b>Не совсем.</b> Сначала возведи {x} в квадрат.{" "}
              <button onClick={() => setAnswer(undefined)}>Попробовать снова</button>
            </>
          )}
        </div>
      </div>
      <Plot
        x={x}
        onSelect={(value) => {
          setX(value);
          setAnswer(undefined);
        }}
        locked={answer !== undefined}
      />
    </section>
  );
}
