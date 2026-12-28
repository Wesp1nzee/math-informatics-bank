import { useState, type ReactNode } from "react";
export function Slider({
  name,
  value,
  onChange,
  min = -20,
  max = 20,
  step = 0.1,
  inputLimit,
}: {
  name: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  inputLimit?: number;
}) {
  const lower = inputLimit ? -inputLimit : min,
    upper = inputLimit ?? max;
  const [edit, set] = useState<string>();
  return (
    <label className="lab-slider">
      <span>{name}</span>
      <input
        aria-label={name + " · ползунок"}
        type="range"
        min={Math.min(min, value)}
        max={Math.max(max, value)}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      <input
        type="number"
        aria-label={name}
        min={lower}
        max={upper}
        step="any"
        value={edit ?? value}
        onBlur={() => set(undefined)}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          set(e.target.value);
          if (Number.isFinite(v) && v >= lower && v <= upper) onChange(v);
        }}
      />
    </label>
  );
}
export function Check({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="lab-check">
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
export function Bench({ children, panel }: { children: ReactNode; panel: ReactNode }) {
  return (
    <div className="lab-bench">
      <div className="lab-stage">{children}</div>
      <div className="lab-panel">{panel}</div>
    </div>
  );
}
