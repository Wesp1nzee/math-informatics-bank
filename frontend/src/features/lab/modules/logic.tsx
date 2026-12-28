import { useMemo, useRef, useState } from "react";
import { Bench, Check } from "../controls";
import { type Gate, operators, parseLogic, signals, table } from "../engines/logic";
import type { Props } from "../state";
function Circuit({
  root,
  values,
  tree,
}: {
  root: Gate;
  values: boolean[];
  tree: boolean;
}) {
  let leaf = 0,
    depth = 0;
  const layout = (g: Gate, d: number): { x: number; y: number; node: Gate } => {
    depth = Math.max(depth, d);
    const sources = g.inputs.map((n) => layout(n, d + 1));
    const y = sources.length
      ? sources.reduce((sum, p) => sum + p.y, 0) / sources.length
      : leaf++;
    const p = { x: d, y, node: g };
    points.push(p);
    return p;
  };
  const points: { x: number; y: number; node: Gate }[] = [];
  layout(root, 0);
  const pos = (x: number, y: number) =>
    tree ? [35 + x * 72, 32 + y * 70] : [45 + x * 115, 35 + y * 66];
  const [width, height] = pos(tree ? leaf - 1 : depth, tree ? depth : leaf - 1);
  const coords = points.map((p) => pos(tree ? p.y : depth - p.x, tree ? p.x : p.y));
  const color = (n: Gate) => (values[n.index] ? "var(--iris)" : "var(--muted)");
  return (
    <div className="lab-scroll">
      <svg
        aria-label={tree ? "Дерево выражения" : "Логическая схема"}
        style={{
          width: "100%",
          minWidth: (width + 50) * 0.68,
          height: "auto",
          maxHeight: height + 40,
        }}
        viewBox={`0 0 ${width + 50} ${height + 40}`}
      >
        {points.map(({ node: n }) =>
          n.inputs.map((input) => {
            const [x, y] = coords[n.index],
              [a, b] = coords[input.index];
            return (
              <path
                key={input.index}
                d={tree ? `M${a} ${b}L${x} ${y}` : `M${a} ${b}H${x - 55}V${y}H${x}`}
                stroke={color(input)}
                strokeWidth={values[input.index] ? 3 : 1.5}
                fill="none"
              />
            );
          }),
        )}
        {points.map(({ node: n }) => {
          const [x, y] = coords[n.index];
          return (
            <g key={n.index} transform={`translate(${x} ${y})`}>
              <title>{n.label}</title>
              <rect
                x="-29"
                y="-19"
                width="58"
                height="38"
                rx={tree ? 18 : 8}
                stroke={color(n)}
                fill={
                  values[n.index] ? "var(--color-accent-soft)" : "var(--color-surface)"
                }
              />
              <text textAnchor="middle" y="6" fill={color(n)}>
                {tree ? n.op : n.op + "  " + Number(values[n.index])}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
export function Logic({ s, update }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [tree, set] = useState(false),
    [middle, show] = useState(true);
  const parsed = useMemo(() => {
    try {
      const p = parseLogic(s.logic);
      return { ...p, rows: table(p) };
    } catch (e) {
      return e as Error;
    }
  }, [s.logic]);
  function insert(t: string) {
    const el = input.current!;
    const from = el.selectionStart ?? 0,
      to = el.selectionEnd ?? from;
    const logic = s.logic.slice(0, from) + t + s.logic.slice(to);
    if (logic.length > 120) return;
    update({ logic });
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(from + t.length, from + t.length));
  }
  const panel = (
    <>
      <label className="lab-first">
        Выражение
        <input
          ref={input}
          value={s.logic}
          maxLength={120}
          onChange={(e) => update({ logic: e.target.value })}
        />
      </label>
      <div className="lab-flex lab-first">
        {[...operators, "(", ")"].map((t) => (
          <button key={t} onClick={() => insert(t)}>
            {t}
          </button>
        ))}
      </div>
      <p>Переменные A–Z, константы 0 и 1. Приоритет от высшего к низшему</p>
      <code>¬ NOT · ∧ AND · ∨ OR · ⊕ XOR · → IMPLIES · ↔ EQ</code>
      <p>Скобки меняют порядок. Цепочка импликаций читается справа налево.</p>
      {!(parsed instanceof Error) && (
        <>
          <h3 className="lab-first">Входные сигналы</h3>
          <div className="lab-flex lab-first">
            {parsed.variables.map((v) => (
              <button
                key={v}
                aria-pressed={s.active.includes(v)}
                onClick={() =>
                  update({
                    active: s.active.includes(v)
                      ? s.active.filter((a) => a !== v)
                      : [...s.active.filter((a) => parsed.variables.includes(a)), v],
                  })
                }
              >
                {v} = {Number(s.active.includes(v))}
              </button>
            ))}
          </div>
          <h3>Запись на Python</h3>
          <code>{parsed.root.python}</code>
        </>
      )}
    </>
  );
  if (parsed instanceof Error)
    return (
      <Bench panel={panel}>
        <p className="lab-pad" role="alert">
          {parsed.message}
        </p>
      </Bench>
    );
  const { root, nodes, variables, columns, rows } = parsed;
  const values = signals(nodes, s.active),
    display = middle ? columns : [root];
  return (
    <Bench panel={panel}>
      <div className="lab-pad">
        <div className="lab-row">
          <div className="lab-tabs">
            {["Схема", "Дерево"].map((t, i) => (
              <button key={t} aria-pressed={tree === !!i} onClick={() => set(!!i)}>
                {t}
              </button>
            ))}
          </div>
          <strong>Результат · {Number(values.at(-1))}</strong>
        </div>
        <Circuit {...{ root, values, tree }} />
        <div className="lab-row">
          <h3>Таблица истинности</h3>
          <Check label="Промежуточные значения" value={middle} onChange={show} />
        </div>
        <div className="lab-scroll">
          <table>
            <thead>
              <tr>
                {variables.map((v) => (
                  <th key={v}>{v}</th>
                ))}
                {display.map((n) => (
                  <th key={n.index}>{n.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ active, values }, i) => (
                <tr
                  key={i}
                  data-current={variables.every(
                    (v) => active.includes(v) === s.active.includes(v),
                  )}
                >
                  {variables.map((v) => (
                    <td key={v}>{Number(active.includes(v))}</td>
                  ))}
                  {display.map((n) => (
                    <td key={n.index}>{Number(values[n.index])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Bench>
  );
}
