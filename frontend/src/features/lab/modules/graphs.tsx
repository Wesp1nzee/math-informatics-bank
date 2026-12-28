import { Math as Formula } from "@/components/ui/math";
import { analyze, fmt, formulas, parameters } from "../engines/functions";
import { type Props, asCurve, parabola, type Curve } from "../state";
import { Plane, colors, type Line } from "./plane";
import { Slider, Bench, Check } from "../controls";
function evaluate(curve: Curve) {
  try {
    return analyze(curve);
  } catch (error) {
    return error instanceof Error ? error : new Error("Проверь выражение");
  }
}
export function Graphs({
  s,
  update,
  derivative = false,
  predict,
}: Props & { derivative?: boolean; predict: boolean }) {
  const { x, kind, delta } = s;
  const result = evaluate(s);
  const others = s.other
    .map(evaluate)
    .filter((r): r is ReturnType<typeof analyze> => !(r instanceof Error));
  if (others.length !== s.other.length)
    return (
      <p role="alert">
        В ссылке есть некорректный график.{" "}
        <button onClick={() => update({ other: [] })}>
          Убрать дополнительные графики
        </button>
      </p>
    );
  const controls = (
    <>
      <label>
        Функция
        <select
          value={kind}
          onChange={(e) => {
            const kind = +e.target.value;
            update({
              ...parabola,
              kind,
              k: kind === 0 ? 1 : -2,
              a: [7, 8].includes(kind) ? 2 : 1,
              x: 1,
            });
          }}
        >
          {formulas.map((t, i) =>
            !derivative || [1, 3, 5, 9, 10].includes(i) ? (
              <option key={i} value={i}>
                y = {t}
              </option>
            ) : null,
          )}
        </select>
      </label>
      {kind === 12 && (
        <label>
          Выражение от x
          <input
            value={s.expr}
            maxLength={180}
            onChange={(e) => update({ expr: e.target.value })}
          />
          <small>
            Например, sin(x) + x^2/4. Доступны pi, e, abs, sqrt, cos, tan, exp, ln,
            log2, log10.
          </small>
        </label>
      )}
      {[...parameters[kind]].map((key) => (
        <Slider
          key={key}
          name={key}
          value={s[key as "a" | "b" | "c" | "h" | "k"]}
          onChange={(v) => update({ [key]: v })}
        />
      ))}
      <Slider
        name="x"
        inputLimit={1000}
        min={-10}
        max={10}
        value={x}
        onChange={(x) => update({ x })}
      />
      {derivative ? (
        <>
          <Check
            label="График производной"
            value={s.slope}
            onChange={(slope) => update({ slope })}
          />
          <Check
            label="Секущая → касательная"
            value={s.secant}
            onChange={(secant) => update({ secant })}
          />
          {s.secant && (
            <Slider
              name="h"
              min={-5}
              max={5}
              step={0.01}
              value={delta}
              onChange={(delta) => update({ delta })}
            />
          )}
        </>
      ) : (
        <>
          <button
            disabled={s.other.length >= 3 || result instanceof Error}
            onClick={() =>
              update({
                other: [...s.other, asCurve(s)],
                kind: s.kind === 0 ? 2 : 0,
                k: 1,
                b: 0,
              })
            }
          >
            Добавить график
          </button>
          {others.map((r, i) => (
            <div className="lab-row" key={i}>
              <button
                aria-label={"Редактировать график " + (i + 1)}
                disabled={result instanceof Error}
                style={{ color: colors[i + 1], overflow: "auto", maxWidth: "70%" }}
                onClick={() =>
                  update({
                    ...s.other[i],
                    other: s.other.map((curve, j) => (i === j ? asCurve(s) : curve)),
                  })
                }
              >
                <Formula tex={"y=" + r.tex} />
              </button>
              <button
                aria-label={"Удалить график " + (i + 1)}
                onClick={() => update({ other: s.other.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          ))}
        </>
      )}
      <div className="lab-flex">
        <Check label="Сетка" value={s.grid} onChange={(grid) => update({ grid })} />
        <Check
          label={derivative ? "Экстремумы" : "Особые точки"}
          value={s.points}
          onChange={(points) => update({ points })}
        />
        <Check label="Проекции" value={s.aux} onChange={(aux) => update({ aux })} />
      </div>
    </>
  );
  if (result instanceof Error)
    return (
      <Bench panel={controls}>
        <p className="lab-pad" role="alert">
          {result.message}
        </p>
      </Bench>
    );
  const {
    f,
    derivative: df,
    tex,
    domain,
    range,
    roots,
    asymptote,
    peak,
    extreme,
    growth,
    special,
  } = result;
  const y = f(x),
    m = df(x),
    q = (f(x + delta) - y) / delta;
  const lines: Line[] = [
    { f, kind, color: colors[0] },
    ...others.map((r, i) => ({ f: r.f, kind: s.other[i].kind, color: colors[i + 1] })),
  ];
  const dots = s.points ? (derivative ? (extreme ? [extreme] : []) : [...special]) : [];
  if (derivative) {
    if (s.slope) lines.push({ f: df, color: colors[1], kind: kind === 5 ? 4 : -1 });
    if (Number.isFinite(m)) lines.push({ f: (t) => y + m * (t - x), color: "#ff692e" });
    if (s.secant && delta) {
      lines.push({ f: (t) => y + q * (t - x), color: colors[2], dashed: true });
      dots.push([x + delta, f(x + delta)]);
    }
  }
  return (
    <Bench panel={controls}>
      <div className="lab-row lab-read">
        <span style={{ color: colors[0] }}>
          <Formula tex={"f(x)=" + tex} />
        </span>
        <code>
          x = {fmt(x)} · f(x) = {fmt(y)}
        </code>
      </div>
      <Plane {...{ s, update, lines, dots, derivative }} />
      <div className="lab-info">
        {predict ? (
          <p>Исследуй график. Численные характеристики появятся после проверки.</p>
        ) : derivative ? (
          <>
            <div className="lab-flex">
              <strong>f′(x) = {fmt(m)}</strong>
              <span>Наклон касательной · {fmt(m)}</span>
              {Number.isFinite(m) && (
                <span>
                  {Math.abs(m) < 1e-12
                    ? "Нулевой"
                    : m > 0
                      ? "Положительный"
                      : "Отрицательный"}
                </span>
              )}
            </div>
            {s.secant && (
              <p>
                <Formula tex={"\\frac{f(x+h)-f(x)}{h}"} /> ={" "}
                {delta ? fmt(q) : "делить на ноль нельзя"} · Вторая точка (
                {fmt(x + delta)}; {fmt(f(x + delta))})
              </p>
            )}
            <p>
              {Number.isFinite(m)
                ? "Оранжевая линия — касательная. "
                : "Касательной в этой точке нет. "}
              {s.slope && "Бирюзовая линия — производная. "}
              {s.secant && delta !== 0 && "Пунктир — секущая. "} Перемещай точку по
              горизонтали.
            </p>
          </>
        ) : (
          <p>Нажми на плоскость, чтобы выбрать x. Потяни за фон для перемещения.</p>
        )}
        <div className="lab-facts">
          {!predict && kind !== 12 && (
            <>
              <p>
                Область определения · {domain} &nbsp; Значения · {range}
              </p>
              <p>
                Корни · {roots} &nbsp; Пересечение с Oy ·{" "}
                {Number.isFinite(f(0)) ? "(0; " + fmt(f(0)) + ")" : "нет"}
              </p>
            </>
          )}
          {!predict && peak && (
            <p>
              {peak}{" "}
              {extreme &&
                "в вершине (" + fmt(extreme[0]) + "; " + fmt(extreme[1]) + ")"}
            </p>
          )}
          {asymptote && <p>Асимптоты · {asymptote}</p>}
          {!predict && growth && <p>{growth}</p>}
        </div>
      </div>
    </Bench>
  );
}
