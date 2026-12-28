import { compute, list, round } from "./engines/experiments";
export function Diagram({ id, v }: { id: string; v: number[] }) {
  const [a, b, c, d, e] = v,
    { data, note } = compute(id, v);
  const violet = "var(--iris)",
    orange = "#ff692e",
    ink = "var(--carbon)";
  const line = (
    x: number,
    y: number,
    u: number,
    w: number,
    color = violet,
    key = 0,
  ) => <line key={key} x1={x} y1={y} x2={u} y2={w} stroke={color} strokeWidth={3} />;
  const text = (x: number, y: number, s: string | number, size = 17) => (
    <text x={x} y={y} fontSize={size} textAnchor="middle" fill={ink}>
      {s}
    </text>
  );
  const node = (x: number, y: number, s: string | number, r = 16) => (
    <g>
      <circle
        cx={x}
        cy={y}
        r={r}
        fill="var(--color-surface)"
        stroke={violet}
        strokeWidth={2}
      />
      {text(x, y + r * 0.34, s, r)}
    </g>
  );
  function draw() {
    switch (id) {
      case "integrals":
        return (
          <>
            {list(b).map((i) => (
              <rect
                key={i}
                x={50 + (i * 500) / b}
                y={280 - 245 * (i / b) ** c}
                width={500 / b}
                height={245 * (i / b) ** c}
                fill="var(--color-accent-soft)"
                stroke={violet}
              />
            ))}
            <polyline
              stroke={orange}
              strokeWidth={3}
              fill="none"
              points={list(101)
                .map((i) => [50 + 5 * i, 280 - 245 * (i / 100) ** c].join(","))
                .join(" ")}
            />
            {line(50, 280, 550, 280, ink)}
            {text(50, 306, 0)}
            {text(550, 306, a)}
            {text(110, 40, "y = x^" + c)}
          </>
        );
      case "equations":
      case "parameters": {
        const parabola = id === "parameters",
          X = (x: number) => 300 + 17 * x,
          Y = (y: number) => 160 - 12 * y;
        return (
          <>
            {line(15, 160, 585, 160, ink)}
            {line(300, 10, 300, 310, ink)}
            {line(15, Y(c), 585, Y(c), orange)}
            {text(65, Y(c) - 10, "y = " + c)}
            <polyline
              fill="none"
              stroke={violet}
              strokeWidth={3}
              points={list(681)
                .map((i) => {
                  const x = i / 20 - 17;
                  return X(x) + "," + Y(parabola ? (x - a) ** 2 + b : a * x + b);
                })
                .join(" ")}
            />
            {(parabola
              ? c < b
                ? []
                : [a - Math.sqrt(c - b), a + Math.sqrt(c - b)]
              : [(c - b) / a]
            ).map((x, i) => (
              <circle key={i} cx={X(x)} cy={Y(c)} r={7} fill={orange} />
            ))}
            {text(
              450,
              305,
              parabola
                ? "y = (x − " + a + ")² + (" + b + ")"
                : "y = " + a + "x + (" + b + ")",
            )}
          </>
        );
      }
      case "intervals":
        return (
          <>
            {line(20, 160, 580, 160, ink)}
            {node(300 - 25 * a, 160, -a)}
            {node(300 + 25 * b, 160, b)}
            {text(160 - 12 * a, 110, c % 2 ? "+" : "−", 36)}
            {text(300, 110, c % 2 ? "−" : "+", 36)}
            {text(445 + 12 * b, 110, "+", 36)}
            {text(300, 240, "(x + " + a + ")(x − " + b + ")^" + c, 24)}
          </>
        );
      case "geometry": {
        const w = 120 + (13 + 3 * c) * a,
          h = 270 - (13 + 3 * c) * b;
        return (
          <>
            <polygon
              points={`120,270 ${w},270 120,${h}`}
              stroke={violet}
              strokeWidth={3}
              fill="var(--color-accent-soft)"
            />
            {text((120 + w) / 2, 297, a * c)}
            {text(90, (270 + h) / 2, b * c)}
            {text(310, 35, "Масштаб × " + c)}
          </>
        );
      }
      case "solids": {
        const t = (d * Math.PI) / 180;
        const pts = list(8).map((i) => {
          const x = ((i & 1) - 0.5) * a,
            y = (((i >> 1) & 1) - 0.5) * b,
            z = ((i >> 2) - 0.5) * c;
          return [
            300 + 26 * (x * Math.cos(t) - y * Math.sin(t)),
            160 + 10 * (x * Math.sin(t) + y * Math.cos(t)) - 22 * z,
          ];
        });
        return (
          <>
            {pts.map(([x, y], i) => (
              <g key={i}>
                {[1, 2, 4].map((j) =>
                  i & j ? null : line(x, y, pts[i + j][0], pts[i + j][1], violet, j),
                )}
              </g>
            ))}
            {line(pts[0][0], pts[0][1], pts[7][0], pts[7][1], orange)}
            {text(70, 30, a + " × " + b + " × " + c)}
          </>
        );
      }
      case "vectors":
        return (
          <>
            {line(30, 160, 570, 160, ink)}
            {line(300, 10, 300, 310, ink)}
            {[
              [a, b],
              [c, d],
              [a + c, b + d],
            ].map(([x, y], i) => (
              <g key={i}>
                {line(300, 160, 300 + x * 12, 160 - y * 12, i === 2 ? orange : violet)}
                {i < 2 && (
                  <path
                    d={`M${300 + x * 12} ${160 - y * 12}L${300 + (a + c) * 12} ${160 - (b + d) * 12}`}
                    stroke={ink}
                    strokeDasharray="5 4"
                  />
                )}
                {text(300 + x * 12 + 16, 160 - y * 12, ["u", "v", "u+v"][i])}
              </g>
            ))}
          </>
        );
      case "paths": {
        const points = [
          [60, 160],
          [300, 40],
          [300, 280],
          [540, 160],
        ];
        return (
          <>
            {[
              [0, 1, a],
              [0, 2, b],
              [1, 3, c],
              [2, 3, d],
              [1, 2, e],
            ].map(([i, j, w], k) => {
              const [x, y] = points[i],
                [u, z] = points[j],
                s = "ABCD"[i] + "ABCD"[j];
              return (
                <g key={k}>
                  {line(
                    x,
                    y,
                    u,
                    z,
                    note.includes(s) || note.includes(s[1] + s[0]) ? orange : violet,
                  )}
                  {node((x + u) / 2, (y + z) / 2, w)}
                </g>
              );
            })}
            {points.map(([x, y], i) => (
              <g key={i}>{node(x, y, "ABCD"[i], 22)}</g>
            ))}
          </>
        );
      }
      case "turtle": {
        const scale = 130 / Math.max(1, ...data.map(Math.abs));
        return (
          <>
            {list(c).map((i) =>
              line(
                300 + data[2 * i] * scale,
                160 - data[2 * i + 1] * scale,
                300 + data[2 * i + 2] * scale,
                160 - data[2 * i + 3] * scale,
                violet,
                i,
              ),
            )}
            <circle
              cx={300 + data[2 * c] * scale}
              cy={160 - data[2 * c + 1] * scale}
              r="7"
              fill={orange}
            />
            {text(300, 310, "Шаг " + a + " · Поворот " + b + "°")}
          </>
        );
      }
      case "recursion": {
        function leaves(n: number, depth: number): number {
          return n < 2 || depth === b
            ? 1
            : leaves(n - 1, depth + 1) + leaves(n - 2, depth + 1);
        }
        const unit = 560 / leaves(a, 0);
        function tree(n: number, l: number, left: number): React.ReactNode {
          const x = left + (unit * leaves(n, l)) / 2,
            y = 26 + 38 * l;
          const split = left + unit * leaves(n - 1, l + 1);
          return (
            <g>
              {n > 1 &&
                l < b &&
                [left, split].map((start, i) => (
                  <g key={i}>
                    {line(x, y, start + (unit * leaves(n - i - 1, l + 1)) / 2, y + 38)}
                    {tree(n - i - 1, l + 1, start)}
                  </g>
                ))}
              {node(x, y, n, Math.min(15, unit * 0.46))}
            </g>
          );
        }
        return tree(a, 0, 20);
      }
      case "subnets":
        return data.map((n, i) => (
          <g key={i}>
            {text(100, 82 + i * 80, ["Адрес", "Маска", "Сеть"][i])}
            {[...n.toString(2).padStart(8, "0")].map((s, j) => (
              <g key={j}>{node(195 + j * 46, 76 + i * 80, s, 20)}</g>
            ))}
            {line(172 + 46 * (b - 24), 45, 172 + 46 * (b - 24), 267, orange)}
          </g>
        ));
      case "encoding":
      case "editor":
        return (
          <>
            {text(
              300,
              95,
              id === "editor" ? "1".repeat(b) + " → 2" : "Символ № " + c,
              25,
            )}
            {text(300, 185, note, Math.min(42, 840 / note.length))}
          </>
        );
      case "probability":
      case "games":
        return data.map((n, i) => {
          const x = 50 + (i % 10) * 55,
            y = 26 + Math.floor(i / 10) * 30;
          return (
            <g key={i}>
              <rect
                x={x - 23}
                y={y - 17}
                width="46"
                height="25"
                rx="5"
                fill={(id === "games" ? n : n <= a) ? violet : orange}
                opacity=".35"
              />
              {text(x, y, id === "games" ? i + (n ? " В" : " П") : n, 14)}
            </g>
          );
        });
      default:
        return data.map((n, i) => {
          const w = 540 / data.length,
            h = (220 * n) / Math.max(...data);
          return (
            <g key={i}>
              <rect
                x={30 + i * w}
                y={270 - h}
                width={w - 4}
                height={h}
                fill={violet}
                rx="3"
              />
              {text(28 + (i + 0.5) * w, 260 - h, round(n), 14)}
              {text(28 + (i + 0.5) * w, 295, i + Number(id === "sequences"), 14)}
            </g>
          );
        });
    }
  }
  return (
    <svg viewBox="0 0 600 320" style={{ width: "100%", maxHeight: 425 }}>
      {draw()}
    </svg>
  );
}
