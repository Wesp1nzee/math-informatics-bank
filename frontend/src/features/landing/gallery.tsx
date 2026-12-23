"use client";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const names = ["Трилистник", "Лемниската", "Пятилистник"];

export function Gallery() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [live, setLive] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const device = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    function sync() {
      setLive(
        !reduce.matches &&
          !device.connection?.saveData &&
          (device.deviceMemory ?? 8) > 2 &&
          navigator.hardwareConcurrency > 2,
      );
    }
    sync();
    reduce.addEventListener("change", sync);
    return () => reduce.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const canvas = ref.current;
    if (!live || !canvas || unavailable) return;
    let disposed = false,
      stop: (() => void) | undefined;
    const fail = () => setUnavailable(true);
    if (
      !canvas.getContext("webgl2", {
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      })
    ) {
      fail();
      return;
    }
    canvas.addEventListener("webglcontextlost", fail);
    import("./sculpture")
      .then(({ mountSculpture }) => {
        if (!disposed) stop = mountSculpture(canvas, index);
      })
      .catch(fail);
    return () => {
      disposed = true;
      stop?.();
      canvas.removeEventListener("webglcontextlost", fail);
    };
  }, [index, live, unavailable]);

  return (
    <figure
      data-playing={live && !unavailable}
      className="gallery"
      aria-label="Галерея математических фигур"
    >
      <div className="space">
        <div className="orbit" />
        <div className="float" key={index}>
          <div
            className="poster"
            style={{ backgroundImage: `url(/mimir/knot${index}.webp)` }}
          />
          {live && !unavailable && (
            <canvas ref={ref} aria-label="Перетаскивайте, чтобы вращать фигуру" />
          )}
        </div>
        <i className="orb silver" />
        <i className="orb orange" />
        <i className="orb violet" />
      </div>
      <figcaption>
        <button
          aria-label="Предыдущая фигура"
          onClick={() => setIndex((index + 2) % 3)}
        >
          <ArrowLeft />
        </button>
        <span aria-live="polite">
          <b>0{index + 1}</b> / 03 <strong>{names[index]}</strong>
        </span>
        <button aria-label="Следующая фигура" onClick={() => setIndex((index + 1) % 3)}>
          <ArrowRight />
        </button>
        {!unavailable && (
          <button
            className="motion"
            onClick={() => setLive(!live)}
            aria-label={live ? "Остановить анимацию" : "Включить анимацию"}
          >
            {live ? <Pause /> : <Play />}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
