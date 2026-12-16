import { useEffect, useRef } from "react";

// Draw only on mount and resize. A fixed seed keeps the ridges in place.
export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    function draw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(2, devicePixelRatio);
      canvas.width = w * scale;
      canvas.height = h * scale;
      const g = canvas.getContext("2d")!;
      g.scale(scale, scale);
      let seed = 42;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const unit = Math.min(w / 1000, h / 400);
      g.fillStyle = "#e88a67";
      g.beginPath();
      g.arc(w * 0.72, h * 0.32, 45 * unit, 0, 2 * Math.PI);
      g.fill();
      g.strokeStyle = "#47665e";
      g.lineWidth = 1.4 * unit;
      for (const [a, b, r] of [
        [0.236, 0.32, 9],
        [0.274, 0.27, 6],
        [0.305, 0.31, 4.5],
      ]) {
        const x = w * a,
          y = h * b,
          s = r * unit;
        g.beginPath();
        g.moveTo(x - s, y - s * 0.5);
        g.quadraticCurveTo(x - s * 0.3, y - s * 0.45, x, y);
        g.quadraticCurveTo(x + s * 0.25, y - s * 0.75, x + s, y - s * 0.86);
        g.stroke();
      }
      function ridge(points: number[], ink: string, fog: string, trees = 0) {
        const heights = points.map((y) => y * h);
        function subdivide(values: number[], rough: number): number[] {
          if (values.length >= 1000) return values;
          const next = [values[0]];
          for (let i = 1; i < values.length; i++)
            next.push((values[i - 1] + values[i]) / 2 + (random() - 0.5) * rough, values[i]);
          return subdivide(next, rough * 0.57);
        }
        const line = subdivide(heights, h * 0.095);
        const wash = g.createLinearGradient(0, Math.min(...line), 0, h);
        wash.addColorStop(0, ink);
        wash.addColorStop(0.85, fog);
        g.fillStyle = wash;
        g.beginPath();
        g.moveTo(0, h);
        line.forEach((y, i) => g.lineTo((w * i) / (line.length - 1), y));
        g.lineTo(w, h);
        g.fill();
        if (!trees) return;
        g.beginPath();
        for (let i = 0; i < line.length; i += 2) {
          const x = (w * i) / (line.length - 1),
            base = line[i] + 5;
          const size = trees * unit * (0.15 + random() ** 3);
          g.moveTo(x, base - size);
          for (let j = 1; j <= 8; j++) {
            const d = (size * j) / 8;
            g.lineTo(x + d * (0.09 + random() * 0.13), base - size + d);
            g.lineTo(x + d * 0.04, base - size + d * 0.92);
          }
          g.lineTo(x, base);
          for (let j = 8; j >= 1; j--) {
            const d = (size * j) / 8;
            g.lineTo(x - d * (0.09 + random() * 0.13), base - size + d);
            g.lineTo(x - d * 0.04, base - size + d * 0.75);
          }
        }
        g.fill();
      }
      ridge(
        [0.22, 0.34, 0.46, 0.39, 0.32, 0.44, 0.5, 0.35, 0.42, 0.29, 0.19],
        "#bfd1c4",
        "#f8f6ee",
      );
      ridge(
        [0.31, 0.43, 0.54, 0.56, 0.49, 0.56, 0.42, 0.51, 0.46, 0.36, 0.32],
        "#96b6ab",
        "#f7f6ef",
      );
      ridge(
        [0.41, 0.47, 0.55, 0.62, 0.7, 0.65, 0.59, 0.63, 0.54, 0.45, 0.39],
        "#6f988c",
        "#e9efe7",
        12,
      );
      ridge(
        [0.57, 0.62, 0.73, 0.79, 0.84, 0.76, 0.75, 0.66, 0.58, 0.53, 0.46],
        "#47776d",
        "#bad0c4",
        22,
      );
      ridge(
        [0.57, 0.68, 0.79, 0.8, 0.89, 0.93, 1.04, 1.1, 1.1, 1.1, 1.1],
        "#315e55",
        "#81a096",
        42,
      );
      ridge(
        [1.15, 1.1, 1.1, 1.03, 0.96, 0.91, 0.85, 0.8, 0.7, 0.66, 0.59],
        "#244e45",
        "#50776c",
        52,
      );
      ridge([0.75, 0.81, 0.93, 0.97, 1.05, 1.2, 1.2, 1.2, 1.2, 1.2, 1.2], "#193f39", "#254c44", 72);
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
