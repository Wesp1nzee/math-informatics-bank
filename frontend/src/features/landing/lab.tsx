"use client";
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
            Меняй значение x и следи за точкой на параболе.{" "}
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
      <div className="plot">
        <svg
          viewBox="0 0 360 260"
          role="img"
          aria-label="График функции x в квадрате минус один"
        >
          <defs>
            <pattern
              id="grid"
              width="22"
              height="22"
              x="4"
              y="12"
              patternUnits="userSpaceOnUse"
            >
              <path d="M22 0H0V22" stroke="currentColor" opacity=".14" fill="none" />
            </pattern>
          </defs>
          <rect width="360" height="260" fill="url(#grid)" />
          <path d="M0 210H360M180 0V260" stroke="currentColor" opacity=".5" />
          <path
            d="M48 34Q180 430 312 34"
            stroke="var(--iris)"
            strokeWidth="4"
            fill="none"
          />
          <path
            d={`M${180 + 44 * x} 210v${-22 * y}H180`}
            stroke="currentColor"
            strokeDasharray="4"
            fill="none"
          />
          <circle cx={180 + 44 * x} cy={210 - 22 * y} r="8" fill="#ff692e" />
          <text x="342" y="201" fill="currentColor">
            x
          </text>
          <text x="189" y="24" fill="currentColor">
            y
          </text>
        </svg>
        <label>
          x = {x}
          <input
            aria-label="Значение x"
            type="range"
            min={-3}
            max={3}
            value={x}
            onChange={(e) => {
              setX(Number(e.target.value));
              setAnswer(undefined);
            }}
          />
        </label>
      </div>
    </section>
  );
}
