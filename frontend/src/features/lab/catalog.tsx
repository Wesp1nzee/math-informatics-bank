"use client";
import { NewPreview } from "./new-preview";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SUBJECT_LABEL } from "@/features/tasks/labels";
import { catalog as tools } from "./extra";
import { description, type Id } from "./registry";
import { completed, total } from "./progress";

function Preview({ id }: { id: Id }) {
  const ref = useRef<SVGSVGElement>(null);
  const [tick, set] = useState(0);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number | undefined,
      visible = false;
    function update() {
      clearInterval(timer);
      if (visible && !motion.matches && !document.hidden)
        timer = window.setInterval(
          () => set((t) => t + 1),
          id === "functions" || id === "derivative" || id === "trigonometry"
            ? 50
            : 1050,
        );
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(ref.current!);
    motion.addEventListener("change", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      clearInterval(timer);
      motion.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [id]);
  const t = tick / 32,
    x = 38 + 42 * Math.sin(t),
    a = 0.85 + t,
    px = 160 + 65 * Math.cos(a),
    py = 90 - 65 * Math.sin(a);
  const row = tick % 4,
    n = 42 + (tick % 64),
    b = tick % 2,
    c = 1 - (Math.floor(tick / 2) % 2);
  const y = (z: number) => 116 - (z * z) / 80;
  return (
    <svg ref={ref} className="lab-preview" viewBox="0 0 320 180" aria-hidden="true">
      {["functions", "derivative", "trigonometry"].includes(id) && (
        <path
          d="M22 90H298m-6 -4 6 4 -6 4M160 12V168M156 18l4 -6 4 6"
          stroke="var(--muted)"
          opacity=".55"
          fill="none"
        />
      )}
      {id === "functions" && (
        <>
          <g transform={"translate(" + Math.round(20 * Math.sin(t)) + " 0)"}>
            <path d="M63 14 Q160 260 257 14" className="lab-curve" />
            <circle cx="160" cy="137" r="5" fill="#ff692e" />
          </g>
        </>
      )}
      {id === "derivative" && (
        <g transform="translate(160 0)">
          <path d="M-90 14.75 Q0 217.25 90 14.75" className="lab-curve" />
          <path
            d={`M-112 ${y(x) + ((112 + x) * x) / 40}L119 ${y(x) - ((119 - x) * x) / 40}`}
            stroke="#ff692e"
            strokeWidth="2.5"
          />
          <circle cx={x} cy={y(x)} r="5" fill="#ff692e" />
        </g>
      )}
      {id === "trigonometry" && (
        <>
          <circle cx="160" cy="90" r="65" className="lab-curve" />
          <path
            d={`M160 90L${px} ${py}V90Z`}
            fill="var(--color-accent-soft)"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d={`M${px} ${py}H160`}
            stroke="#ff692e"
            strokeDasharray="4 3"
            strokeWidth="2"
          />
          <circle cx={px} cy={py} r="5" fill="#ff692e" />
          <text x="239" y="62">
            α
          </text>
        </>
      )}
      {id === "python" && (
        <>
          <rect
            x="36"
            y={31 + row * 30}
            width="190"
            height="28"
            rx="6"
            fill="var(--color-accent-soft)"
          />
          {["s = 0", "for i in [2]:", "    s += i", "print(s)"].map((l, i) => (
            <text
              key={l}
              x="50"
              y={51 + i * 30}
              xmlSpace="preserve"
              fill={i === row ? "currentColor" : "var(--carbon)"}
            >
              {l}
            </text>
          ))}
          <text x="230" y={51 + row * 30}>
            s={row < 2 ? 0 : 2}
          </text>
        </>
      )}
      {id === "number-systems" && (
        <>
          {n
            .toString(2)
            .padStart(8, "0")
            .split("")
            .map((d, i) => (
              <g key={i} transform={`translate(${20 + i * 36} 51)`}>
                <rect
                  width="30"
                  height="43"
                  rx="6"
                  fill={d === "1" ? "currentColor" : "var(--silk)"}
                />
                <text
                  x="15"
                  y="28"
                  textAnchor="middle"
                  fill={d === "1" ? "var(--paper)" : "var(--carbon)"}
                >
                  {d}
                </text>
              </g>
            ))}
          <text x="160" y="131" textAnchor="middle">
            {n}₁₀
          </text>
        </>
      )}
      {id === "logic" && (
        <>
          {[b, c].map((v, i) => (
            <g key={i} transform={`translate(57 ${54 + i * 72})`}>
              <path
                d={`M0 0h44v${i ? -23 : 23}h30`}
                stroke={v ? "currentColor" : "var(--muted)"}
                fill="none"
                strokeWidth="2"
              />
              <circle r="17" fill="var(--paper)" stroke="currentColor" />
              <text y="6" textAnchor="middle">
                {v}
              </text>
            </g>
          ))}
          <path
            d="M190 90H251"
            stroke={b && c ? "currentColor" : "var(--muted)"}
            strokeWidth="2"
          />
          <rect
            x="131"
            y="59"
            width="60"
            height="62"
            rx="10"
            fill="var(--color-accent-soft)"
            stroke="currentColor"
            strokeWidth="2"
          />
          <text x="161" y="98" fontSize="26" textAnchor="middle">
            ∧
          </text>
          <text x="260" y="96">
            {b && c}
          </text>
        </>
      )}
    </svg>
  );
}
function Card({ id }: { id: string }) {
  const tool = tools.find((t) => t.id === id)!;
  const [count, set] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => set(completed(id).length), 0);
    return () => clearTimeout(timer);
  }, [id]);
  return (
    <Link className="lab-card" href={"/lab/" + id} prefetch={false}>
      {"labels" in tool ? <NewPreview tool={tool} /> : <Preview id={tool.id} />}
      <div>
        <small>
          {SUBJECT_LABEL[tool.subject]}
          {count > 0 && " · Решено " + count + " из " + total}
        </small>
        <h2>
          {tool.title}
          <ArrowUpRight size={22} />
        </h2>
        <p>{tool.description}</p>
      </div>
    </Link>
  );
}
export function Catalog() {
  const [filter, set] = useState("Все");
  return (
    <section className="lab mimir-width">
      <div className="lab-row lab-intro">
        <div>
          <p className="eyebrow">Mimir Lab</p>
          <h1 className="heading-2">Лаборатория</h1>
          <p className="body-large">{description}</p>
        </div>
        <div className="lab-tabs">
          {["Все", ...Object.values(SUBJECT_LABEL)].map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => set(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <div className="lab-cards">
        {tools
          .filter((t) => filter === "Все" || filter === SUBJECT_LABEL[t.subject])
          .map((t) => (
            <Card key={t.id} id={t.id} />
          ))}
      </div>
    </section>
  );
}
