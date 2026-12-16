import { useEffect, useRef } from "react";

// A fixed seed keeps the ridges, trees and reflections anchored while resizing.
function paint(canvas: HTMLCanvasElement, night: boolean) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(2, devicePixelRatio);
  canvas.width = w * scale;
  canvas.height = h * scale;
  const g = canvas.getContext("2d", { alpha: false })!;
  g.scale(scale, scale);
  let seed = 42;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const unit = Math.min(w / 1200, h / 800);
  const sun = w * 0.77,
    top = h * 0.58,
    lake = h * 0.735;
  function gradient(from: number, to: number, colors: string[]) {
    const fill = g.createLinearGradient(0, from, 0, to);
    colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
    return fill;
  }
  g.fillStyle = gradient(
    0,
    lake,
    night
      ? ["#060d29", "#102354", "#274887", "#645caa", "#c385ac"]
      : ["#2756ba", "#497fe0", "#83aeef", "#d7c2ed", "#ffb68b"],
  );
  g.fillRect(0, 0, w, h);
  const glow = g.createRadialGradient(sun, top, 0, sun, top, h * 0.47);
  glow.addColorStop(0, night ? "#b7d0ff88" : "#fff8b7");
  glow.addColorStop(0.25, night ? "#7571c945" : "#ffb196a6");
  glow.addColorStop(1, night ? "#4848a000" : "#ff96ac00");
  g.fillStyle = glow;
  g.fillRect(0, 0, w, lake);
  if (night) {
    g.fillStyle = "white";
    for (let i = 0; i < 290; i++) {
      g.globalAlpha = 0.2 + random() * 0.6;
      g.beginPath();
      g.arc(random() * w, random() * h * 0.48, random() * unit, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }
  // Thin bands of high clouds catch the last light.
  for (const [x, y, length, slope] of [
    [0.25, 0.36, 0.32, 0.24],
    [0.94, 0.37, 0.29, -0.23],
    [0.51, 0.56, 0.19, 0.08],
    [0.91, 0.54, 0.16, -0.08],
  ]) {
    g.fillStyle = night ? "#cca0ff08" : "#ffebf412";
    for (let i = 0; i < 20; i++) {
      const offset = (random() - 0.5) * length;
      g.beginPath();
      g.ellipse(
        w * (x + offset),
        h * (y + offset * slope + random() * 0.037),
        w * length * random() * 0.48,
        h * (0.0006 + random() * 0.004),
        (slope * h) / w,
        0,
        Math.PI * 2,
      );
      g.fill();
    }
  }
  g.fillStyle = night ? "#f2f6ff" : "#fff9e1";
  g.beginPath();
  g.arc(sun, top, (night ? 22 : 33) * unit, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = night ? "#20254b" : "#354881";
  g.lineWidth = 1.5 * unit;
  for (const [a, b, r] of [
    [0.385, 0.526, 8],
    [0.41, 0.504, 5.5],
    [0.435, 0.524, 4],
  ]) {
    const x = w * a,
      y = h * b,
      s = r * unit;
    g.beginPath();
    g.moveTo(x - s, y - s * 0.46);
    g.quadraticCurveTo(x - s * 0.35, y - s * 0.46, x, y);
    g.quadraticCurveTo(x + s * 0.27, y - s * 0.68, x + s, y - s * 0.79);
    g.stroke();
  }

  function pine(x: number, y: number, size: number) {
    g.moveTo(x, y - size);
    for (const dir of [-1, 1]) {
      for (let i = 1; i <= 12; i++) {
        const d = ((dir === -1 ? i : 13 - i) * size) / 12;
        const edge = d * (0.09 + random() * 0.12);
        g.lineTo(x + dir * edge, y - size + d);
        g.lineTo(x + dir * edge * 0.36, y - size + d * (dir === -1 ? 0.93 : 0.84));
      }
      if (dir === -1) g.lineTo(x, y);
    }
    g.closePath();
  }
  function ridge(points: number[], ink: string, mist: string, trees = 0, base = lake) {
    let heights = points.map((y) => h * y);
    for (let rough = h * 0.04; heights.length < 1000; rough *= 0.55) {
      const next = [heights[0]];
      for (let i = 1; i < heights.length; i++) {
        next.push((heights[i - 1] + heights[i]) / 2 + (random() - 0.5) * rough, heights[i]);
      }
      heights = next;
    }
    g.fillStyle = gradient(Math.min(...heights), base, [ink, mist]);
    g.beginPath();
    g.moveTo(0, base);
    const step = w / (heights.length - 1);
    heights.forEach((y, i) => g.lineTo(i * step, Math.min(y, base)));
    g.lineTo(w, base);
    g.fill();
    if (!trees) return;
    g.beginPath();
    for (let i = 0; i < heights.length; i += 2) {
      const y = heights[i];
      if (y >= base) continue;
      const size = Math.min(trees * unit * (0.18 + random() ** 3), (base - y) * 0.7);
      pine(i * step, y + size * 0.2, size);
    }
    g.fill();
  }
  ridge(
    [0.48, 0.56, 0.5, 0.6, 0.57, 0.63, 0.55, 0.6, 0.65, 0.61, 0.66, 0.63, 0.56, 0.59, 0.48],
    night ? "#514688" : "#aa83bb",
    night ? "#a880b8" : "#ffd0ab",
  );
  ridge(
    [0.5, 0.53, 0.59, 0.55, 0.61, 0.58, 0.65, 0.69, 0.64, 0.68, 0.62, 0.6, 0.53],
    night ? "#2d3476" : "#746cb1",
    night ? "#7669a7" : "#efaeab",
  );
  ridge(
    [0.54, 0.46, 0.6, 0.64, 0.62, 0.67, 0.71, 0.72, 0.705, 0.67, 0.59, 0.58],
    night ? "#1b275e" : "#4e5ca1",
    night ? "#51518d" : "#ae8dc5",
    8,
  );
  ridge(
    [0.49, 0.55, 0.6, 0.64, 0.69, 0.71, 0.745, 0.77, 0.75, 0.725, 0.67, 0.65, 0.59],
    night ? "#0f1b49" : "#223d85",
    night ? "#373b75" : "#6563a2",
    18,
  );

  // Mirror the shore, then break its reflection with horizontal ripples.
  g.save();
  g.translate(0, lake * 2);
  g.scale(1, -1);
  const reflected = h - lake;
  g.drawImage(
    canvas,
    0,
    (lake - reflected) * scale,
    canvas.width,
    reflected * scale,
    0,
    lake - reflected,
    w,
    reflected,
  );
  g.restore();
  g.fillStyle = gradient(lake, h, night ? ["#9776df40", "#12265bc9"] : ["#ffa8b426", "#3365bbbf"]);
  g.fillRect(0, lake, w, h - lake);
  for (let i = 0; i < 1900; i++) {
    const depth = random(),
      x = random() * w;
    g.fillStyle = random() > 0.5 ? "#fff3f21c" : "#27356916";
    g.fillRect(x, lake + depth * (h - lake), random() * 48 * unit, (depth + 0.4) * unit);
  }
  g.fillStyle = night ? "#cde2ff77" : "#fff8ce99";
  for (let i = 0; i < 130; i++) {
    const depth = random(),
      length = random() * 36 * unit;
    g.fillRect(
      sun + (random() - 0.5) * (45 + depth * 90) * unit - length / 2,
      lake + depth * (h - lake),
      length,
      unit * (0.5 + depth),
    );
  }
  ridge(
    [0.53, 0.61, 0.65, 0.71, 0.76, 0.79, 0.83, 0.87, 0.88, 0.89, 0.81, 0.8, 0.74, 0.67],
    night ? "#0a1336" : "#152c65",
    night ? "#202954" : "#414888",
    31,
    h * 0.827,
  );
  ridge(
    [0.61, 0.63, 0.7, 0.77, 0.83, 0.89, 0.93, 0.985, 1.05, 1.07, 0.99, 0.92, 0.86, 0.78],
    night ? "#060c28" : "#122751",
    night ? "#050b20" : "#101e42",
    75,
    h,
  );
}

export function Landscape() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const theme = matchMedia("(prefers-color-scheme: dark)");
    const draw = () => paint(canvas, theme.matches);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    theme.addEventListener("change", draw);
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", draw);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
