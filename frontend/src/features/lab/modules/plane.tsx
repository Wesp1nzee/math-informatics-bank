import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Maximize, Plus, Minus } from "lucide-react";
import { niceTicks } from "@/features/articles/components/renderer/graph/plot";
import { fmt, path, type Point, type Fn } from "../engines/functions";
import { view, type Props } from "../state";
export const colors = [
  "var(--iris)",
  "var(--color-cyan)",
  "var(--color-success)",
  "var(--color-violet)",
];
export type Line = { f: Fn; color: string; kind?: number; dashed?: boolean };
const clamp = (x: number) => Math.min(1000, Math.max(-1000, x));
export function Plane({
  s,
  update,
  lines,
  dots,
  derivative,
}: { lines: Line[]; dots: Point[]; derivative: boolean } & Props) {
  const ref = useRef<SVGSVGElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    move: boolean;
    cx: number;
    cy: number;
  } | null>(null);
  const [{ width: w, height: h }, resize] = useState({ width: 700, height: 430 });
  useEffect(() => {
    const obs = new ResizeObserver(([e]) =>
      resize({
        width: Math.round(e.contentRect.width),
        height: Math.round(e.contentRect.height),
      }),
    );
    obs.observe(ref.current!);
    return () => obs.disconnect();
  }, []);
  const scale = Math.max(1, Math.min(w / 10, h / 8) * s.zoom),
    ox = w / 2 - s.cx * scale,
    oy = h / 2 + s.cy * scale;
  const X = (x: number) => ox + x * scale,
    Y = (y: number) => oy - y * scale;
  const ticks = (size: number, center: number) =>
    niceTicks(center - size / (2 * scale), center + size / (2 * scale), size / 54);
  const xt = ticks(w, s.cx),
    yt = ticks(h, s.cy);
  const f = lines[0].f;
  function pick(e: PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = clamp((e.clientX - rect.left - ox) / scale);
    update({ x: +x.toFixed(3) });
  }
  const specials = [...dots];
  if ([9, 10, 11].includes(s.kind) && s.points) {
    for (
      let i = Math.ceil(((-ox / scale) * 2) / Math.PI);
      i <= (((w - ox) / scale) * 2) / Math.PI;
      i++
    ) {
      if (s.kind !== 11 || i % 2 === 0)
        specials.push([(i * Math.PI) / 2, f((i * Math.PI) / 2)]);
    }
  }
  const axisY = Math.max(15, Math.min(h - 22, oy)),
    axisX = Math.max(40, Math.min(w - 8, ox));
  return (
    <div className="lab-plot">
      <svg
        ref={ref}
        aria-label="Координатная плоскость"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const r = e.currentTarget.getBoundingClientRect();
          const move =
            (derivative && !e.shiftKey) ||
            Math.hypot(X(s.x) - e.clientX + r.left, Y(f(s.x)) - e.clientY + r.top) < 22;
          drag.current = { x: e.clientX, y: e.clientY, cx: s.cx, cy: s.cy, move };
          if (move) pick(e);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          if (d.move) pick(e);
          else
            update({
              cx: clamp(d.cx - (e.clientX - d.x) / scale),
              cy: clamp(d.cy + (e.clientY - d.y) / scale),
            });
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (d && !d.move && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) pick(e);
          drag.current = null;
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        {s.grid && (
          <g stroke="var(--silk)">
            {xt.map((x) => (
              <line key={x} x1={X(x)} x2={X(x)} y2={h} />
            ))}
            {yt.map((y) => (
              <line key={"y" + y} y1={Y(y)} y2={Y(y)} x2={w} />
            ))}
          </g>
        )}
        <path
          d={`M0 ${oy}H${w}M${ox} 0V${h}`}
          stroke="var(--muted)"
          strokeWidth="1.3"
        />
        {lines.map(({ kind = -1, color, f, dashed }, i) => (
          <path
            key={i}
            d={path(f, kind, w, scale, ox, oy)}
            fill="none"
            stroke={color}
            strokeWidth={i ? 2.3 : 3}
            strokeDasharray={dashed ? "7 5" : undefined}
          />
        ))}
        <g
          fill="var(--muted)"
          fontSize="12"
          style={{
            paintOrder: "stroke",
            stroke: "var(--color-surface)",
            strokeWidth: 4,
          }}
        >
          {xt
            .filter(
              (x) =>
                Math.abs(X(x) - axisX) > 30 &&
                X(x) > 21 &&
                X(x) < w - 22 &&
                (axisY > 155 || X(x) < w - 60),
            )
            .map((x) => (
              <text
                key={x}
                x={X(x)}
                y={axisY + (f(x) < 0 && Math.abs(x - s.x) < 0.01 ? -8 : 16)}
                textAnchor="middle"
              >
                {fmt(x)}
              </text>
            ))}
          {yt
            .filter(
              (y) =>
                (axisX < w - 60 || Y(y) > 155) &&
                Math.abs(Y(y) - axisY) > 20 &&
                Y(y) > 10 &&
                Y(y) < h - 10,
            )
            .map((y) => (
              <text key={y} x={axisX - 7} y={Y(y) + 4} textAnchor="end">
                {fmt(y)}
              </text>
            ))}
          {ox > 20 &&
            ox < w &&
            oy > 10 &&
            oy < h - 18 &&
            !specials.some(
              ([x, y]) =>
                Math.abs(X(x) - ox + 10) < 12 && Math.abs(Y(y) - oy - 11) < 12,
            ) && (
              <text x={ox - 14} y={oy + 16}>
                0
              </text>
            )}
        </g>
        {specials
          .filter(
            ([x, y]) =>
              Number.isFinite(y) && X(x) >= 0 && X(x) <= w && Y(y) >= 0 && Y(y) <= h,
          )
          .map(([x, y], i) => (
            <circle
              key={i}
              cx={X(x)}
              cy={Y(y)}
              r="4.5"
              stroke="var(--iris)"
              strokeWidth="2"
              fill="var(--color-surface)"
            >
              <title>{fmt(x) + "; " + fmt(y)}</title>
            </circle>
          ))}
        {Number.isFinite(f(s.x)) && Math.abs(Y(f(s.x))) < 50000 && (
          <>
            {s.aux && (
              <path
                d={`M${ox} ${Y(f(s.x))}H${X(s.x)}V${oy}`}
                fill="none"
                stroke="var(--muted)"
                strokeDasharray="4 4"
              />
            )}
            <circle
              cx={X(s.x)}
              cy={Y(f(s.x))}
              r="7"
              stroke="var(--color-surface)"
              strokeWidth="2"
              fill="#ff692e"
            />
          </>
        )}
      </svg>
      <div className="lab-zoom">
        <button
          aria-label="Увеличить"
          disabled={s.zoom >= 12}
          onClick={() => update({ zoom: Math.min(12, s.zoom * 1.35) })}
        >
          <Plus />
        </button>
        <button
          aria-label="Уменьшить"
          disabled={s.zoom <= 0.1}
          onClick={() => update({ zoom: Math.max(0.1, s.zoom / 1.35) })}
        >
          <Minus />
        </button>
        <button aria-label="Исходный масштаб" onClick={() => update(view)}>
          <Maximize />
        </button>
      </div>
    </div>
  );
}
