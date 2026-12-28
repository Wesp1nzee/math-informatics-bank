import { z } from "zod";
import { example } from "./content/examples";
import type { Id } from "./registry";

const bounded = (n: number) => z.number().min(-n).max(n);
const base = z.int().min(2).max(36);
const curve = z.object({
  kind: z.int().min(0).max(12),
  a: bounded(20),
  b: bounded(20),
  c: bounded(20),
  h: bounded(20),
  k: bounded(20),
  expr: z.string().max(180),
});
export type Curve = z.infer<typeof curve>;
export const parabola: Curve = {
  kind: 2,
  a: 1,
  b: 0,
  c: 0,
  h: 1,
  k: -2,
  expr: "sin(x) + x/3",
};
export const view = { zoom: 1, cx: 0, cy: 0 };
const fields = {
  ...curve.shape,
  other: z.array(curve).max(3),
  x: bounded(1000),
  zoom: z.number().min(0.1).max(12),
  cx: bounded(1000),
  cy: bounded(1000),
  grid: z.boolean(),
  points: z.boolean(),
  slope: z.boolean(),
  aux: z.boolean(),
  secant: z.boolean(),
  delta: bounded(5),
  angle: bounded(3600),
  snap: z.boolean(),
  marks: z.array(bounded(3600)).max(20),
  code: z.string().max(4096),
  stdin: z.string().max(2048),
  speed: z.number().min(1).max(10),
  digits: z.string().max(128),
  from: base,
  to: base,
  count: z.string().max(1),
  operand: z.string().max(128),
  operation: z.enum(["+", "−", "×", "AND", "OR", "XOR"]),
  logic: z.string().max(120),
  active: z.array(z.string().regex(/^[A-Z]$/)).max(8),
};
const schema = z.object(fields);
export type State = z.infer<typeof schema>;
export type Patch = Partial<State>;
export type Props = { s: State; update: (patch: Patch) => void };
export function initial(id: Id): State {
  return {
    ...parabola,
    ...view,
    other: [],
    x: 2,
    grid: true,
    points: true,
    slope: false,
    aux: true,
    secant: false,
    delta: 1.5,
    angle: 45,
    snap: true,
    marks: [],
    ...example(0),
    speed: 3,
    digits: "45",
    from: 10,
    to: 2,
    count: "1",
    operand: "101",
    operation: "XOR",
    logic: "(A ∧ ¬B) → C",
    active: ["A"],
    ...(id === "derivative" ? { kind: 1, a: 0.5, c: -1, x: 1.5 } : {}),
  };
}
export const asCurve = (s: State) => curve.parse(s);
const groups: Record<Id, (keyof State)[]> = {
  functions: [
    "kind",
    "a",
    "b",
    "c",
    "h",
    "k",
    "expr",
    "x",
    "zoom",
    "cx",
    "cy",
    "grid",
    "points",
    "aux",
    "other",
  ],
  derivative: [
    "kind",
    "a",
    "b",
    "c",
    "x",
    "zoom",
    "cx",
    "cy",
    "grid",
    "points",
    "slope",
    "aux",
    "secant",
    "delta",
  ],
  trigonometry: ["angle", "snap", "marks"],
  python: ["code", "stdin", "speed"],
  "number-systems": ["digits", "from", "to", "operand", "operation", "count"],
  logic: ["logic", "active"],
};
export function serialize(id: Id, state: State) {
  return (
    "#v1=" +
    encodeURIComponent(
      JSON.stringify(Object.fromEntries(groups[id].map((k) => [k, state[k]]))),
    )
  );
}
export function restore(id: Id, hash: string) {
  if (!hash.startsWith("#v1=") || hash.length > 80000) return;
  try {
    const values = JSON.parse(decodeURIComponent(hash.slice(4)));
    if (
      !values ||
      Object.keys(values).some((k) => !groups[id].includes(k as keyof State))
    )
      return;
    const s = schema.parse({ ...initial(id), ...values });
    if (id === "derivative" && ![1, 3, 5, 9, 10].includes(s.kind)) return;
    return s;
  } catch {
    return;
  }
}
