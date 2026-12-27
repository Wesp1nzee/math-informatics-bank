import { chunks, fit } from "./sync";

describe("lesson viewer", () => {
  it("fits the teacher's full viewport, keeping the same centre", () => {
    const view = {
      x: 100,
      y: -300,
      width: 1200,
      height: 600,
      theme: "light" as const,
      background: "#fff",
      grid: true,
    };
    const student = fit(view, 600, 800);
    expect(student.zoom.value).toBe(0.5);
    expect(student.scrollX).toBe(-100);
    expect(student.scrollY).toBe(800);
    expect(student.gridModeEnabled).toBe(true);
  });

  it("reassembles large scene and image messages", () => {
    for (const lane of ["file", "scene"] as const) {
      const payload = { data: "Я🙂".repeat(90000) };
      const parts = Array.from(chunks(lane, payload));
      expect(parts.length).toBeGreaterThan(1);
      expect(
        parts.every((part) => part.lane === lane && part.text.length <= 48000),
      ).toBe(true);
      expect(parts.filter((part) => part.last)).toEqual([
        parts[parts.length - 1],
      ]);
      for (const part of parts) {
        expect(() => encodeURIComponent(part.text)).not.toThrow();
      }
      expect(JSON.parse(parts.map((part) => part.text).join(""))).toEqual(
        payload,
      );
    }
  });
});
