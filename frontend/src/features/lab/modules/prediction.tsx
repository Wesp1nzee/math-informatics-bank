import { parseLogic, table } from "../engines/logic";
import type { State } from "../state";

type Answer = { answer: string; write: (v: string) => void };
export function TablePrediction({ answer, write }: Answer) {
  return (
    <div className="lab-predict">
      <h3>Заполни таблицу истинности</h3>
      <table>
        <thead>
          <tr>
            <th>A</th>
            <th>B</th>
            <th>A ⊕ B</th>
          </tr>
        </thead>
        <tbody>
          {table(parseLogic("A XOR B")).map(({ active }, i) => (
            <tr key={i}>
              <td>{Number(active.includes("A"))}</td>
              <td>{Number(active.includes("B"))}</td>
              <td>
                <div className="lab-flex justify-center">
                  {["0", "1"].map((v) => (
                    <button
                      key={v}
                      aria-label={"Строка " + (i + 1) + ", ответ " + v}
                      aria-pressed={answer[i] === v}
                      onClick={() => {
                        const values = answer.padEnd(4, "?").split("");
                        values[i] = v;
                        write(values.join(""));
                      }}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function BinaryPrediction({
  s,
  answer,
  write,
  index,
}: { s: State; index: number } & Answer) {
  const width = index === 6 ? 5 : index === 7 ? 4 : 8;
  const bits = /^[01]+$/.test(answer)
    ? answer.padStart(width, "0").slice(-width)
    : "0".repeat(width);
  return (
    <div className="lab-predict">
      <h3>Собери ответ по разрядам</h3>
      {(index === 6 || index === 7) && (
        <code>
          {s.digits} {s.operation} {s.operand} = ?
        </code>
      )}
      <div className="lab-bits">
        {Array.from(bits, (v, i) => {
          const weight = 2 ** (width - i - 1);
          return (
            <button
              key={i}
              aria-pressed={v === "1"}
              aria-label={"Вес " + weight}
              onClick={() => {
                const next = bits.split("");
                next[i] = v === "1" ? "0" : "1";
                write(next.join("").replace(/^0+(?=.)/, ""));
              }}
            >
              {v}
              <small>{weight}</small>
            </button>
          );
        })}
      </div>
      <p>
        Сумма весов ·{" "}
        {Array.from(bits, (v, i) => (v === "1" ? String(2 ** (width - i - 1)) : ""))
          .filter(Boolean)
          .join(" + ") || "0"}
      </p>
    </div>
  );
}
