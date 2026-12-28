export const operators = ["¬", "∧", "∨", "⊕", "→", "↔"];
const aliases = new Map([
  ["!", "¬"],
  ["~", "¬"],
  ["NOT", "¬"],
  ["НЕ", "¬"],
  ["&", "∧"],
  ["&&", "∧"],
  ["AND", "∧"],
  ["И", "∧"],
  ["|", "∨"],
  ["||", "∨"],
  ["OR", "∨"],
  ["ИЛИ", "∨"],
  ["XOR", "⊕"],
  ["^", "⊕"],
  ["ИСКЛИЛИ", "⊕"],
  ["->", "→"],
  ["=>", "→"],
  ["IMPLIES", "→"],
  ["ЕСЛИ", "→"],
  ["<->", "↔"],
  ["=", "↔"],
  ["==", "↔"],
  ["EQ", "↔"],
  ["РАВНО", "↔"],
  ["≡", "↔"],
]);
export type Gate = {
  op: string;
  inputs: Gate[];
  label: string;
  python: string;
  index: number;
};
export function parseLogic(text: string) {
  if (text.length > 120) throw Error("Предел — 120 символов");
  const tokens = (
    text.toUpperCase().match(/[A-ZА-ЯЁ]+|<->|=>|->|==|&&|\|\||\S/g) ?? []
  ).map((t) => aliases.get(t) ?? t);
  let cursor = 0;
  const nodes: Gate[] = [],
    variables = new Set<string>();
  function gate(op: string, inputs: Gate[] = []) {
    const [a, b] = inputs;
    const python = !a
      ? op === "1"
        ? "True"
        : op === "0"
          ? "False"
          : op
      : !b
        ? "(not " + a.python + ")"
        : op === "→"
          ? "((not " + a.python + ") or " + b.python + ")"
          : "(" +
            a.python +
            { "∧": " and ", "∨": " or ", "⊕": " != ", "↔": " == " }[op] +
            b.python +
            ")";
    const label = !a
      ? op
      : !b
        ? "¬" + a.label
        : "(" + a.label + " " + op + " " + b.label + ")";
    const node = { op, inputs, python, label, index: nodes.length };
    nodes.push(node);
    if (nodes.length > 39) throw Error("Сократи выражение до 39 узлов");
    return node;
  }
  function parse(min = 1): Gate {
    const t = tokens[cursor++];
    let left: Gate;
    if (t === "(") {
      left = parse();
      if (tokens[cursor++] !== ")") throw Error("Не хватает закрывающей скобки");
    } else if (t === "¬") left = gate(t, [parse(6)]);
    else if (t && /^[A-Z01]$/.test(t)) {
      if (/[A-Z]/.test(t)) variables.add(t);
      left = gate(t);
    } else throw Error("Ожидалась переменная, 0, 1 или скобка на позиции " + cursor);
    while (cursor < tokens.length) {
      const op = tokens[cursor],
        p = 6 - operators.indexOf(op);
      if (p >= 6 || p < min) break;
      cursor++;
      left = gate(op, [left, parse(p + (op === "→" ? 0 : 1))]);
    }
    return left;
  }
  const root = parse();
  if (cursor !== tokens.length)
    throw Error("Проверь оператор рядом с «" + tokens[cursor] + "»");
  if (variables.size > 8) throw Error("Допустимо до восьми переменных");
  return {
    root,
    nodes,
    variables: [...variables].sort(),
    columns: nodes.filter((n) => n.inputs.length || n === root),
  };
}
export function signals(nodes: Gate[], active: string[]) {
  const values: boolean[] = [];
  for (const n of nodes) {
    const [a, b] = n.inputs.map((i) => values[i.index]);
    switch (n.op) {
      case "¬":
        values.push(!a);
        break;
      case "∧":
        values.push(a && b);
        break;
      case "∨":
        values.push(a || b);
        break;
      case "⊕":
        values.push(a !== b);
        break;
      case "→":
        values.push(!a || b);
        break;
      case "↔":
        values.push(a === b);
        break;
      default:
        values.push(n.op === "1" || active.includes(n.op));
    }
  }
  return values;
}
export function table({ nodes, variables }: ReturnType<typeof parseLogic>) {
  return Array.from({ length: 2 ** variables.length }, (_, i) => {
    const active = variables.filter((_, j) => i & (1 << (variables.length - j - 1)));
    return { active, values: signals(nodes, active) };
  });
}
