import { parser } from "@lezer/python";
import type { SyntaxNode as Node } from "@lezer/common";
import {
  type Value,
  binary,
  display,
  fail,
  integer,
  key,
  limit,
  numeric,
  position,
  sequence,
  truth,
} from "./python-values";

export type Frame = {
  line: number;
  stack: string[];
  output: string;
  variables: { name: string; value: string; items?: string[] }[];
};
export type Trace = { frames: Frame[]; error?: string };
function children(node: Node) {
  const result: Node[] = [];
  for (let n = node.firstChild; n; n = n.nextSibling)
    if (n.name !== "Comment") result.push(n);
  return result;
}
function inside(node: Node) {
  return children(node)
    .slice(1, -1)
    .filter((t) => t.name !== ",");
}
function checked(v: Value) {
  if (
    typeof v === "number" &&
    (!Number.isFinite(v) || Math.abs(v) > Number.MAX_SAFE_INTEGER)
  )
    fail("Число вне допустимого диапазона");
  if (v instanceof Map || v instanceof Set) limit(v.size);
  if (typeof v === "string" || Array.isArray(v)) limit(v.length);
  return v;
}

// Only syntax nodes are interpreted. No host objects, dynamic property lookup or imports.
export function trace(code: string, stdin: string): Trace {
  const frames: Frame[] = [];
  const global = new Map<string, Value>(),
    functions = new Map<string, Node>();
  let env = global,
    line = 1,
    output = "",
    budget = 0,
    steps = 0,
    operations = 0;
  const stack = ["Программа"],
    inputs = stdin.split(/\r?\n/);
  const raw = (n: Node) => code.slice(n.from, n.to);
  const lineAt = (node: Node) => code.slice(0, node.from).split("\n").length;
  function snapshot(node: Node) {
    line = lineAt(node);
    if (++steps > 500) fail("Достигнут предел в 500 шагов. Проверь условие цикла");
    const variables = [...env].map(([name, v]) => {
      const value = display(v, true);
      const items =
        typeof v === "string" || Array.isArray(v)
          ? sequence(v)
              .slice(0, 32)
              .map((item) => display(item, true))
          : undefined;
      budget += value.length + name.length + (items?.join("").length ?? 0);
      return { name, value, items };
    });
    budget += output.length + stack.join("").length;
    limit(budget, 400000);
    frames.push({ line, stack: [...stack], variables, output });
  }
  function subscript(n: Node) {
    const [base, sub] = children(n);
    if (sub.name !== "Subscript" || inside(sub).length !== 1) fail();
    return { obj: read(base), index: inside(sub)[0] };
  }
  function slice(obj: Value, n: Node) {
    if (obj instanceof Map || obj instanceof Set) fail();
    const arr = sequence(obj),
      length = arr.length;
    const parts: number[] = [];
    let i = 0;
    for (const p of children(n))
      if (p.name === ":") i++;
      else parts[i] = integer(read(p));
    const step = parts[2] ?? 1;
    if (!step) fail("Шаг среза не может быть нулём");
    const forward = step > 0;
    function bound(v: number | undefined, fallback: number) {
      if (v === undefined) return fallback;
      return Math.min(
        forward ? length : length - 1,
        Math.max(forward ? 0 : -1, v < 0 ? length + v : v),
      );
    }
    const end = bound(parts[1], forward ? length : -1),
      out: Value[] = [];
    for (
      let j = bound(parts[0], forward ? 0 : length - 1);
      forward ? j < end : j > end;
      j += step
    )
      out.push(arr[j]);
    return typeof obj === "string" ? out.join("") : out;
  }
  function assign(n: Node, v: Value) {
    if (n.name === "VariableName") {
      env.set(raw(n), checked(v));
      return;
    }
    if (n.name !== "MemberExpression") fail();
    const { obj, index } = subscript(n),
      k = read(index);
    if (obj instanceof Map) obj.set(key(k), v);
    else if (Array.isArray(obj)) obj[position(k, obj.length)] = v;
    else fail("Изменить можно только список или словарь");
    checked(obj);
    display(obj);
  }
  function call(target: Node, args: Value[]): Value {
    const [a, b] = args;
    function arity(min: number, max = min) {
      if (args.length < min || args.length > max) fail("Неверное число аргументов");
    }
    if (target.name === "MemberExpression") {
      const [base, dot, prop] = children(target);
      if (dot.name !== ".") fail();
      const obj = read(base),
        method = raw(prop);
      if (method === "append" && Array.isArray(obj)) {
        arity(1);
        obj.push(a);
        checked(obj);
        display(obj);
        return null;
      }
      if (method === "add" && obj instanceof Set) {
        arity(1);
        obj.add(key(a));
        checked(obj);
        return null;
      }
      if (method === "get" && obj instanceof Map) {
        arity(1, 2);
        return obj.has(key(a)) ? obj.get(a)! : (b ?? null);
      }
      if (typeof obj === "string") {
        arity(0);
        if (method === "lower") return obj.toLowerCase();
        if (method === "upper") return obj.toUpperCase();
      }
      return fail("Метод не поддерживается");
    }
    if (target.name !== "VariableName") fail();
    const name = raw(target);
    if (env.has(name) || global.has(name)) fail("Значение не является функцией");
    const def = functions.get(name);
    if (def) {
      const [, , params, body] = children(def),
        names = inside(params).map(raw);
      arity(names.length);
      if (stack.length >= 32) fail("Превышена глубина рекурсии");
      const parent = env;
      env = new Map(names.map((s, i) => [s, args[i]]));
      stack.push(name + "(" + args.map((v) => display(v, true)).join(", ") + ")");
      const result = block(body);
      stack.pop();
      env = parent;
      return result?.value ?? null;
    }
    switch (name) {
      case "print":
        output += args.map((v) => display(v)).join(" ") + "\n";
        limit(output.length, 4096);
        return null;
      case "input":
        arity(0, 1);
        if (args.length) output += display(a);
        limit(output.length, 4096);
        return inputs.shift() ?? fail("Не хватает строк ввода");
      case "range": {
        arity(1, 3);
        const start = args.length === 1 ? 0 : integer(a),
          end = integer(args.length === 1 ? a : b),
          step = integer(args[2] ?? 1);
        if (!step) fail("Нулевой шаг диапазона");
        const size = Math.max(0, Math.ceil((end - start) / step));
        limit(size);
        return Array.from({ length: size }, (_, i) => start + step * i);
      }
      case "str":
        arity(1);
        return display(a);
      case "int":
        arity(1);
        if (typeof a === "string") {
          if (!/^[+-]?\d+$/.test(a.trim())) fail("Ожидалось целое число");
          return Number(a);
        }
        return Math.trunc(numeric(a));
      case "abs":
        arity(1);
        return Math.abs(numeric(a));
      case "len":
        arity(1);
        return sequence(a).length;
      case "set":
        arity(0, 1);
        return new Set(args.length ? sequence(a).map(key) : []);
      case "list":
        arity(0, 1);
        return args.length ? [...sequence(a)] : [];
      case "sum":
        arity(1);
        return sequence(a).reduce<number>((s, v) => s + numeric(v), 0);
      case "min":
      case "max": {
        arity(1, 2048);
        const values = (args.length === 1 ? sequence(a) : args).map(numeric);
        return name === "min" ? Math.min(...values) : Math.max(...values);
      }
      default:
        return fail("Функция не определена или недоступна");
    }
  }
  function read(n: Node): Value {
    limit(++operations, 50000);
    return checked(expression(n));
  }
  function expression(n: Node): Value {
    const s = raw(n),
      parts = children(n),
      [a, op, b] = parts;
    switch (n.name) {
      case "VariableName":
        return env.has(s)
          ? env.get(s)!
          : global.has(s)
            ? global.get(s)!
            : fail("Переменная «" + s + "» не определена");
      case "Number":
        if (/^0[0-9_]*[1-9]/.test(s) && !/[.eE]/.test(s))
          fail("Лишний ноль в начале числа");
        return Number(s.replaceAll("_", ""));
      case "Boolean":
        return s === "True";
      case "None":
        return null;
      case "String":
        if (!/^(['"])(?!\1\1)/.test(s) || /\\[^ntr'"\\]/.test(s))
          fail("Используй простую строку в кавычках");
        return s
          .slice(1, -1)
          .replace(/\\(.)/g, (_, c) =>
            c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : c,
          );
      case "ParenthesizedExpression":
        return read(op);
      case "UnaryExpression": {
        const v = read(op);
        return raw(a) === "not"
          ? !truth(v)
          : raw(a) === "-"
            ? -numeric(v)
            : raw(a) === "+"
              ? numeric(v)
              : fail();
      }
      case "BinaryExpression": {
        const left = read(a);
        if (op.name === "and") return truth(left) ? read(b) : left;
        if (op.name === "or") return truth(left) ? left : read(b);
        if (
          a.name === "BinaryExpression" &&
          children(a)[1]?.name === "CompareOp" &&
          op.name === "CompareOp"
        )
          fail("Запиши сравнения через and");
        return binary(left, parts.slice(1, -1).map(raw).join(" "), read(parts.at(-1)!));
      }
      case "ArrayExpression":
        return inside(n).map(read);
      case "SetExpression":
        return new Set(inside(n).map((t) => key(read(t))));
      case "DictionaryExpression": {
        const dict = new Map<Value, Value>(),
          entries = inside(n);
        for (let i = 0; i < entries.length; i += 3) {
          if (entries[i + 1]?.name !== ":") fail();
          dict.set(key(read(entries[i])), read(entries[i + 2]));
        }
        return dict;
      }
      case "MemberExpression": {
        const { obj, index } = subscript(n);
        if (index.name === "Slice") return slice(obj, index);
        const k = read(index);
        if (obj instanceof Map)
          return obj.has(key(k)) ? obj.get(k)! : fail("В словаре нет такого ключа");
        if (obj instanceof Set) fail("У множества нет индексов");
        const list = sequence(obj);
        return list[position(k, list.length)];
      }
      case "CallExpression":
        return call(a, inside(op).map(read));
      default:
        return fail();
    }
  }
  type Control = { kind: "return" | "break" | "continue"; value?: Value };
  function block(node: Node, loop = false): Control | undefined {
    for (const n of children(node)) {
      if (n.name === ":") continue;
      line = lineAt(n);
      const parts = children(n),
        [a, b, c, d, e] = parts;
      switch (n.name) {
        case "AssignStatement": {
          const i = parts.findIndex((p) => p.name === "AssignOp");
          const targets = parts.slice(0, i).filter((p) => p.name !== ",");
          const values = parts
            .slice(i + 1)
            .filter((p) => p.name !== ",")
            .map(read);
          if (targets.length !== values.length)
            fail("Число переменных и значений должно совпадать");
          targets.forEach((v, j) => assign(v, values[j]));
          break;
        }
        case "UpdateStatement":
          assign(a, binary(read(a), raw(b).slice(0, -1), read(c)));
          break;
        case "ExpressionStatement":
          if (parts.length !== 1) fail();
          read(a);
          break;
        case "IfStatement": {
          for (let i = 0; i < parts.length;) {
            const keyword = parts[i++];
            const match = keyword.name === "else" || truth(read(parts[i++]));
            snapshot(keyword);
            const body = parts[i++];
            if (match) {
              const result = block(body, loop);
              if (result) return result;
              break;
            }
          }
          continue;
        }
        case "ForStatement":
        case "WhileStatement": {
          const isFor = n.name === "ForStatement";
          if (parts.length !== (isFor ? 5 : 3) || (isFor && b.name !== "VariableName"))
            fail();
          const iterable = isFor ? sequence(read(d)) : null;
          for (let i = 0; ; i++) {
            const active = iterable ? i < iterable.length : truth(read(b));
            if (active && iterable) assign(b, iterable[i]);
            snapshot(n);
            if (!active) break;
            const result = block(isFor ? e : c, true);
            if (result?.kind === "return") return result;
            if (result?.kind === "break") break;
          }
          continue;
        }
        case "BreakStatement":
        case "ContinueStatement":
          if (!loop) fail("Команда вне цикла");
          snapshot(n);
          return { kind: n.name === "BreakStatement" ? "break" : "continue" };
        case "FunctionDefinition": {
          if (
            env !== global ||
            parts.length !== 4 ||
            inside(c).some((p) => p.name !== "VariableName")
          )
            fail();
          const names = inside(c).map(raw);
          if (names.length !== new Set(names).size)
            fail("Имена параметров должны различаться");
          global.delete(raw(b));
          functions.set(raw(b), n);
          break;
        }
        case "ReturnStatement": {
          if (env === global || parts.length > 2) fail("Проверь команду return");
          const value = b ? read(b) : null;
          snapshot(n);
          return { kind: "return", value };
        }
        case "PassStatement":
          break;
        default:
          fail();
      }
      snapshot(n);
    }
  }
  try {
    limit(code.length, 4096);
    limit(stdin.length, 2048);
    const tree = parser.parse(code);
    function validateIndentation(node: Node) {
      const statements = children(node).filter((c) => c.name !== ":");
      let indent = node.name === "Script" ? "" : undefined;
      for (const statement of statements) {
        line = lineAt(statement);
        const prefix = code.slice(
          code.lastIndexOf("\n", statement.from - 1) + 1,
          statement.from,
        );
        if (prefix.trim() && node.name === "Body" && line === lineAt(node)) continue;
        indent ??= prefix;
        if (indent !== prefix) fail("Проверь отступы внутри блока");
      }
    }
    tree.iterate({
      enter(n) {
        if (n.name === "Body" || n.name === "Script") validateIndentation(n.node);
        if (n.type.isError) {
          line = lineAt(n.node);
          fail("Проверь синтаксис и отступы");
        }
      },
    });
    block(tree.topNode);
    return { frames };
  } catch (e) {
    return {
      frames,
      error:
        "Строка " +
        line +
        ". " +
        (e instanceof Error && e.constructor === Error
          ? e.message
          : "Слишком сложная или неподдерживаемая программа"),
    };
  }
}
