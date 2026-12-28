import { useEffect, useRef } from "react";
import { createNoise3D } from "simplex-noise";
import { useTheme } from "@/contexts/ThemeContext";

const LOOK = {
  light: { ground: "hsl(45, 22%, 96%)", waves: ["#ff6b35", "#ff8c42", "#f75347", "#ff4500", "#dc143c"], strength: 0.3 },
  dark: { ground: "hsl(240, 5%, 8%)", waves: ["#0ea5e9", "#22d3ee", "#10b981", "#14b8a6", "#06b6d4"], strength: 0.4 },
};
/** Drawn at half size and stretched: it is blurred anyway, and costs four times less. */
const SCALE = 0.5;

/** The moving waves behind the top of the home page. `ground` is the page's background. */
export default function Waves() {
  const { theme } = useTheme();
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const { ground, waves, strength } = LOOK[theme];
    const noise = createNoise3D();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let time = 0;
    let frame = 0;

    const draw = () => {
      const { width, height } = canvas;
      ctx.globalAlpha = strength;
      ctx.fillStyle = ground;
      // Past the edges: the blur would leave a faint frame.
      ctx.fillRect(-40, -40, width + 80, height + 80);
      ctx.lineWidth = 50 * SCALE;
      time += 0.002;
      waves.forEach((colour, i) => {
        ctx.beginPath();
        ctx.strokeStyle = colour;
        for (let x = -40; x <= width + 40; x += 5) ctx.lineTo(x, height / 2 + noise(x / (800 * SCALE), 0.3 * i, time) * 100 * SCALE);
        ctx.stroke();
      });
    };
    const loop = () => {
      draw();
      frame = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const size = new ResizeObserver(() => {
      canvas.width = Math.round(canvas.clientWidth * SCALE);
      canvas.height = Math.round(canvas.clientHeight * SCALE);
      ctx.filter = `blur(${10 * SCALE}px)`;
      ctx.globalAlpha = 1;
      ctx.fillStyle = ground;
      ctx.fillRect(-40, -40, canvas.width + 80, canvas.height + 80);
      for (let i = 0; i < 12; i++) draw();
    });
    size.observe(canvas);
    // Nothing moves once the visitor has scrolled past it.
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) stop();
      else if (!still && !frame) loop();
    });
    seen.observe(canvas);

    return () => {
      stop();
      size.disconnect();
      seen.disconnect();
    };
  }, [theme]);

  return <canvas ref={ref} aria-hidden className="absolute inset-0 size-full" />;
}
