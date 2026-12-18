"use client";

import { useEffect, useRef } from "react";

type Variant = "hero" | "band" | "flow";

interface Shape {
  strands: number;
  /** Centre line: y as a fraction of the height at the left and right edges. */
  from: number;
  to: number;
  /** Half-width of the ribbon and wave amplitude, as fractions of the height. */
  width: number;
  wave: number;
  /** Where the colour starts (fades in from transparent) along the width. */
  fadeIn: number;
  alpha: number;
}

const shapes: Record<Variant, Shape> = {
  // Desktop hero: a slim silk band low across the hero — below the copy, behind the
  // buttons, rising behind the product card.
  hero: { strands: 34, from: 1.055, to: 0.325, width: 0.128, wave: 0.061, fadeIn: 0.02, alpha: 0.46 },
  // Behind the marquee on phones/tablets: a symmetric band through open space.
  flow: { strands: 26, from: 0.68, to: 0.38, width: 0.2, wave: 0.09, fadeIn: 0.04, alpha: 0.4 },
  // Inner-page bands: flatter, and faded on the left where the page title sits.
  band: { strands: 20, from: 0.92, to: 0.55, width: 0.2, wave: 0.1, fadeIn: 0.35, alpha: 0.38 },
};

/**
 * A twisting silk ribbon of fine lines, drawn on a canvas behind dark sections.
 *
 * Built for slow phones and small data bundles: no library, ~3 KB of code. It renders a
 * single still frame when the user prefers reduced motion or has Data Saver on; draws a few
 * dozen smooth curves (not thousands of segments) at 30 fps with a capped pixel ratio; times
 * its own frames and thins itself out — or settles on a still frame — on devices that can't
 * keep up; and stops completely while it is off-screen or the tab is hidden.
 */
export function Ribbon({ variant = "hero", className = "" }: { variant?: Variant; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const shape = shapes[variant];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const saveData = Boolean((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
    const still = reduced || saveData;
    const small = window.matchMedia("(max-width: 640px)").matches;
    let strands = small ? Math.round(shape.strands * 0.7) : shape.strands;
    const step = small ? 18 : 14; // px between curve points; quadratic curves keep it smooth
    let ys = new Float32Array(0); // curve points, sized to the canvas width in resize()
    // Render below the screen's resolution: every frame the whole canvas bitmap is handed to
    // the compositor, so its pixel count (not the line count) is the real cost. The strands
    // read as soft silk at this scale.
    let scale = Math.min(window.devicePixelRatio || 1, 1) * (small ? 0.8 : 0.65);

    let width = 0;
    let height = 0;
    let gradient: CanvasGradient | null = null;
    let time = 1.7; // start mid-twist so the first frame already looks composed

    function draw() {
      if (!ctx || !gradient || width === 0) return;
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter"; // overlapping strands glow where the ribbon folds
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1;
      const count = Math.ceil((width + 2 * step) / step) + 1;
      for (let i = 0; i < strands; i++) {
        const s = (i / (strands - 1)) * 2 - 1; // -1 … 1 across the ribbon
        for (let k = 0; k < count; k++) {
          const u = (k * step - step) / width;
          const centre = height * (shape.from + (shape.to - shape.from) * u);
          const wave = Math.sin(u * 5.2 + time * 0.9) * height * shape.wave + Math.sin(u * 2.1 - time * 0.5) * height * shape.wave * 0.6;
          // cos() passing through zero flips the strands over each other: the twist.
          const halfWidth = height * shape.width * Math.cos(u * 3.4 - time * 0.6);
          ys[k] = centre + wave + s * halfWidth + Math.sin(u * 9 + s * 3 + time * 1.3) * 2;
        }
        ctx.globalAlpha = 0.03 + (1 - Math.abs(s)) * shape.alpha;
        ctx.beginPath();
        ctx.moveTo(-step, ys[0]);
        for (let k = 1; k < count - 1; k++) {
          const x = k * step - step;
          ctx.quadraticCurveTo(x, ys[k], x + step / 2, (ys[k] + ys[k + 1]) / 2);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const ratio = scale;
      width = rect.width;
      height = rect.height;
      ys = new Float32Array(Math.ceil((width + 2 * step) / step) + 2);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, "rgba(99, 102, 241, 0)");
      gradient.addColorStop(shape.fadeIn, "rgba(124, 58, 237, 1)");
      gradient.addColorStop(0.5, "rgba(196, 181, 253, 1)");
      gradient.addColorStop(0.78, "rgba(236, 72, 153, 1)");
      gradient.addColorStop(1, "rgba(99, 102, 241, 0)");
      draw();
    }

    let frameId = 0;
    let running = false;
    let onScreen = true;
    let last = 0;
    let sinceDraw = 0;
    let cost = 0; // moving average of draw time (ms)
    let pace = 33; // moving average of time between drawn frames (ms)
    let measured = 0;
    let gaveUp = false;

    function frame(now: number) {
      const dt = Math.min(50, now - last);
      last = now;
      time += dt * 0.00032;
      sinceDraw += dt;
      if (sinceDraw >= 32) {
        // 30 fps is plenty for slow silk motion and halves the work.
        pace = pace * 0.9 + sinceDraw * 0.1;
        sinceDraw = 0;
        const began = performance.now();
        draw();
        cost = cost * 0.9 + (performance.now() - began) * 0.1;
        // Self-tuning on slow devices: first render at a lower resolution, then thin the
        // ribbon, and if even that can't hold ~20 fps, keep a still frame (no stutter).
        if (++measured > 30 && (pace > 50 || cost > 8)) {
          measured = 0;
          pace = 33;
          cost = 0;
          if (scale > 0.45) {
            scale *= 0.7;
            resize();
          } else if (strands > 12) {
            strands = Math.max(12, Math.round(strands * 0.6));
          } else {
            gaveUp = true;
            return stop();
          }
        }
      }
      frameId = requestAnimationFrame(frame);
    }
    function start() {
      if (running || still || gaveUp || !onScreen || document.hidden) return;
      running = true;
      last = performance.now();
      frameId = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(frameId);
    }

    resize();
    const sizeObserver = new ResizeObserver(resize);
    sizeObserver.observe(canvas);
    const viewObserver = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) start();
      else stop();
    });
    viewObserver.observe(canvas);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      stop();
      sizeObserver.disconnect();
      viewObserver.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [variant]);

  // Canvas is a replaced element: it needs an explicit height (inset-0 alone won't stretch it).
  const sizing = /(^|\s)h-/.test(className) ? "w-full" : "h-full w-full";
  return <canvas ref={ref} aria-hidden className={`ribbon-in pointer-events-none absolute will-change-transform ${sizing} ${className}`} />;
}
