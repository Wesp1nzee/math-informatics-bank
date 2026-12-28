export const standard = Array.from({ length: 360 }, (_, i) => i).filter(
  (i) => i % 30 === 0 || i % 45 === 0,
);
export function normalized(angle: number) {
  return ((angle % 360) + 360) % 360;
}
export function snap(angle: number) {
  const turn = angle - normalized(angle);
  return (
    turn +
    [...standard, 360].reduce((a, b) =>
      Math.abs(a + turn - angle) < Math.abs(b + turn - angle) ? a : b,
    )
  );
}
function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}
export function radians(angle: number) {
  if (!angle) return "0";
  const div = gcd(Math.round(Math.abs(angle) * 100), 18000);
  const top = Math.round(Math.abs(angle) * 100) / div,
    bottom = 18000 / div;
  const n = (top === 1 ? "" : top) + "\\pi";
  return (
    (angle < 0 ? "-" : "") + (bottom === 1 ? n : "\\frac{" + n + "}{" + bottom + "}")
  );
}
const exact = new Map([
  [0, "0"],
  [1, "1"],
  [0.5, "\\frac12"],
  [Math.sqrt(2) / 2, "\\frac{\\sqrt2}{2}"],
  [Math.sqrt(3) / 2, "\\frac{\\sqrt3}{2}"],
  [Math.sqrt(3), "\\sqrt3"],
  [1 / Math.sqrt(3), "\\frac{\\sqrt3}{3}"],
]);
export function trigonometry(angle: number) {
  const d = normalized(angle),
    t = (d * Math.PI) / 180;
  const sin = d % 180 === 0 ? 0 : Math.sin(t),
    cos = d % 180 === 90 ? 0 : Math.cos(t);
  const values = [sin, cos, cos ? sin / cos : NaN, sin ? cos / sin : NaN];
  const tex = values.map((v) => {
    if (!Number.isFinite(v)) return "";
    if (standard.includes(d)) {
      for (const [x, s] of exact)
        if (Math.abs(Math.abs(v) - x) < 1e-10) return (v < 0 ? "-" : "") + s;
    }
    return String(+v.toFixed(5));
  });
  const quadrant =
    d % 90 === 0
      ? ["Ось +Ox", "Ось +Oy", "Ось −Ox", "Ось −Oy"][d / 90]
      : ["I", "II", "III", "IV"][Math.floor(d / 90)] + " четверть";
  return { sin, cos, values, tex, quadrant };
}
