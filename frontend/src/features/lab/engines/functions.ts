import { compileExpression } from "@/features/articles/components/renderer/graph/expression";
import type { Curve } from "../state";
export const formulas = [
  "kx + b",
  "ax² + bx + c",
  "a(x − h)² + k",
  "x³",
  "a / x",
  "|x|",
  "√x",
  "aˣ",
  "logₐ(x)",
  "sin(x)",
  "cos(x)",
  "tg(x)",
  "Своё выражение",
];
export const parameters = [
  "kb",
  "abc",
  "ahk",
  "",
  "a",
  "",
  "",
  "a",
  "a",
  "",
  "",
  "",
  "",
];
export const fmt = (n: number) =>
  Number.isFinite(n) ? String(+n.toFixed(5)) : "не определено";
const sign = (v: number) => (v === 0 ? "" : (v > 0 ? "+" : "") + fmt(v));
const term = (v: number, t: string) =>
  v === 0 ? "" : (v === 1 ? "" : v === -1 ? "-" : fmt(v)) + t;
export type Point = [number, number];
export type Fn = (x: number) => number;
const real = "ℝ",
  positive = "(0; +∞)",
  nonnegative = "[0; +∞)",
  nonzero = "ℝ ∖ {0}";
export function analyze({ kind, a, b, c, k, h, expr }: Curve) {
  let f: Fn = () => NaN,
    derivative: Fn = () => NaN,
    tex = "",
    domain = real,
    range = real,
    asymptote = "",
    growth = "",
    roots = "",
    peak = "",
    extreme: Point | undefined;
  let zeroes: number[] = [];
  if (kind <= 2) {
    const A = kind === 0 ? 0 : a,
      B = kind === 0 ? k : kind === 2 ? -2 * a * h : b,
      C = kind === 0 ? b : kind === 2 ? a * h * h + k : c;
    f = kind === 2 ? (x) => a * (x - h) ** 2 + k : (x) => A * x * x + B * x + C;
    derivative = (x) => 2 * A * x + B;
    tex =
      kind === 2 && A
        ? term(a, "(x" + sign(-h) + ")^2") + sign(k)
        : [term(A, "x^2"), term(B, "x"), C ? fmt(C) : ""]
            .filter(Boolean)
            .join("+")
            .replaceAll("+-", "-") || "0";
    if (A) {
      const x = kind === 2 ? h : -B / (2 * A),
        y = kind === 2 ? k : f(x);
      extreme = [x, y];
      peak = A > 0 ? "Минимум" : "Максимум";
      range = A > 0 ? "[" + fmt(y) + "; +∞)" : "(−∞; " + fmt(y) + "]";
      growth =
        (A > 0 ? "Убывает" : "Возрастает") +
        " до x = " +
        fmt(x) +
        ", затем " +
        (A > 0 ? "возрастает" : "убывает");
      const D = B * B - 4 * A * C;
      const eps = Number.EPSILON * 8 * (B * B + Math.abs(4 * A * C));
      zeroes =
        Math.abs(D) <= eps
          ? [x]
          : D < 0
            ? []
            : [x - Math.sqrt(D) / Math.abs(2 * A), x + Math.sqrt(D) / Math.abs(2 * A)];
    } else if (B) {
      zeroes = [-C / B];
      growth = B > 0 ? "Возрастает на ℝ" : "Убывает на ℝ";
    } else {
      range = "{" + fmt(C) + "}";
      growth = "Постоянная функция";
      if (!C) roots = real;
    }
  } else
    switch (kind) {
      case 3:
        f = (x) => x ** 3;
        tex = "x^3";
        derivative = (x) => 3 * x * x;
        zeroes = [0];
        growth = "Возрастает на ℝ. В нуле стационарная точка без экстремума";
        break;
      case 4:
        f = (x) => (x === 0 ? NaN : a / x);
        tex = "\\frac{" + a + "}{x}";
        domain = nonzero;
        range = a ? nonzero : "{0}";
        asymptote = a ? "x = 0, y = 0" : "y = 0";
        if (!a) roots = nonzero;
        break;
      case 5:
        f = Math.abs;
        tex = "|x|";
        derivative = (x) => (x ? Math.sign(x) : NaN);
        zeroes = [0];
        range = nonnegative;
        extreme = [0, 0];
        peak = "Минимум";
        growth = "Убывает до нуля, затем возрастает. В нуле левый наклон −1, правый +1";
        break;
      case 6:
        f = Math.sqrt;
        tex = "\\sqrt{x}";
        zeroes = [0];
        domain = range = nonnegative;
        extreme = [0, 0];
        peak = "Минимум";
        break;
      case 7:
      case 8:
        if (a <= 0 || a === 1)
          throw Error("Основание должно быть положительным и отличаться от 1.");
        if (kind === 7) {
          f = (x) => a ** x;
          tex = a + "^{x}";
          range = positive;
          asymptote = "y = 0";
        } else {
          f = (x) => (x > 0 ? Math.log(x) / Math.log(a) : NaN);
          tex = "\\log_{" + a + "}x";
          domain = positive;
          zeroes = [1];
          asymptote = "x = 0";
        }
        break;
      case 9:
      case 10: {
        const sin = kind === 9;
        f = sin ? Math.sin : Math.cos;
        derivative = sin ? Math.cos : (x) => -Math.sin(x);
        tex = sin ? "\\sin x" : "\\cos x";
        range = "[−1; 1]";
        roots = sin ? "πn" : "π/2 + πn";
        peak = sin
          ? "Максимум 1 при π/2 + 2πn, минимум −1 при −π/2 + 2πn"
          : "Максимум 1 при 2πn, минимум −1 при π + 2πn";
        growth = sin
          ? "Возрастает от −π/2 до π/2, убывает от π/2 до 3π/2. Период 2π"
          : "Убывает от 0 до π, возрастает от π до 2π. Период 2π";
        break;
      }
      case 11:
        f = (x) => (Math.abs(Math.cos(x)) < 1e-12 ? NaN : Math.tan(x));
        tex = "\\tan x";
        domain = "ℝ ∖ {π/2 + πn}";
        roots = "πn";
        asymptote = "x = π/2 + πn";
        break;
      case 12: {
        const compiled = compileExpression(expr);
        f = (x) => compiled.evaluate(x, {});
        tex = expr.replaceAll("*", "\\cdot ");
        domain = range = roots = "";
        break;
      }
    }
  const special: Point[] = zeroes.map((x) => [x, 0]);
  if (Number.isFinite(f(0))) special.push([0, f(0)]);
  if (extreme) special.push(extreme);
  return {
    f,
    derivative,
    tex,
    domain,
    range,
    asymptote,
    roots: roots || zeroes.map(fmt).join(", ") || "нет",
    growth,
    peak,
    extreme,
    special,
  };
}

