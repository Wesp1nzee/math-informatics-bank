"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getThemePreference, subscribeTheme } from "@/lib/theme";
import { usePrefersReducedMotion } from "@/lib/utils/use-prefers-reduced-motion";

export function Cube() {
  const ref = useRef<HTMLVideoElement>(null);
  const theme = useSyncExternalStore(subscribeTheme, getThemePreference, () => "light");
  const reducedMotion = usePrefersReducedMotion();
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video || reducedMotion || failed) return;

    let visible = false;
    function syncPlayback() {
      if (!video) return;
      if (!visible || document.hidden || paused) {
        video.pause();
        return;
      }
      video.play().catch((error: DOMException) => {
        if (error.name === "NotAllowedError") setPaused(true);
      });
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.intersectionRatio >= 0.25;
        syncPlayback();
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", syncPlayback);
      video.pause();
    };
  }, [paused, reducedMotion, theme, failed]);

  const animated = !reducedMotion && !failed;
  return (
    <div className="cube">
      <video
        key={animated ? theme : "poster"}
        ref={ref}
        aria-label="Шесть граней игрального кубика и его развёртка"
        width={900}
        height={720}
        muted
        playsInline
        loop
        preload="none"
        poster="/mimir/cube-net.webp"
        src={animated ? `/mimir/cube-${theme}.mp4` : undefined}
        onError={() => setFailed(true)}
      />
      {animated && (
        <button
          type="button"
          className="js-only"
          aria-label={paused ? "Запустить анимацию" : "Приостановить анимацию"}
          onClick={() => setPaused(!paused)}
        >
          {paused ? <Play /> : <Pause />}
        </button>
      )}
    </div>
  );
}
