"use client";
import { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, RotateCcw, Share2, Lightbulb } from "lucide-react";
import type { Tool } from "./registry";
import { initial, restore, serialize, type State, type Patch } from "./state";
import { lessons } from "./content/lessons";
import { correct, exercises } from "./content/exercises";
import { completed, save, total } from "./progress";
import { Graphs } from "./modules/graphs";
import { Trig } from "./modules/trig";
import { Logic } from "./modules/logic";
import { Numbers } from "./modules/numbers";
import { TablePrediction, BinaryPrediction } from "./modules/prediction";
import { Python } from "./modules/python";

const modes = ["Изучение", "Песочница", "Практика"];
export function Workshop({
  tool,
  related = [],
}: {
  tool: Tool;
  related?: { id: string; title: string }[];
}) {
  const { id } = tool,
    lesson = lessons[id];
  const [mode, select] = useState(0),
    [index, setIndex] = useState(0),
    [seed, setSeed] = useState(0);
  const tasks = useMemo(() => exercises(seed)[id], [id, seed]),
    task = tasks[index];
  const [start, base] = useState<State>(() => ({
    ...initial(id),
    ...lesson.steps[0][2],
  }));
  const [s, set] = useState(start),
    [version, bump] = useState(0);
  const [done, progress] = useState<number[]>([]),
    [local, stored] = useState(true);
  const [answer, write] = useState(""),
    [attempts, attempt] = useState(0),
    [hint, help] = useState(false),
    [solved, pass] = useState(false),
    [reveal, show] = useState(false),
    [wrong, miss] = useState(false);
  const [share, message] = useState("");
  useEffect(() => {
    function read() {
      progress(completed(id));
      if (!location.hash.startsWith("#v1=")) return;
      const state = restore(id, location.hash);
      if (!state) {
        message("Не удалось прочитать параметры ссылки.");
        return;
      }
      select(1);
      setIndex(0);
      set(state);
      base(state);
      bump((v) => v + 1);
    }
    const timer = setTimeout(read, 0);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", read);
    };
  }, [id]);
  function reset(state: State) {
    base(state);
    set(state);
    write("");
    attempt(0);
    help(false);
    pass(false);
    show(false);
    miss(false);
    message("");
    bump((v) => v + 1);
  }
  function change(m: number, i: number, nextSeed = seed) {
    select(m);
    setIndex(i);
    setSeed(nextSeed);
    reset({
      ...initial(id),
      ...(m === 0
        ? lesson.steps[i][2]
        : m === 2
          ? exercises(nextSeed)[id][i].start
          : {}),
    });
    if (location.hash)
      history.replaceState(history.state, "", location.pathname + location.search);
  }
  function update(p: Patch) {
    set((prev) => ({ ...prev, ...p }));
    message("");
    miss(false);
  }
  function illustrate() {
    if (id === "number-systems") {
      if (index === 1) set({ ...start, digits: "111" });
      else if (index === 2) set({ ...start, from: 7 });
      else if (index === 5) set({ ...start, digits: "146" });
      else if (index === 8) set({ ...start, operand: "101" });
    }
  }
  function check() {
    if (correct(task, s, answer)) {
      pass(true);
      miss(false);
      illustrate();
      const values = Array.from(new Set([...completed(id), ...done, index]));
      progress(values);
      stored(save(id, values));
    } else {
      attempt(attempts + 1);
      help(true);
      miss(true);
    }
  }
  async function copy() {
    const link = location.origin + location.pathname + serialize(id, s);
    try {
      await navigator.clipboard.writeText(link);
      message("Ссылка скопирована");
    } catch {
      message(link);
    }
  }
  const practice = mode === 2;
  const predict = practice && !solved && !reveal && typeof task.answer === "string";
  const props = { s, update, predict };
  const prediction = {
    answer,
    write: (v: string) => {
      write(v);
      miss(false);
    },
  };
  const fillTable = id === "logic" && index === 1;
  const fillBits = id === "number-systems" && [0, 6, 7].includes(index);
  return (
    <section className="lab mimir-width" data-tool={id}>
      <Link href="/lab" className="lab-back">
        <ArrowLeft size={17} /> Лаборатория
      </Link>
      <div className="lab-row lab-head">
        <h1 className="heading-3">{tool.title}</h1>
        <div className="lab-tabs">
          {modes.map((m, i) => (
            <button
              key={m}
              aria-pressed={i === mode}
              onClick={() => {
                if (i !== mode)
                  change(
                    i,
                    i === 2
                      ? Math.max(
                          0,
                          tasks.findIndex((_, j) => !done.includes(j)),
                        )
                      : 0,
                  );
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </div>
      {mode === 0 && (
        <div className="lab-guide">
          <div className="lab-row">
            <select
              aria-label="Эксперимент"
              value={index}
              onChange={(e) => change(0, +e.target.value)}
            >
              {lesson.steps.map(([name], i) => (
                <option key={i} value={i}>
                  {i + 1}. {name}
                </option>
              ))}
            </select>
            <p>{lesson.steps[index][1]}</p>
            <button
              onClick={() =>
                index === lesson.steps.length - 1 ? change(2, 0) : change(0, index + 1)
              }
            >
              {index === lesson.steps.length - 1 ? "К практике" : "Дальше"}
              <ArrowRight />
            </button>
          </div>
          <details>
            <summary>Коротко о теме</summary>
            {lesson.theory}
          </details>
        </div>
      )}
      {practice && (
        <form
          className="lab-guide"
          onSubmit={(e) => {
            e.preventDefault();
            if (!solved && !reveal) check();
          }}
        >
          <div className="lab-row">
            <select
              aria-label="Упражнение"
              value={index}
              onChange={(e) => change(2, +e.target.value)}
            >
              {tasks.map((_, i) => (
                <option key={i} value={i}>
                  {i + 1} / {total} ·{" "}
                  {i < 3 ? "Базовый" : i < 7 ? "Средний" : "Сложный"}
                  {done.includes(i) ? " · Решено" : ""}
                </option>
              ))}
            </select>
            <p>
              {task.question.startsWith("Найди ошибку") ||
              task.question.startsWith("Предскажи") ||
              task.question.startsWith("Реши самостоятельно")
                ? ""
                : task.question.startsWith("Восстанови")
                  ? "Восстанови закономерность · "
                  : id === "python"
                    ? "Предскажи результат · "
                    : typeof task.answer === "function"
                      ? "Проведи эксперимент · "
                      : "Реши самостоятельно · "}
              {task.question}
            </p>
            <small>
              Решено {done.length} из {total}
            </small>
          </div>
          <div className="lab-flex">
            {!solved && !reveal && (
              <>
                {typeof task.answer === "string" && !fillTable && (
                  <input
                    aria-label="Ответ"
                    placeholder="Ответ"
                    value={answer}
                    maxLength={80}
                    onChange={(e) => {
                      write(e.target.value);
                      miss(false);
                    }}
                    required
                  />
                )}
                <button
                  className="primary"
                  type="submit"
                  disabled={fillTable && !/^[01]{4}$/.test(answer)}
                >
                  Проверить
                </button>
                <button type="button" onClick={() => help(!hint)}>
                  <Lightbulb />
                  Подсказка
                </button>
                {attempts >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      show(true);
                      illustrate();
                    }}
                  >
                    Разобрать решение
                  </button>
                )}
              </>
            )}
            {(solved || reveal) && (
              <>
                <button type="button" onClick={() => reset(start)}>
                  Повторить
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => change(2, (index + 1) % total)}
                >
                  Следующее задание
                  <ArrowRight />
                </button>
              </>
            )}
            {id === "number-systems" && index === 0 && (
              <button type="button" onClick={() => change(2, index, seed + 1)}>
                Другой вариант
              </button>
            )}
          </div>
          <div role="status">
            {solved || reveal ? (
              <p>
                <strong>{solved ? "Верно! " : "Разбор. "}</strong>
                {task.solution}
              </p>
            ) : (
              <>
                {wrong && <span>Пока не получилось. Попробуй ещё раз. </span>}
                {hint && task.hint}
              </>
            )}
            {!local && (
              <p>
                Память браузера недоступна. Прогресс сохранится только до закрытия
                страницы.
              </p>
            )}
          </div>
        </form>
      )}
      <div key={version} className="ym-hide-content">
        {predict && fillTable ? (
          <TablePrediction {...prediction} />
        ) : predict && fillBits ? (
          <BinaryPrediction {...prediction} s={s} index={index} />
        ) : predict && id === "number-systems" ? (
          <div className="lab-predict">
            <h3>Разряды и веса</h3>
            <div className="lab-items">
              {Array.from(index === 1 ? "1?1" : s.digits, (digit, i) => (
                <span key={i}>
                  {digit}
                  <small>
                    {index === 2 ? "b" : s.from}
                    <sup>{s.digits.length - i - 1}</sup>
                  </small>
                </span>
              ))}
            </div>
            <p>
              Умножь каждую цифру на вес под ней и сложи произведения. После проверки
              можно разобрать перевод по шагам.
            </p>
          </div>
        ) : predict && id === "logic" ? (
          <div className="lab-predict">
            <h3>{s.logic}</h3>
            <p>
              После проверки сравни свой ответ с таблицей и проследи за сигналами на
              схеме.
            </p>
          </div>
        ) : id === "python" ? (
          predict ? (
            <div className="lab-predict">
              <h3>Предскажи результат</h3>
              <pre>{s.code}</pre>
              {s.stdin && <p>Ввод · {s.stdin}</p>}
              <small>Пошаговое выполнение откроется после решения или разбора.</small>
            </div>
          ) : (
            <Python {...props} />
          )
        ) : id === "logic" ? (
          <Logic {...props} />
        ) : id === "number-systems" ? (
          <Numbers {...props} />
        ) : id === "trigonometry" ? (
          <Trig {...props} />
        ) : (
          <Graphs {...props} derivative={id === "derivative"} />
        )}
      </div>
      <div className="lab-row lab-actions">
        <div className="lab-flex">
          <button onClick={() => reset(start)}>
            <RotateCcw />
            Сбросить
          </button>
          <button onClick={copy}>
            <Share2 />
            Поделиться
          </button>
        </div>
        <Link href={"/zadachi?subject=" + tool.subject}>
          Банк задач <ArrowRight size={17} />
        </Link>
      </div>
      {related.map((t) => (
        <Link className="lab-back" key={t.id} href={"/zadachi/" + t.id}>
          Задача · {t.title} <ArrowRight size={16} />
        </Link>
      ))}
      {id === "python" && (
        <small>
          Ссылка включает код и стандартный ввод. Не указывай личные данные.
        </small>
      )}
      <div role="status">
        {share.startsWith("http") ? (
          <input
            readOnly
            aria-label="Ссылка на эксперимент"
            onFocus={(e) => e.target.select()}
            value={share}
          />
        ) : (
          share
        )}
      </div>
    </section>
  );
}
