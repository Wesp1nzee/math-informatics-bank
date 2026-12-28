import { it, expect } from "vitest";
import { catalog, extra } from "../extra";
import { challenge, compute, initialValues, limits } from "./experiments";
it("24 уникальных маршрута", () =>
  expect(new Set(catalog.map((t) => t.id)).size).toBe(24));
for (const t of extra)
  it(t.title, () => {
    const start = initialValues(t.id);
    expect(t.steps).toHaveLength(3);
    expect(t.labels).toHaveLength(start.length);
    const metrics = compute(t.id, start).metrics;
    expect(metrics).toHaveLength(5);
    metrics.forEach((m, i) => {
      expect(m.hint).toBeTruthy();
      expect(Number.isFinite(m.value)).toBe(true);
      const v = challenge(t.id, i);
      expect(limits(t.id, v).every(([lo, hi], k) => v[k] >= lo && v[k] <= hi)).toBe(
        true,
      );
      expect(compute(t.id, v).metrics[i].value).not.toBe(m.value);
    });
  });
it.each([
  ["integrals", [3, 10, 2], 4, 9],
  ["geometry", [3, 4, 1], 0, 5],
  ["paths", [1, 6, 6, 1, 1], 0, 3],
  ["games", [10, 2, 3], 1, 0],
  ["subnets", [139, 26], 2, 128],
  ["recursion", [6, 5], 2, 25],
  ["dynamic", [6, 2], 0, 13],
  ["sorting", [8, 1, 28], 4, 0],
] as const)("%s вычисляет результат", (id, v, i, expected) =>
  expect(compute(id, [...v]).metrics[i].value).toBe(expected),
);
