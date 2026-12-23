"use client";
import { useEffect, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";

const px = (x: number) => 200 + 54 * x;
const py = (y: number) => 206 - 21 * y;
const ticks = [-3, -2, -1, 0, 1, 2, 3];

export function Plot({
  x,
  onSelect,
  locked,
}: {
  x: number;
  onSelect: (x: number) => void;
  locked: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const marker = useRef<SVGGElement>(null);
  const phase = useRef(Math.acos(2 / 3));
  const [paused, setPaused] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [visible, setVisible] = useState(false);
  const playing = !paused && !reduce && !locked;
  const cx = px(x),
    cy = py(x * x - 1);
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(media.matches);
    sync();
    media.addEventListener("change", sync);
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    observer.observe(svg.current!);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, []);
  useEffect(() => {
    if (!playing || !visible) return;
    // Animate the tracer independently from the selected point and exercise.
    let frame = 0,
      previous = performance.now();
    function tick(now: number) {
      if (now - previous >= 32) {
        phase.current += (Math.min(now - previous, 80) * Math.PI) / 5400;
        previous = now;
        const value = 3 * Math.cos(phase.current);
        marker.current?.setAttribute(
          "transform",
          `translate(${px(value)} ${py(value * value - 1)})`,
        );
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, visible]);
  return (
    <div className="plot">
      <div className="plot-top">
        <span>y = x² − 1</span>
        {!reduce && !locked && (
          <button type="button" onClick={() => setPaused(!paused)}>
            {playing ? <Pause size={15} /> : <Play size={15} />}
            {playing ? "Пауза" : "Запустить"}
          </button>
        )}
      </div>
      <svg
        ref={svg}
        className="plot-graph"
        viewBox="0 0 400 266"
        role="img"
        aria-label="График функции x в квадрате минус один"
      >
        <defs>
          <pattern
            id="grid"
            width="27"
            height="21"
            x="11"
            y="17"
            patternUnits="userSpaceOnUse"
          >
            <path d="M27 0H0V21" stroke="currentColor" opacity=".19" fill="none" />
          </pattern>
          <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
            <stop stopColor="var(--iris)" stopOpacity=".025" />
            <stop offset="1" stopColor="var(--iris)" stopOpacity=".17" />
          </linearGradient>
        </defs>
        <rect width="400" height="266" fill="url(#grid)" />
        <path d="M38 38Q200 416 362 38Z" fill="url(#wash)" />
        <g fill="currentColor">
          {ticks.map((n) => (
            <text key={n} x={px(n)} y={246} textAnchor="middle">
              {n}
            </text>
          ))}
          {[2, 4, 6, 8].map((n) => (
            <text key={n} x="187" y={py(n) + 3} textAnchor="end">
              {n}
            </text>
          ))}
          <text x="388" y="196">
            x
          </text>
          <text x="209" y="16">
            y
          </text>
        </g>
        <g fill="none">
          <path
            d="M5 206H395m-6 -4 6 4-6 4M200 258V6m-4 6 4-6 4 6"
            stroke="currentColor"
            opacity=".6"
          />
          <path
            d="M38 38Q200 416 362 38"
            stroke="var(--iris)"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            className="guides"
            d={`M200 ${cy}H${cx}V206`}
            stroke="#f96c31"
            strokeWidth="1.5"
            strokeDasharray="4"
          />
        </g>
        <g className="target-point" transform={`translate(${cx} ${cy})`}>
          <circle r="14" fill="#ff692e" opacity=".16" />
          <circle r="7" stroke="white" strokeWidth="2" fill="#ff692e" />
        </g>
        {playing && (
          <g ref={marker} className="marker" transform="translate(308 143)">
            <circle r="13" fill="var(--iris)" opacity=".15" />
            <circle r="6" stroke="white" strokeWidth="2" fill="var(--iris)" />
          </g>
        )}
      </svg>
      <div className="plot-controls">
        <label htmlFor="practice-x">x = {x}</label>
        <input
          id="practice-x"
          aria-label="Значение x"
          type="range"
          min={-3}
          max={3}
          value={x}
          onPointerDown={() => setPaused(true)}
          onChange={(e) => {
            setPaused(true);
            onSelect(Number(e.target.value));
          }}
        />
      </div>
    </div>
  );
}
