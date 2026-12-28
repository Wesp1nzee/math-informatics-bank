"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, RotateCcw, Share2 } from "lucide-react";
import { Diagram } from "./diagram";
import type { Extra } from "./extra";
import { challenge, compute, initialValues, limits } from "./engines/experiments";
import { completed, save } from "./progress";
import { Bench } from "./controls";

export function Experiment({ tool }: { tool: Extra }) {
  const { id, labels } = tool;
  const [v, set] = useState(() => initialValues(id)),
    [mode, choose] = useState(0),
    [index, select] = useState(0),
    [done, store] = useState<number[]>([]),
    [answer, write] = useState(""),
    [status, mark] = useState(""),
    [hint, help] = useState(false),
    [link, share] = useState("");
  const bounds = limits(id, v),
    { metrics, note } = compute(id, v);
  const goal = metrics[index % 5],
    practice = mode === 2,
    inverse = index >= 5;
  const target = compute(id, initialValues(id)).metrics[index % 5];
  useEffect(() => {
    const timer = setTimeout(() => {
      store(completed(id));
      const values = location.hash.slice(1).split(",").map(Number);
      if (
        values.length === labels.length &&
        limits(id, values).every(
          ([lo, hi], i) =>
            Number.isInteger(values[i]) && values[i] >= lo && values[i] <= hi,
        )
      ) {
        set(values);
        choose(1);
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [id, labels]);
  function start(m: number, i: number) {
    choose(m);
    select(i);
    write("");
    mark("");
    help(false);
    share("");
    set(m === 2 && i >= 5 ? challenge(id, i % 5) : initialValues(id));
  }
  function change(i: number, n: number) {
    const next = v.map((x, j) => (i === j ? n : x));
    set(limits(id, next).map(([lo, hi], j) => Math.min(hi, Math.max(lo, next[j]))));
    share("");
    mark("");
  }
  function check() {
    const ok = inverse
      ? goal.value === target.value
      : answer.trim() !== "" && Number(answer.replace(",", ".")) === goal.value;
    help(true);
    if (!ok) {
      mark("Попробуй ещё раз.");
      return;
    }
    const list = [...new Set([...done, index])];
    store(list);
    save(id, list);
    mark("Верно!");
  }
  const solved = status === "Верно!";
  return (
    <section className="lab mimir-width">
      <Link href="/lab" className="lab-back">
        <ArrowLeft size={17} />
        Лаборатория
      </Link>
      <div className="lab-row lab-head">
        <h1 className="heading-3">{tool.title}</h1>
        <div className="lab-tabs">
          {["Изучение", "Песочница", "Практика"].map((m, i) => (
            <button key={m} aria-pressed={i === mode} onClick={() => start(i, 0)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {mode === 0 && (
        <div className="lab-guide">
          <p>{tool.description}</p>
          <div className="lab-row">
            <strong>
              {index + 1} / 3 · {tool.steps[index]}
            </strong>
            <button onClick={() => (index === 2 ? start(2, 0) : start(0, index + 1))}>
              {index === 2 ? "К практике" : "Дальше"}
            </button>
          </div>
        </div>
      )}
      {practice && (
        <div className="lab-guide">
          <div className="lab-row">
            <select
              aria-label="Упражнение"
              value={index}
              onChange={(e) => start(2, +e.target.value)}
            >
              {Array.from({ length: 10 }, (_, i) => (
                <option key={i} value={i}>
                  {i + 1} · {i < 5 ? "Прогноз" : "Подбор"}
                  {done.includes(i) ? " ✓" : ""}
                </option>
              ))}
            </select>
            <p>
              {inverse
                ? "Подбери параметры, чтобы получить"
                : "Предскажи результат с точностью до тысячных"}{" "}
              ·{" "}
              <b>
                {goal.label}
                {inverse ? " = " + target.value : ""}
              </b>
            </p>
            <small>Решено {done.length} из 10</small>
          </div>
          <div className="lab-flex">
            {!inverse && (
              <input
                aria-label="Ответ"
                placeholder="Ответ"
                value={answer}
                onChange={(e) => {
                  write(e.target.value);
                  mark("");
                }}
              />
            )}
            {solved ? (
              <>
                <button onClick={() => start(2, index)}>Повторить</button>
                <button className="primary" onClick={() => start(2, (index + 1) % 10)}>
                  Следующее задание
                </button>
              </>
            ) : (
              <>
                <button className="primary" onClick={check}>
                  Проверить
                </button>
                <button onClick={() => help(true)}>Подсказка</button>
              </>
            )}
          </div>
          <p role="status">
            {status} {hint && goal.hint} {solved && " = " + goal.value}
          </p>
        </div>
      )}
      <Bench
        panel={
          <>
            {labels.map((label, i) => (
              <label key={label}>
                {label}
                <div className="lab-slider" style={{ gridTemplateColumns: "1fr 85px" }}>
                  <input
                    aria-label={label + " · ползунок"}
                    type="range"
                    min={bounds[i][0]}
                    max={bounds[i][1]}
                    value={v[i]}
                    onChange={(e) => change(i, +e.target.value)}
                  />
                  <input
                    aria-label={label}
                    type="number"
                    min={bounds[i][0]}
                    max={bounds[i][1]}
                    value={v[i]}
                    onChange={(e) => change(i, Math.round(+e.target.value))}
                  />
                </div>
              </label>
            ))}
            {["sorting", "editor", "recursion", "turtle", "dynamic"].includes(id) && (
              <div className="lab-flex">
                {[-1, 1].map((s) => {
                  const i = id === "dynamic" ? 0 : v.length - 1;
                  return (
                    <button
                      key={s}
                      disabled={v[i] === bounds[i][s < 0 ? 0 : 1]}
                      onClick={() => change(i, v[i] + s)}
                    >
                      {s < 0 ? "Назад" : "Шаг"}
                    </button>
                  );
                })}
              </div>
            )}
            <p>{tool.description}</p>
          </>
        }
      >
        <div className="lab-pad">
          <Diagram id={id} v={v} />
          {note && <code>{note}</code>}
          {id === "games" && <p>В — выигрышная позиция, П — проигрышная.</p>}
          <div className="lab-values">
            {metrics.map((m) => (
              <div key={m.label}>
                <small>{m.label}</small>
                <strong>
                  {practice && !inverse && !solved && goal === m ? "?" : m.value}
                </strong>
              </div>
            ))}
          </div>
        </div>
      </Bench>
      <div className="lab-row lab-actions">
        <button onClick={() => start(mode, index)}>
          <RotateCcw />
          Сбросить
        </button>
        <button
          onClick={async () => {
            const url = location.origin + location.pathname + "#" + v.join(",");
            try {
              await navigator.clipboard.writeText(url);
              share("Ссылка скопирована");
            } catch {
              share(url);
            }
          }}
        >
          <Share2 />
          Поделиться
        </button>
        <Link href={"/zadachi?subject=" + tool.subject}>Банк задач →</Link>
      </div>
      {link}
    </section>
  );
}
