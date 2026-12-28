import { useState, useEffect, useRef } from "react";
import { Pause, Play, Square, StepForward, StepBack, RotateCcw } from "lucide-react";
import type { Trace } from "../engines/python";
import { examples, example } from "../content/examples";
import { Bench, Slider } from "../controls";
import type { Props } from "../state";

function highlight(line: string) {
  return line
    .split(
      /(#.*|"[^"]*"|'[^']*'|\b(?:if|elif|else|for|in|while|return|def|print|input|range|and|not|or|True|False|None|\d+)\b)/g,
    )
    .map((token, i) =>
      i % 2 ? (
        <span
          key={i}
          style={{
            color: /^['"#]/.test(token)
              ? "var(--color-success)"
              : /^\d/.test(token)
                ? "var(--color-warning)"
                : "var(--iris)",
          }}
        >
          {token}
        </span>
      ) : (
        token
      ),
    );
}
export function Python({ s, update }: Props) {
  const [index, set] = useState(-1),
    [playing, play] = useState(false),
    [busy, wait] = useState(false);
  const [trace, load] = useState<Trace>({ frames: [] });
  const worker = useRef<Worker | null>(null),
    timer = useRef<number>(0);
  const pre = useRef<HTMLPreElement>(null),
    editor = useRef<HTMLTextAreaElement>(null);
  const frame = trace.frames[index],
    last = trace.frames.length - 1;
  const [preset, choose] = useState(
    Math.max(
      0,
      examples.findIndex(([, code]) => code === s.code),
    ),
  );
  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    clearTimeout(timer.current);
  }
  useEffect(() => cancel, []);
  function stop() {
    cancel();
    wait(false);
    play(false);
    set(-1);
    load({ frames: [] });
  }
  function run(auto: boolean) {
    if (busy) return;
    if (last >= 0) {
      set(index === last ? 0 : index + 1);
      play(auto && last > 0 && index + 1 !== last);
      return;
    }
    wait(true);
    const w = new Worker(new URL("../engines/trace.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    function finish(result: Trace) {
      cancel();
      wait(false);
      load(
        !result.error && !result.frames.length
          ? { ...result, error: "Введи хотя бы одну команду" }
          : result,
      );
      set(result.frames.length ? 0 : -1);
      play(auto && !result.error && result.frames.length > 1);
    }
    const error = (message: string) => finish({ frames: [], error: message });
    timer.current = window.setTimeout(
      () => error("Время выполнения превысило 3 секунды"),
      3000,
    );
    w.onerror = () => error("Не удалось запустить интерпретатор");
    w.onmessage = ({ data }) => finish(data);
    w.postMessage({ code: s.code, stdin: s.stdin });
  }
  useEffect(() => {
    if (playing && index < last) {
      const id = setTimeout(() => {
        set(index + 1);
        if (index + 1 === last) play(false);
      }, 1500 / s.speed);
      return () => clearTimeout(id);
    }
  }, [index, playing, s.speed, last]);
  useEffect(() => {
    const el = editor.current;
    if (el && frame)
      el.scrollTop = Math.max(0, (frame.line - 1) * 25 - el.clientHeight / 2);
  }, [frame]);
  function jump(i: number) {
    play(false);
    set(i);
  }
  function reset(i: number) {
    stop();
    choose(i);
    update(example(i));
  }
  return (
    <Bench
      panel={
        <>
          <label>
            Стандартный ввод
            <textarea
              rows={2}
              maxLength={2048}
              value={s.stdin}
              onChange={(e) => {
                stop();
                update({ stdin: e.target.value });
              }}
            />
          </label>
          <h3>Переменные</h3>
          {frame?.variables.length ? (
            frame.variables.map((v) => (
              <div key={v.name}>
                <code>
                  {v.name} = {v.value}
                </code>
                {v.items && (
                  <div className="lab-items">
                    {v.items.map((item, i) => (
                      <span key={i}>
                        <small>{i}</small>
                        {item}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))
          ) : (
            <p>Пока переменных нет.</p>
          )}
          <h3>Вывод</h3>
          <pre className="lab-terminal">{frame?.output || "—"}</pre>
          <h3>Стек вызовов</h3>
          <code>{frame?.stack.join(" → ") || "—"}</code>
        </>
      }
    >
      <div className="lab-pad ym-hide-content">
        <div className="lab-row">
          <select
            aria-label="Учебный пример"
            value={s.code === examples[preset][1] ? preset : ""}
            onChange={(e) => reset(+e.target.value)}
          >
            <option disabled value="">
              Свой код
            </option>
            {examples.map(([name], i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
          <button onClick={() => reset(preset)}>Сбросить код</button>
        </div>
        <div className="lab-editor">
          <pre ref={pre} aria-hidden>
            {s.code.split("\n").map((l, i) => (
              <div key={i} data-current={frame?.line === i + 1}>
                <span>{i + 1}</span>
                {highlight(l)}
                {"\n"}
              </div>
            ))}
          </pre>
          <textarea
            ref={editor}
            aria-label="Код Python"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            wrap="off"
            maxLength={4096}
            value={s.code}
            onChange={(e) => {
              stop();
              update({ code: e.target.value });
            }}
            onScroll={(e) =>
              pre.current?.scrollTo(
                e.currentTarget.scrollLeft,
                e.currentTarget.scrollTop,
              )
            }
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                const el = e.currentTarget,
                  line = s.code.slice(0, el.selectionStart).split("\n").at(-1)!;
                const indent =
                  line.match(/^ */)![0] + (line.trimEnd().endsWith(":") ? "    " : "");
                if (indent && s.code.length + indent.length < 4096) {
                  e.preventDefault();
                  stop();
                  const pos = el.selectionStart + 1 + indent.length;
                  update({
                    code:
                      s.code.slice(0, el.selectionStart) +
                      "\n" +
                      indent +
                      s.code.slice(el.selectionEnd),
                  });
                  requestAnimationFrame(() => el.setSelectionRange(pos, pos));
                }
              }
            }}
          />
        </div>
        <div className="lab-flex lab-playback">
          <button
            className="primary"
            disabled={busy || !s.code.trim()}
            onClick={() => (playing ? play(false) : run(true))}
          >
            {playing ? (
              <>
                <Pause />
                Пауза
              </>
            ) : (
              <>
                <Play />
                {busy ? "Выполнение…" : "Запустить"}
              </>
            )}
          </button>
          <button
            disabled={index < 0}
            onClick={() => jump(index - 1)}
            aria-label="Предыдущий шаг"
          >
            <StepBack />
          </button>
          <button
            disabled={busy || (index === last && last >= 0) || !s.code.trim()}
            onClick={() => run(false)}
          >
            <StepForward />
            Шаг
          </button>
          <button
            aria-label="Остановить"
            disabled={!busy && !trace.error && last < 0}
            onClick={stop}
          >
            <Square />
          </button>
          <button
            aria-label="Перезапустить"
            disabled={last < 0}
            onClick={() => {
              set(0);
              play(last > 0);
            }}
          >
            <RotateCcw />
          </button>
        </div>
        {trace.error && <p role="alert">{trace.error}</p>}
        {frame && !playing && index < last && (
          <Forecast trace={trace} key={index} index={index} advance={jump} />
        )}
        <label>
          История · шаг {index + 1} из {last + 1}
          <input
            type="range"
            min={0}
            max={last + 1}
            value={index + 1}
            disabled={last < 0}
            onChange={(e) => jump(+e.target.value - 1)}
          />
        </label>
        <Slider
          name="Скорость"
          min={1}
          max={10}
          step={1}
          value={s.speed}
          onChange={(speed) => update({ speed })}
        />
        <details>
          <summary>Как работает учебный Python</summary>
          <p>
            Шаг показывает состояние после строки в текущем вызове. Заголовок цикла
            проверяется и при выходе. Вводи по одному значению на строку.
          </p>
          <p>
            Доступны числа в безопасном диапазоне JavaScript, простые строки, списки,
            множества, словари, индексы и срезы, присваивания, if, for, while, break,
            continue, def и return. Используй input, print, int, str, abs, len, sum,
            min, max, range, list, set и методы append, add, get, lower, upper. Диапазон
            хранится как список. Числа выводятся без конечного .0. Цепочки сравнений
            записывай через and. Импорта, классов и доступа к браузеру нет.
          </p>
          <p>
            Ограничения — 500 шагов, 31 вложенный вызов, 2048 элементов, 4096 символов
            вывода, 3 секунды на расчёт.
          </p>
        </details>
      </div>
    </Bench>
  );
}

function Forecast({
  trace,
  index,
  advance,
}: {
  trace: Trace;
  index: number;
  advance: (index: number) => void;
}) {
  const [answer, write] = useState(""),
    [status, set] = useState("");
  const current = trace.frames[index];
  const nextIndex = trace.frames.findIndex(
    (f, i) =>
      i > index &&
      (f.output !== current.output ||
        f.variables.some(
          (v) =>
            !current.variables.some(
              (prev) => prev.name === v.name && prev.value === v.value,
            ),
        )),
  );
  if (nextIndex < 0) return null;
  const frame = trace.frames[nextIndex];
  const variable = frame.variables.find(
    (v) =>
      !current.variables.some((prev) => prev.name === v.name && prev.value === v.value),
  );
  const output = frame.output.slice(current.output.length).trimEnd();
  const target = output || variable?.value;
  if (!target || target.length > 120 || target.includes("\n")) return null;
  return (
    <details>
      <summary>Предскажи результат</summary>
      <form
        className="lab-forecast"
        onSubmit={(e) => {
          e.preventDefault();
          set(
            answer.trim() === target.trim()
              ? "Верно! Проверь по истории."
              : "Проверь порядок операций и текущие значения переменных.",
          );
        }}
      >
        <label>
          Шаг {nextIndex + 1}, строка {frame.line}.{" "}
          {output
            ? "Что добавится в вывод?"
            : "Каким станет значение " +
              variable?.name +
              "? Запиши как в панели переменных."}
          <input
            maxLength={120}
            value={answer}
            onChange={(e) => {
              write(e.target.value);
              set("");
            }}
            required
          />
        </label>
        <div className="lab-flex">
          <button type="submit">Проверить прогноз</button>
          <button type="button" onClick={() => advance(nextIndex)}>
            Перейти к шагу
          </button>
        </div>
        <p role="status">{status}</p>
      </form>
    </details>
  );
}
