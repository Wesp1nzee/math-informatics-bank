export type Value =
  string | number | boolean | null | Value[] | Map<Value, Value> | Set<Value>;
export function fail(message = "Эта конструкция не входит в учебный Python"): never {
  throw Error(message);
}
export function limit(size: number, max = 2048) {
  if (size > max) fail("Превышен лимит размера данных");
}
export function numeric(x: Value) {
  if (typeof x !== "number" && typeof x !== "boolean") fail("Ожидалось число");
  return Number(x);
}
export function integer(x: Value) {
  const n = numeric(x);
  if (!Number.isSafeInteger(n)) fail("Ожидалось целое число в безопасном диапазоне");
  return n;
}
export function sequence(x: Value): Value[] {
  if (x instanceof Map) return [...x.keys()];
  if (x instanceof Set || typeof x === "string") return [...x];
  if (Array.isArray(x)) return x;
  return fail("Нужна строка или коллекция");
}
export function truth(x: Value) {
  return typeof x === "object" && x !== null ? sequence(x).length > 0 : Boolean(x);
}
export function display(
  x: Value,
  quoted = false,
  depth = 0,
  budget = { left: 4096 },
): string {
  if (depth > 14 || --budget.left < 0)
    fail("Слишком сложная или циклическая коллекция");
  const repr = (v: Value) => display(v, true, depth + 1, budget);
  if (x === null) return "None";
  if (typeof x === "boolean") return x ? "True" : "False";
  if (typeof x === "string") {
    budget.left -= x.length;
    if (budget.left < 0) fail("Слишком длинная строка");
    return quoted
      ? "'" +
          x.replaceAll("\\", "\\\\").replaceAll("'", "\\'").replaceAll("\n", "\\n") +
          "'"
      : x;
  }
  if (x instanceof Map)
    return "{" + [...x].map(([k, v]) => repr(k) + ": " + repr(v)).join(", ") + "}";
  if (x instanceof Set)
    return x.size ? "{" + [...x].map(repr).join(", ") + "}" : "set()";
  if (Array.isArray(x)) return "[" + x.map(repr).join(", ") + "]";
  return String(x);
}
export function equal(a: Value, b: Value): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => equal(v, b[i]));
  if (a instanceof Set && b instanceof Set)
    return a.size === b.size && [...a].every((v) => b.has(v));
  if (a instanceof Map && b instanceof Map)
    return (
      a.size === b.size && [...a].every(([k, v]) => b.has(k) && equal(v, b.get(k)!))
    );
  return (
    ["boolean", "number"].includes(typeof a) &&
    ["boolean", "number"].includes(typeof b) &&
    Number(a) === Number(b)
  );
}
export function key(v: Value) {
  if (v !== null && typeof v === "object") fail("Ключ должен быть неизменяемым");
  return v;
}
export function position(v: Value, len: number) {
  let i = integer(v);
  if (i < 0) i += len;
  if (i < 0 || i >= len) fail("Индекс за пределами последовательности");
  return i;
}
export function binary(a: Value, op: string, b: Value): Value {
  if (op === "==" || op === "!=") return equal(a, b) === (op === "==");
  if (op === "in" || op === "not in") {
    const found =
      typeof b === "string"
        ? typeof a === "string"
          ? b.includes(a)
          : fail("Нужна подстрока")
        : sequence(b).some((v) => equal(v, a));
    return found === (op === "in");
  }
  if (a instanceof Set && b instanceof Set) {
    if (op === "|") return new Set([...a, ...b]);
    if (op === "&" || op === "-")
      return new Set([...a].filter((v) => b.has(v) === (op === "&")));
  }
  if (op === "+") {
    if (typeof a === "string" && typeof b === "string") return a + b;
    if (Array.isArray(a) && Array.isArray(b)) return [...a, ...b];
  }
  if (op === "*") {
    if (typeof a === "number" && (typeof b === "string" || Array.isArray(b)))
      return binary(b, op, a);
    if (typeof a === "string" || Array.isArray(a)) {
      const count = Math.max(0, integer(b));
      limit(count * Math.max(1, a.length));
      return typeof a === "string"
        ? a.repeat(count)
        : Array.from({ length: count }, () => a).flat();
    }
  }
  if (["<", ">", "<=", ">="].includes(op)) {
    const strings = typeof a === "string" && typeof b === "string";
    const x = strings ? a : numeric(a),
      y = strings ? b : numeric(b);
    return op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y;
  }
  const x = numeric(a),
    y = numeric(b);
  if (["/", "//", "%"].includes(op) && !y) fail("Деление на ноль");
  switch (op) {
    case "+":
      return x + y;
    case "-":
      return x - y;
    case "*":
      return x * y;
    case "/":
      return x / y;
    case "//":
      return Math.floor(x / y);
    case "%":
      return x - Math.floor(x / y) * y;
    case "**":
      return x ** y;
    default:
      return fail("Операция не поддерживается");
  }
}