export function path(
  f: Fn,
  kind: number,
  width: number,
  scale: number,
  ox: number,
  oy: number,
) {
  const project = (x: number) => oy - f(x) * scale;
  const branch = (x: number) =>
    kind === 4 ? Math.sign(x) : kind === 11 ? Math.floor(x / Math.PI + 0.5) : 0;
  let prev = NaN,
    last = NaN,
    d = "";
  for (let i = 0; i <= width; i++) {
    const x = (i - ox) / scale,
      y = project(x);
    if (Number.isFinite(y) && Math.abs(y) < 50000) {
      let connect = Number.isFinite(prev) && branch(last) === branch(x);
      // Inspect steep custom segments at successively smaller scales around a jump.
      if (connect && kind === 12 && Math.abs(prev - y) > 2) {
        let l = last,
          r = x,
          u = prev,
          v = y;
        for (let j = 0; j < 12 && Math.abs(v - u) > 1; j++) {
          const m = (l + r) / 2,
            w = project(m);
          if (!Number.isFinite(w)) {
            connect = false;
            break;
          }
          if (Math.abs(w - u) > Math.abs(w - v)) {
            r = m;
            v = w;
          } else {
            l = m;
            u = w;
          }
        }
        if (Math.abs(v - u) > 2) connect = false;
      }
      d += (connect ? "L" : "M") + i + " " + y.toFixed(2);
      prev = y;
    } else prev = NaN;
    last = x;
  }
  return d;
}
