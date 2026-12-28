import { useRef, type PointerEvent } from "react";
import { Math as Formula } from "@/components/ui/math";
import { type Props } from "../state";
import { fmt } from "../engines/functions";
import { trigonometry, standard, snap, radians, normalized } from "../engines/trig";
import { Slider, Bench, Check } from "../controls";
const rad = Math.PI / 180;
const blue = "var(--iris)",
  orange = "#ff692e";
export function Trig({ s, update, predict }: Props & { predict: boolean }) {
  const { angle, marks } = s;
  const { sin, cos, tex, quadrant } = trigonometry(angle);
  const x = 180 + 130 * cos,
    y = 180 - 130 * sin;
  const drag = useRef<number | null>(null);
  function change(degrees: number) {
    update({
      angle: Math.max(
        -3600,
        Math.min(3600, s.snap ? snap(degrees) : +degrees.toFixed(2)),
      ),
    });
  }
  function move(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const d =
      Math.atan2(r.top + r.height / 2 - e.clientY, e.clientX - r.left - r.width / 2) /
      rad;
    const prev = drag.current ?? angle;
    const next = d + 360 * Math.round((prev - d) / 360);
    drag.current = next;
    change(next);
  }
  const span = angle % 360 || (angle ? Math.sign(angle) * 359.999 : 0);
  const center = 360 * Math.round(angle / 360);
  return (
    <Bench
      panel={
        <>
          <div className="lab-row">
            <strong>{quadrant}</strong>
            {!predict && <Formula tex={radians(angle) + "\\;\\text{рад}"} />}
          </div>
          <Slider
            name="Угол, °"
            min={-720}
            max={720}
            inputLimit={3600}
            step={1}
            value={angle}
            onChange={(angle) => update({ angle: +angle.toFixed(2) })}
          />
          <Check
            label="Привязка при вращении"
            value={s.snap}
            onChange={(snap) => update({ snap })}
          />
          <div className="lab-angles">
            {standard.map((d) => (
              <button
                key={d}
                aria-pressed={normalized(angle) === d}
                onClick={() => update({ angle: d })}
              >
                {d}°
              </button>
            ))}
          </div>
          {!predict && (
            <div className="lab-values">
              {tex.map((t, i) => (
                <div key={i}>
                  <small>{["sin", "cos", "tg", "ctg"][i]} α</small>
                  {t ? <Formula tex={t} /> : "не определено"}
                </div>
              ))}
            </div>
          )}
          <button
            disabled={marks.length >= 20 && !marks.includes(angle)}
            onClick={() =>
              update({
                marks: marks.includes(angle)
                  ? marks.filter((v) => v !== angle)
                  : [...marks, angle],
              })
            }
          >
            {marks.includes(angle) ? "Убрать отметку" : "Отметить угол"}
          </button>
          {marks.length > 0 && (
            <div className="lab-flex">
              {marks.map((v) => (
                <button
                  key={v}
                  onClick={() => update({ marks: marks.filter((a) => a !== v) })}
                >
                  {v}° ×
                </button>
              ))}
            </div>
          )}
        </>
      }
    >
      <div className="lab-row lab-read">
        <strong>α = {angle}°</strong>
        {!predict && (
          <code>
            P ({fmt(cos)}; {fmt(sin)})
          </code>
        )}
      </div>
      <svg
        className="lab-circle"
        viewBox="0 0 360 360"
        tabIndex={0}
        role="slider"
        aria-label="Вращение точки"
        aria-valuenow={angle}
        aria-valuemin={-3600}
        aria-valuemax={3600}
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) {
            e.preventDefault();
            const sign = ["ArrowUp", "ArrowRight"].includes(e.key) ? 1 : -1;
            change(
              angle +
                sign *
                  (s.snap
                    ? Math.min(
                        ...[...standard, 360].map(
                          (d) => normalized(sign * (d - angle)) || 360,
                        ),
                      )
                    : 1),
            );
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={(e) => {
          if (drag.current !== null) move(e);
        }}
        onLostPointerCapture={() => (drag.current = null)}
      >
        <path
          d="M10 180H350m-6 -4 6 4 -6 4M180 350V10m-4 6 4 -6 4 6"
          stroke="var(--muted)"
          fill="none"
        />
        <circle cx="180" cy="180" r="130" fill="none" stroke={blue} strokeWidth="2" />
        {standard.map((d) => (
          <g key={d}>
            <circle
              cx={180 + 130 * Math.cos(d * rad)}
              cy={180 - 130 * Math.sin(d * rad)}
              r="3"
              fill={blue}
            />
            <text
              x={180 + 152 * Math.cos(d * rad)}
              y={185 - 152 * Math.sin(d * rad)}
              textAnchor="middle"
              fill="currentColor"
              fontSize="12"
              style={{
                paintOrder: "stroke",
                stroke: "var(--color-surface)",
                strokeWidth: 5,
              }}
            >
              {d}°
            </text>
          </g>
        ))}
        <path
          d={`M180 180L${x} ${y}V180Z`}
          fill="var(--color-accent-soft)"
          stroke={blue}
          strokeWidth="2"
        />
        <path
          d={`M180 ${y}H${x}V180`}
          stroke={orange}
          strokeDasharray="4 3"
          fill="none"
          strokeWidth="2"
        />
        <path
          d={`M214 180A34 34 0 ${Math.abs(span) > 180 ? 1 : 0} ${span >= 0 ? 0 : 1} ${180 + 34 * Math.cos(span * rad)} ${180 - 34 * Math.sin(span * rad)}`}
          fill="none"
          stroke={orange}
          strokeWidth="3"
        />
        {marks.map((d) => (
          <circle
            key={d}
            cx={180 + 130 * Math.cos(d * rad)}
            cy={180 - 130 * Math.sin(d * rad)}
            r="10"
            stroke={blue}
            strokeWidth="3"
            fill="none"
          />
        ))}
        <circle cx={x} cy={y} r="7" fill={orange} />
      </svg>
      <svg
        viewBox="0 0 500 128"
        className="lab-wave"
        aria-label="Графики синуса и косинуса"
      >
        {[-180, -90, 0, 90, 180].map((d) => (
          <g key={d}>
            <path d={`M${250 + d * 1.2} 7v96`} stroke="var(--silk)" />
            <text
              x={250 + d * 1.2}
              y="120"
              textAnchor="middle"
              fill="currentColor"
              fontSize="13"
            >
              {center + d}°
            </text>
          </g>
        ))}
        <path d="M20 55H480" stroke="var(--muted)" />
        {[Math.sin, Math.cos].map((fn, i) => (
          <g key={i} stroke={i ? orange : blue} strokeWidth="2.5">
            <polyline
              fill="none"
              points={Array.from(
                { length: 181 },
                (_, j) =>
                  34 + j * 2.4 + "," + (55 - 42 * fn((j * 2 - 180) * rad)).toFixed(3),
              ).join(" ")}
            />
            <circle
              cx={250 + 1.2 * (angle - center)}
              cy={55 - 42 * fn(angle * rad)}
              r="4"
              fill={i ? orange : blue}
            />
          </g>
        ))}
      </svg>
      <div className="lab-flex justify-center pb-4">
        <span style={{ color: blue }}>● sin α</span>
        <span style={{ color: "var(--color-warning)" }}>● cos α</span>
      </div>
    </Bench>
  );
}
