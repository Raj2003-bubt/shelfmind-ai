"use client";

import { useEffect, useRef, useState } from "react";
import type { AisleScene } from "../../lib/scene/aisle";

/**
 * Fixed full-screen 3D aisle behind the story. Scroll position inside #story
 * moves the camera through the six stages; the shop lights come on once at load.
 */
export function AisleBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let scene: AisleScene | null = null;
    let frame = 0;
    let disposed = false;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const root = document.documentElement;

    const targetProgress = () => {
      const story = document.getElementById("story");
      if (!story) return 0;
      const range = story.offsetHeight - window.innerHeight;
      return range > 0 ? Math.min(1, Math.max(0, (window.scrollY - story.offsetTop) / range)) : 0;
    };

    const fit = () => {
      if (!scene) return;
      scene.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 1.5));
    };

    import("../../lib/scene/aisle")
      .then(({ createAisleScene }) => {
        if (disposed) return;
        try {
          scene = createAisleScene(canvas);
        } catch {
          setFailed(true);
          return;
        }
        fit();
        let shown = targetProgress();
        const start = performance.now();
        const tick = (now: number) => {
          if (!scene) return;
          const target = targetProgress();
          shown = reduceMotion ? target : shown + (target - shown) * 0.08;
          root.style.setProperty("--story", shown.toFixed(4));
          scene.setProgress(shown);
          const since = (now - start) / 1000;
          scene.setLight(reduceMotion ? 1 : Math.min(1, Math.max(0, (since - 0.25) / 1.6)) ** 1.6);
          scene.render(reduceMotion ? 0 : since);
          canvas.dataset.ready = "true";
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      })
      .catch(() => setFailed(true));

    window.addEventListener("resize", fit);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", fit);
      scene?.dispose();
    };
  }, []);

  return (
    <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden">
      {!failed && (
        <canvas
          ref={canvasRef}
          className="h-full w-full opacity-0 transition-opacity duration-1000 data-[ready=true]:opacity-100"
        />
      )}
      {/* Keeps the left-hand text readable over the scene. */}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgb(6_18_14/0.88)_0%,rgb(6_18_14/0.55)_38%,transparent_70%)] max-md:bg-[linear-gradient(0deg,rgb(6_18_14/0.94)_0%,rgb(6_18_14/0.6)_45%,transparent_75%)]" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-night to-transparent" />
    </div>
  );
}
