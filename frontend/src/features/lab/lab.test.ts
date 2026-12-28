import { describe, it, expect } from "vitest";
import { analyze, path } from "./engines/functions";
import { standard, trigonometry, radians, snap } from "./engines/trig";
import { parseLogic, table } from "./engines/logic";
import { trace } from "./engines/python";
import { binary, parse, repr, divisions } from "./engines/bases";
import { lessons } from "./content/lessons";
import { exercises, correct } from "./content/exercises";
import { type Id, tools } from "./registry";
import { initial, restore, serialize, parabola, type Patch } from "./state";
import { total } from "./progress";

describe("Плоскость и окружность", () => {
  it("разделяет ветви и не допускает произвольный код", () => {
    for (const [kind, expr] of [
      [4, ""],
      [11, ""],
      [12, "1/(x-0.31)"],
    ] as const) {
      const r = analyze({ ...parabola, kind, expr });
      expect(path(r.f, kind, 600, 50, 300.5, 160).split("M").length).toBeGreaterThan(2);
    }
    expect(() =>
      analyze({ ...parabola, kind: 12, expr: "globalThis.alert(1)" }),
    ).toThrow();
    expect(() => analyze({ ...parabola, kind: 8, a: 1 })).toThrow();
  });
  it("различает вершину, перегиб, излом и вырожденную параболу", () => {
    expect(analyze(parabola).extreme).toEqual([1, -2]);
    expect(analyze({ ...parabola, kind: 1, a: 0, b: 2, c: 1 }).roots).toBe("-0.5");
    expect(analyze({ ...parabola, kind: 3 }).derivative(0)).toBe(0);
    expect(analyze({ ...parabola, kind: 5 }).derivative(0)).toBeNaN();
    expect(analyze({ ...parabola, kind: 4, a: 0 }).f(0)).toBeNaN();
  });
  it("обрабатывает полные обороты и неопределённые значения", () => {
    expect(snap(-389)).toBe(-390);
    expect(radians(-405)).toBe("-\\frac{9\\pi}{4}");
    expect(trigonometry(450).values[2]).toBeNaN();
    expect(trigonometry(-180).values[3]).toBeNaN();
    for (const angle of standard) {
      const { sin, cos, tex } = trigonometry(angle);
      expect(sin * sin + cos * cos).toBeCloseTo(1);
      expect(tex).toEqual(trigonometry(angle - 720).tex);
      expect(tex.join("")).not.toContain(".");
    }
  });
});
describe("Системы счисления", () => {
  it("сохраняет точность во всех основаниях", () => {
    const huge = BigInt(2) ** BigInt(105) + BigInt(35);
    for (let b = 2; b <= 36; b++) {
      const digits = repr(huge, b);
      expect(parse(digits, b)).toBe(huge);
      expect(
        divisions(huge, b)
          .reverse()
          .map((v) => v.r)
          .join(""),
      ).toBe(digits);
    }
    expect(binary(huge, "XOR", BigInt(3))).toBe(huge - BigInt(3));
    expect(divisions(BigInt(0), 16)).toHaveLength(1);
    expect(() => parse("2", 2)).toThrow();
  });
});
describe("Логика", () => {
  it("соблюдает приоритет, поддерживает 8 переменных", () => {
    expect(parseLogic("A OR B and not C -> D -> E").root.label).toBe(
      "((A ∨ (B ∧ ¬C)) → (D → E))",
    );
    expect(table(parseLogic("A И B И C И D И E И F И G И H"))).toHaveLength(256);
  });
  it.each([
    "A =",
    "(A",
    "A AND B)",
    "A()",
    "constructor",
    "¬".repeat(45) + "A",
    "A | B | C | D | E | F | G | H | I",
  ])("отклоняет %s", (s) => expect(() => parseLogic(s)).toThrow());
  it.each(["A XOR B", "(A ∧ ¬B) → C", "A ↔ B", "(A | B) & 1"])(
    "совпадает с Python для %s",
    (s) => {
      const p = parseLogic(s);
      for (const row of table(p)) {
        const code = p.variables
          .map((v) => v + " = " + (row.active.includes(v) ? "True" : "False"))
          .join("\n");
        expect(
          trace(code + "\nprint(" + p.root.python + ")", "")
            .frames.at(-1)
            ?.output.trim(),
        ).toBe(row.values.at(-1) ? "True" : "False");
      }
    },
  );
});
const solutions: Record<Id, (string | Patch)[]> = {
  functions: [
    { h: -2, k: 3 },
    { a: -1 },
    { k: 2, b: 1 },
    "-2",
    { a: 0.5 },
    { c: 0 },
    "0",
    { a: 2 },
    "-2",
    "3",
  ],
  derivative: [{ x: -2 }, "3", "0", "0", "-1", "2,5", "2", "-4", { a: -1.5 }, "2"],
  trigonometry: [
    "0,5",
    { angle: 60 },
    "3π/4",
    "+",
    { marks: [30, 150] },
    { marks: [90, -90, 270] },
    "x",
    "315",
    "-1",
    { marks: [45, 225] },
  ],
  python: ["15", "2", "0", "2", "т", "3", "60", "5", "6", "2"],
  "number-systems": [
    "1101",
    "1",
    "7",
    "6",
    "5",
    { digits: "146" },
    "10001",
    "0110",
    { operand: "101" },
    "71",
  ],
  logic: [
    "0",
    "0110",
    "BA",
    { logic: "¬A ∧ ¬B" },
    { logic: "¬A ∨ B" },
    { active: ["A", "B"] },
    { logic: "A ↔ B" },
    "5",
    "64",
    "0",
  ],
};
for (const { id } of tools)
  describe(id, () => {
    const list = exercises()[id];
    it("восстанавливает параметры экспериментов и заданий", () => {
      expect(lessons[id].steps.length).toBeGreaterThanOrEqual(3);
      expect(list).toHaveLength(total);
      for (const patch of [
        ...lessons[id].steps.map((s) => s[2]),
        ...list.map((t) => t.start),
      ]) {
        const state = { ...initial(id), ...patch };
        expect(restore(id, serialize(id, state))).toEqual(state);
      }
      expect(restore(id, "#v1=%")).toBeUndefined();
      expect(restore(id, "#v1=" + JSON.stringify({ code: 1 }))).toBeUndefined();
    });
    list.forEach((t, i) =>
      it(t.question, () => {
        const s = { ...initial(id), ...t.start };
        expect(correct(t, s, "")).toBe(false);
        const answer = solutions[id][i];
        expect(
          typeof answer === "string"
            ? correct(t, s, answer)
            : correct(t, { ...s, ...answer }, ""),
        ).toBe(true);
      }),
    );
  });
