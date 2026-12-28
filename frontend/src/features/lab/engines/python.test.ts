import { describe, it, expect } from "vitest";
import { trace } from "./python";
import { examples } from "../content/examples";
describe("Учебный Python", () => {
  const results = [
    "15",
    "2 2",
    "-2",
    "нечётное",
    "5",
    "мтирогла",
    "True",
    "[1, 4, 9]",
    "1\n2\n3\n6\n9\n18",
    "120",
    "0\n1\n1\n2\n3\n5\n8",
    "10",
    "1 0\n2 0\n2 1\n3 0\n3 1\n3 2",
    "2",
    "2",
    "15",
  ];
  examples.forEach(([name, code, input], i) =>
    it(name, () => {
      const t = trace(code, input ?? "");
      expect(t.error).toBeUndefined();
      expect(t.frames.at(-1)?.output.trim()).toBe(results[i]);
    }),
  );
  it("запоминает снимки и стек", () => {
    const { frames } = trace(examples[11][1], "");
    expect(frames.some((f) => f.stack.length === 6)).toBe(true);
    expect(frames.at(-1)?.stack).toEqual(["Программа"]);
    expect(trace("a = [1]\na.append(2)", "").frames[0].variables[0].items).toEqual([
      "1",
    ]);
  });
  it.each([
    "  a = 1",
    "if True:\n    a = 2\n  b = 1",
    "def f(a,a): return a",
    "import js",
    "fetch('a')",
    "print.__class__",
    "a = 1/0",
    "while True:\n    pass",
    "def f():\n    f()\nf()",
    "a = 'x' * 9999999",
    "x = [1]\nx.append(x)",
    "x = 3 +",
    "for i in range(500):\n    print('a'*100)",
  ])("останавливает %s", (code) => expect(trace(code, "").error).toBeTruthy());
});
