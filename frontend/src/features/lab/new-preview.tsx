import { useEffect, useRef, useState } from "react";
import { Diagram } from "./diagram";
import { initialValues, limits } from "./engines/experiments";
import type { Extra } from "./extra";
export function NewPreview({ tool }: { tool: Extra }) {
  const ref = useRef<HTMLDivElement>(null);
  const [tick, set] = useState(0);
  useEffect(() => {
    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting)
        timer = window.setInterval(() => {
          if (
            !document.hidden &&
            !matchMedia("(prefers-reduced-motion: reduce)").matches
          )
            set((i) => i + 1);
        }, 1400);
    });
    observer.observe(ref.current!);
    return () => {
      observer.disconnect();
      clearInterval(timer);
    };
  }, []);
  const v = initialValues(tool.id),
    i = v.length - 1,
    [min, max] = limits(tool.id, v)[i];
  v[i] = min + ((v[i] - min + tick) % (max - min + 1));
  return (
    <div ref={ref} className="lab-preview" style={{ padding: 5, display: "flex" }}>
      <Diagram id={tool.id} v={v} />
    </div>
  );
}
