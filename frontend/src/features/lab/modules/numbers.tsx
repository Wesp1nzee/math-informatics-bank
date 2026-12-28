import { useState } from "react";
import { Bench } from "../controls";
import type { Props, State } from "../state";
import { alphabet, parse, repr, divisions, binary } from "../engines/bases";
function number(text: string, base: number) {
  try {
    return parse(text, base);
  } catch (e) {
    return (e as Error).message;
  }
}
export function Numbers({ s, update }: Props) {
  const { digits, from, to, operation, count, operand } = s;
  const [step, set] = useState(0);
  const n = number(digits, from),
    b = number(operand, 2);
  const bases = Array.from({ length: 35 }, (_, i) => <option key={i}>{i + 2}</option>);
  const panel = (
    <>
      <label className="lab-first">
        Число без знака
        <input
          maxLength={128}
          value={digits}
          onChange={(e) => update({ digits: e.target.value.toUpperCase() })}
        />
      </label>
      <div className="lab-pair lab-first">
        <label>
          Из системы
          <select value={from} onChange={(e) => update({ from: +e.target.value })}>
            {bases}
          </select>
        </label>
        <label>
          В систему
          <select
            value={to}
            onChange={(e) =>
              update({
                to: +e.target.value,
                count: alphabet.indexOf(count) < +e.target.value ? count : "1",
              })
            }
          >
            {bases}
          </select>
        </label>
      </div>
      <label>
        Искать цифру в результате
        <select value={count} onChange={(e) => update({ count: e.target.value })}>
          {[...alphabet.slice(0, to)].map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      </label>
      {typeof n === "bigint" && (
        <p>
          Количество цифр «{count}» ·{" "}
          <b>{[...repr(n, to)].filter((d) => d === count).length}</b>
        </p>
      )}
      <h3>Двоичные операции</h3>
      <label>
        Второе число в системе 2
        <input
          value={operand}
          maxLength={128}
          onChange={(e) => update({ operand: e.target.value })}
        />
      </label>
      <div className="lab-flex">
        {(["+", "−", "×", "AND", "OR", "XOR"] as State["operation"][]).map((op) => (
          <button
            key={op}
            aria-pressed={operation === op}
            onClick={() => update({ operation: op })}
          >
            {op}
          </button>
        ))}
      </div>
      {typeof b === "string" ? (
        <p role="alert">{b}</p>
      ) : (
        typeof n === "bigint" && (
          <div className="lab-scroll">
            <pre className="lab-calc">
              {[
                repr(n, 2),
                operation + " " + repr(b, 2),
                "= " + repr(binary(n, operation, b), 2),
              ].join("\n")}
            </pre>
            <p>В десятичной системе · {String(binary(n, operation, b))}</p>
          </div>
        )
      )}
    </>
  );
  if (typeof n === "string")
    return (
      <Bench panel={panel}>
        <p role="alert" className="lab-pad">
          {n}
        </p>
      </Bench>
    );
  const result = repr(n, to),
    bits = [...repr(n, 2).padStart(8, "0")],
    rows = divisions(n, to);
  const length = step ? Math.min(rows.length, step) : rows.length;
  return (
    <Bench panel={panel}>
      <div className="lab-pad">
        <h3 className="lab-result">
          {digits}
          <sub>{from}</sub> = {result}
          <sub>{to}</sub>
        </h3>
        <div className="lab-values">
          {[2, 8, 10, 16].map((base) => (
            <div key={base}>
              <small>Основание {base}</small>
              <code>{repr(n, base)}</code>
            </div>
          ))}
        </div>
        <h3>Двоичные разряды</h3>
        <p>Нажми на бит. Под ним указан вес разряда.</p>
        <div className="lab-bits">
          {bits.map((d, i) => {
            const power = bits.length - 1 - i,
              weight = BigInt(1) << BigInt(power);
            const next = repr(n ^ weight, from);
            return (
              <button
                key={power}
                aria-label={"Разряд " + power}
                title={String(weight)}
                aria-pressed={d === "1"}
                disabled={next.length > 128}
                onClick={() => update({ digits: next })}
              >
                {d}
                <small>
                  {power > 9 ? (
                    <>
                      2<sup>{power}</sup>
                    </>
                  ) : (
                    String(weight)
                  )}
                </small>
              </button>
            );
          })}
        </div>
        <details open>
          <summary>Разложение по степеням</summary>
          <code>
            {[...digits].map((d, i) => (
              <span key={i}>
                {i ? " + " : ""}
                {alphabet.indexOf(d.toUpperCase())}·{from}
                <sup>{digits.length - i - 1}</sup>
              </span>
            ))}{" "}
            = {String(n)}
          </code>
        </details>
        <div className="lab-row">
          <h3>Деление на {to}</h3>
          <div className="lab-flex">
            <button onClick={() => set(1)}>Сначала</button>
            <button disabled={length === rows.length} onClick={() => set(length + 1)}>
              Шаг
            </button>
            <button disabled={!step} onClick={() => set(0)}>
              Все шаги
            </button>
          </div>
        </div>
        <div className="lab-scroll">
          <table>
            <thead>
              <tr>
                <th>Делимое</th>
                <th>Частное</th>
                <th>Остаток</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, length).map(({ n, q, r }) => (
                <tr key={n}>
                  <td>{n}</td>
                  <td>{q}</td>
                  <td>
                    <strong>{r}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Читай остатки снизу вверх ·{" "}
          <code>
            {rows
              .slice(0, length)
              .reverse()
              .map((v) => v.r)
              .join("")}
          </code>
        </p>
      </div>
    </Bench>
  );
}
