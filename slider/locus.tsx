import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";

export const meta = {
  title: "Locus",
  tags: ["drosophila", "polytene", "chromatin"],
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  gesture: "drag",
  duration: 6400,
  caption:
    "A stylized puff follows the cursor over illustrative bands in false color to select the nearest marked gene.",
  keys: {
    ArrowRight: "increase",
    ArrowLeft: "decrease",
    Home: "first",
    End: "last",
  },
};
export const scene = { width: 458, height: 300 };
export const demo = [
  ["move", 0.528, 0.48],
  ["down"],
  ["move", 0.242, 0.48, 700],
  ["wait", 420],
  ["move", 0.684, 0.48, 1500],
  ["move", 0.6, 0.48, 360],
  ["up"],
  ["wait", 600],
  ["key", "ArrowRight"],
  ["wait", 620],
  ["key", "Home"],
  ["wait", 740],
];
export const params = {
  gene: {
    value: "Sgs3",
    options: ["Eip63F-1", "Hsp27", "Sgs3", "Eig71Ea", "Eip74EF"],
  },
  spread: { value: 1, min: 0.6, max: 1.1, step: 0.05 },
  wake: { value: 1, min: 0, max: 1.5, step: 0.1 },
  tint: { color: "#ff743e" },
};

/** One marked gene. Its bounds are inclusive, and describe the gene, not the puff. */
export type Gene = {
  symbol: string;
  /** The name above the puff. */
  site: string;
  context: string;
  start: number;
  end: number;
  /** NCBI Gene. */
  id?: number;
};

// NCBI Gene, D. melanogaster Release 6, NT_037436.4: one gene per documented salivary gland puff.
// The puffs: PubMed 7671827, 8064852, 2431935, 8568884 and 2107982, in the same order.
const PUFFS: Gene[] = [
  {
    symbol: "Eip63F-1",
    site: "63F",
    context: "Early puff",
    start: 3909973,
    end: 3935617,
    id: 47878,
  },
  {
    symbol: "Hsp27",
    site: "67B",
    context: "Heat shock puff",
    start: 9384063,
    end: 9385694,
    id: 39078,
  },
  {
    symbol: "Sgs3",
    site: "68C",
    context: "Intermolt puff",
    start: 11512221,
    end: 11513402,
    id: 39288,
  },
  {
    symbol: "Eig71Ea",
    site: "71E",
    context: "Late puff",
    start: 15649126,
    end: 15649661,
    id: 39700,
  },
  {
    symbol: "Eip74EF",
    site: "74EF",
    context: "Early puff",
    start: 17558672,
    end: 17619325,
    id: 39962,
  },
];
type Props = {
  /** Your own genes on one chromosome, from left to right. */
  genes?: Gene[];
  species?: string;
  chromosome?: string;
  assembly?: string;
  /** The symbol of the gene it starts on. */
  gene?: string;
  /** How far the puff opens. */
  spread?: number;
  /** How much the fibers stir behind the hand. */
  wake?: number;
  tint?: string;
  onChange?: (gene: Gene) => void;
};
const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(x, hi));
const sin = Math.sin;
const strands = Array.from({ length: 55 }, (_, i) => {
  const h = i / 27 - 1;
  return {
    h,
    phase: i * 31.915 + 1.8 * sin(i * 7.4),
    depth: Math.cos(i * 13.4),
    weight: 0.94 + 0.32 * (0.5 + 0.5 * sin(i * 91)),
  };
});
const HEIGHT = 152;
// Drawn at six samples per CSS pixel, then reduced to the density of the screen.
const DETAIL = 6;
// Leave space for the two outer labels and the spread of the fibers.
const edge = 38;
function bundle(width: number) {
  const n = width + 1;
  const base = Array.from({ length: n }, (_, i) => {
    const x = i;
    return {
      x,
      mid: middle(x),
      thick: radius(x),
    };
  });
  return strands.map(({ h, phase, depth, weight }) => ({
    h,
    depth,
    weight,
    points: base.map(({ x, mid, thick }) => {
      const thread =
        sin(phase + x * 0.105) * 0.23 + sin(phase * 17 + x * 0.22) * 0.07;
      return {
        y: mid + thick * h + thread,
        arch:
          h * 33 +
          Math.min(1, (1 - Math.abs(h)) * 7) *
            (1.8 * sin(phase + x * 0.062) +
              0.73 * sin(x * 0.102 + phase * 13) +
              thread),
      };
    }),
  }));
}
/** The center and half thickness of the compact bundle. */
const middle = (x: number) =>
  sin(x * 0.072) * 0.93 + sin(x * 0.145 + 0.6) * 0.46;
const radius = (x: number) =>
  12 + sin(x * 0.172) * 0.8 + sin(x * 0.059) * 0.93 + sin(x * 0.38) * 0.33;

// What the bands need of a height in the bundle, -1 to 1, tabulated once.
const LEVELS = 1024;
const level = (f: (t: number) => number) =>
  Float32Array.from({ length: LEVELS + 1 }, (_, i) => f((2 * i) / LEVELS - 1));
const SIN1 = level((t) => sin(t * 0.9)),
  COS1 = level((t) => Math.cos(t * 0.9)),
  SIN4 = level((t) => sin(t * 4)),
  COS4 = level((t) => Math.cos(t * 4)),
  SQUARE = level((t) => t * t),
  SHADE = level(
    (t) => -0.29 * t * t - 0.135 * t + 0.125 * Math.exp(-((t + 0.36) ** 2) * 9),
  );

/** The stained bands of the whole track, painted once per width, color and theme. */
function stain(width: number, rgb: number[], light: boolean) {
  const canvas = document.createElement("canvas");
  const w = (canvas.width = width * DETAIL),
    h = (canvas.height = HEIGHT * DETAIL);
  const ctx = canvas.getContext("2d")!;
  const image = ctx.createImageData(w, h);
  const pixels = new Uint32Array(image.data.buffer);
  const pitch = Math.max(1, (width - 2 * edge) / 80);
  // Each band has its own strength and width.
  const before = Math.ceil(edge / pitch) + 2;
  const strengths = Float32Array.from({ length: 81 + 2 * before }, (_, i) => {
    const band = i - before;
    return 0.5 + 0.5 * sin(band * 17.73 + sin(band * 1.73) * 2);
  });
  const reaches = strengths.map(
    (strength, i) => 0.31 + 0.19 * strength + 0.07 * sin((i - before) * 4.12),
  );
  const soft = 1 / (0.15 + 0.3 / pitch);
  // Nothing of the compact bundle is further than 16 px from the axis.
  const top = (HEIGHT / 2 - 16) * DETAIL,
    bottom = (HEIGHT / 2 + 16) * DETAIL;
  for (let col = 0; col < w; col++) {
    const x = (col + 0.5) / DETAIL;
    const axis = HEIGHT / 2 + middle(x),
      scale = 1 / radius(x);
    const sin1 = 0.38 * sin(x * 0.12),
      cos1 = 0.38 * Math.cos(x * 0.12),
      sin4 = 0.18 * sin(x * 0.17),
      cos4 = 0.18 * Math.cos(x * 0.17),
      bow = 0.42 * sin(x * 0.046);
    const base = -0.19 + 0.1 * sin(x * 0.14) - (light ? 0.15 : 0);
    for (let y = top; y < bottom; y++) {
      const t = clamp(((y + 0.5) / DETAIL - axis) * scale, -1, 1);
      const k = ((t + 1) * (LEVELS / 2) + 0.5) | 0;
      const at =
        (x -
          edge +
          sin1 * COS1[k] +
          cos1 * SIN1[k] +
          bow * SQUARE[k] +
          sin4 * COS4[k] +
          cos4 * SIN4[k]) /
        pitch;
      const band = Math.round(at);
      const q = clamp(
        (reaches[band + before] - Math.abs(at - band)) * soft,
        0,
        1,
      );
      const ridge = q * q * (3 - 2 * q);
      const tone = clamp(
        base + ridge * (0.75 * strengths[band + before] - 0.07) + SHADE[k],
        -0.65,
        0.77,
      );
      pixels[y * w + col] =
        (221 << 24) |
        (shift(rgb[2], tone) << 16) |
        (shift(rgb[1], tone) << 8) |
        shift(rgb[0], tone);
    }
  }
  // The fibers that open past it keep the tone of its edge.
  const first = pixels.slice(top * w, (top + 1) * w),
    last = pixels.slice((bottom - 1) * w, bottom * w);
  for (let y = 0; y < top; y++) pixels.set(first, y * w);
  for (let y = bottom; y < h; y++) pixels.set(last, y * w);
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A color channel, darker below 0 and lighter above. */
const shift = (c: number, tone: number) =>
  Math.round(c + tone * (tone < 0 ? c : 255 - c));

/** Any CSS color as red, green and blue. */
function channels(color: string) {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

/** Writes a text to the clipboard, also in a frame that has no access to it. */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    return done;
  }
}

type Position = {
  at: number;
  down: boolean;
  pointer: number | null;
  /** Where a finger landed. It may be about to scroll the page: it acts once it lifts or goes sideways. */
  touched: number | null;
};
export default function Locus({
  genes = PUFFS,
  species = "D. melanogaster",
  chromosome = "chr3L",
  assembly = "dm6",
  gene = "Sgs3",
  spread = 1,
  wake = 1,
  tint = "#ff743e",
  onChange,
}: Props) {
  const count = genes.length;
  const centers = genes.map((g) => (g.start + g.end) / 2);
  const span = centers[count - 1] - centers[0] || 1;
  const stops = centers.map((c) => (c - centers[0]) / span);
  const initial = Math.max(
    0,
    genes.findIndex((g) => g.symbol === gene),
  );
  const [selection, setSelection] = useState(initial);
  const selected = genes[selection] ?? genes[0];
  const value = selection + 1;
  const name = selected.site;
  const arm = chromosome.replace(/^chr/, "");
  const region = chromosome + ":" + selected.start + "-" + selected.end;
  const [copy, setCopy] = useState<"idle" | "done" | "manual">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempt = useRef(0);
  useLayoutEffect(
    () => () => {
      attempt.current++;
      clearTimeout(timer.current);
    },
    [],
  );
  async function copyRegion() {
    const token = ++attempt.current;
    clearTimeout(timer.current);
    const done = await copyText(region);
    if (attempt.current !== token) return;
    setCopy(done ? "done" : "manual");
    if (done) timer.current = setTimeout(() => setCopy("idle"), 1400);
  }
  const track = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const readout = useRef<HTMLDivElement>(null);
  const pos = useRef<Position>({
    at: stops[selection],
    down: false,
    pointer: null,
    touched: null,
  });
  // Read while drawing, so a change of either costs no new texture.
  const look = useRef({ spread, wake });
  look.current = { spread, wake };
  const paint = useRef(() => {});
  const redraw = useRef(() => {});
  const current = useRef(selection);
  const aim = useRef(stops[selection]);
  useLayoutEffect(() => {
    const box = track.current!,
      display = canvas.current!,
      surface = document.createElement("canvas"),
      label = readout.current!;
    const ctx = surface.getContext("2d")!;
    const output = display.getContext("2d")!;
    const half = document.createElement("canvas");
    const reduced = half.getContext("2d")!;
    function present() {
      const density = Math.min(
        6,
        Math.max(2, Math.ceil(window.devicePixelRatio || 1)),
      );
      if (
        display.width !== width * density ||
        display.height !== HEIGHT * density
      ) {
        display.width = width * density;
        display.height = HEIGHT * density;
      }
      // Reduce in stages so thin highlights survive the final resampling.
      output.clearRect(0, 0, display.width, display.height);
      if (density >= 3) {
        output.drawImage(surface, 0, 0, display.width, display.height);
        return;
      }
      reduced.clearRect(0, 0, half.width, half.height);
      reduced.drawImage(surface, 0, 0, half.width, half.height);
      output.imageSmoothingQuality = "high";
      output.drawImage(half, 0, 0, display.width, display.height);
    }
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let width = 0,
      frame = 0,
      last = 0,
      lift = 0,
      velocity = 0;
    let fibers: ReturnType<typeof bundle> = [];
    let energy = new Float32Array(0);
    let flare = new Float32Array(0);
    let brushed = new Float32Array(0);
    let focus = new Float32Array(0);
    let prev = 0,
      previousTime = 0;
    let pattern: HTMLCanvasElement | undefined;
    const overlay = document.createElement("canvas");
    const mask = overlay.getContext("2d")!;
    let threads: CanvasGradient[] = [];
    /** Each strand keeps its own light along the entire chromosome. */
    function shine(rgb: number[], light: boolean) {
      return fibers.map(({ h, depth }, i) => {
        const g = ctx.createLinearGradient(0, 0, width, 0);
        const base = 0.015 + depth * 0.48 - h * 0.12 - (light ? 0.18 : 0);
        for (let j = 0; j <= 24; j++) {
          const wave =
            0.15 * sin(i * 1.63 + j * 0.94) + 0.085 * sin(j * 1.6 + i);
          const tone = clamp(base + wave, -0.64, 0.82);
          g.addColorStop(
            j / 24,
            `rgb(${rgb.map((c) => shift(c, tone)).join(" ")})`,
          );
        }
        return g;
      });
    }
    let isLight = false;

    function resize() {
      if (width === box.clientWidth && width) {
        present();
        return;
      }
      width = box.clientWidth;
      if (!width) return;
      half.width = width * 3;
      half.height = HEIGHT * 3;
      surface.width = Math.round(width * DETAIL);
      surface.height = Math.round(HEIGHT * DETAIL);
      ctx.setTransform(
        surface.width / width,
        0,
        0,
        surface.height / HEIGHT,
        0,
        0,
      );
      fibers = bundle(width);
      pattern = undefined;
      energy = new Float32Array(width + 1);
      flare = new Float32Array(width + 1);
      brushed = new Float32Array(width + 1);
      focus = new Float32Array(width + 1);
      prev = pos.current.at * (width - 2 * edge) + edge;
      draw();
    }
    function draw() {
      if (!width) return;
      const x = edge + pos.current.at * (width - edge * 2);
      const { spread, wake } = look.current;
      const opening = spread * (0.64 + 0.54 * lift);
      label.style.left = (100 * x) / width + "%";
      // Keep the tip inside the track while the fibers expand.
      label.style.top = 39 - 25 * opening + "px";
      const style = getComputedStyle(box);
      const light =
        style.colorScheme === "light" ||
        (style.colorScheme !== "dark" &&
          parseInt(style.color.slice(4), 10) < 128);
      if (!pattern || isLight !== light) {
        isLight = light;
        const rgb = channels(tint);
        pattern = stain(width, rgb, light);
        threads = shine(rgb, light);
        overlay.width = pattern.width;
        overlay.height = pattern.height;
      }
      ctx.clearRect(0, 0, width, HEIGHT);
      // Spread the impulse across adjacent fibers, including both sides of the pointer.
      for (let j = 0; j <= width; j++) {
        let sum = 0;
        for (let d = -14; d <= 14; d++)
          sum += (15 - Math.abs(d)) * (energy[j + d] || 0);
        brushed[j] = sum / 225;
      }
      for (let j = 0; j <= width; j++) {
        const u = (j - x) / edge;
        const local = Math.max(0, 1 - u * u) ** 2.45;
        focus[j] = local;
        const end = clamp(Math.min(j, width - j) / 15, 0, 1);
        flare[j] =
          local * opening + brushed[j] * wake * 0.28 * (1 - local) * end;
      }
      // Color from deeper copies is visible through the gaps between strands.
      ctx.beginPath();
      for (const side of [-1, 1]) {
        for (let d = -edge; d <= edge; d++) {
          const j = Math.round(x) + side * d;
          if (j < 0 || j > width) continue;
          ctx.lineTo(j, 76 + side * (10 + flare[j] * 32));
        }
      }
      ctx.fillStyle = tint;
      ctx.globalAlpha = light ? 0.19 : 0.3;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineJoin = "round";
      for (let i = 0; i < fibers.length; i++) {
        const { points, weight, h } = fibers[i];
        ctx.beginPath();
        for (let j = 0; j <= width; j++) {
          const p = points[j];
          ctx.lineTo(
            j,
            76 + p.y + (12 * h - p.y) * focus[j] + p.arch * flare[j],
          );
        }
        ctx.lineWidth = weight * 1.43;
        ctx.strokeStyle = threads[i];
        ctx.stroke();
        ctx.globalAlpha = light ? 0.11 : 0.18;
        ctx.lineWidth = weight * 0.54;
        ctx.strokeStyle = light ? "#170d08" : "#fff3de";
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Mask the opening in one pass so the band edges move subpixel by subpixel.
      mask.globalCompositeOperation = "copy";
      mask.drawImage(pattern, 0, 0);
      mask.globalCompositeOperation = "destination-out";
      const falloff = mask.createLinearGradient(
        (x - edge) * DETAIL,
        0,
        (x + edge) * DETAIL,
        0,
      );
      for (let j = 0; j <= 16; j++) {
        const t = j / 16;
        const alpha = 1 - t * t * (3 - 2 * t);
        const offset = (9 + t * (edge - 9)) / (2 * edge);
        const color = "rgba(0,0,0," + alpha + ")";
        falloff.addColorStop(0.5 - offset, color);
        falloff.addColorStop(0.5 + offset, color);
      }
      mask.fillStyle = falloff;
      mask.fillRect((x - edge) * DETAIL, 0, 2 * edge * DETAIL, overlay.height);
      ctx.globalCompositeOperation = "source-atop";
      ctx.drawImage(overlay, 0, 0, width, HEIGHT);
      ctx.globalCompositeOperation = "source-over";
      present();
    }
    function run(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      const target = Number(pos.current.down);
      for (let t = 0; t < dt; t += 0.005) {
        const h = Math.min(0.005, dt - t);
        velocity += ((target - lift) * 560 - velocity * 40) * h;
        lift += velocity * h;
      }
      let moving = Math.abs(lift - target) + Math.abs(velocity) > 0.002;
      if (!moving || motion.matches) {
        lift = motion.matches ? 0 : target;
        velocity = 0;
        moving = false;
      }
      const decay = Math.exp(-dt * 7.8);
      for (let j = 0; j <= width; j++) {
        const a = energy[j] * decay;
        if (motion.matches || a < 0.002) energy[j] = 0;
        else {
          energy[j] = a;
          moving = true;
        }
      }
      const distance = aim.current - pos.current.at;
      if (motion.matches || Math.abs(distance) < 0.00015)
        pos.current.at = aim.current;
      else {
        pos.current.at += distance * (1 - Math.exp(-dt / 0.041));
        moving = true;
      }
      draw();
      frame = moving ? requestAnimationFrame(run) : 0;
    }
    paint.current = () => {
      const x = edge + pos.current.at * (width - 2 * edge);
      const now = performance.now(),
        elapsed = Math.max(8, now - previousTime);
      const push = 1 - Math.exp((-Math.abs(x - prev) * 1.25) / elapsed);
      if (
        !motion.matches &&
        pos.current.down &&
        look.current.wake &&
        elapsed < 100 &&
        x !== prev
      ) {
        for (let j = Math.floor(Math.min(prev, x)); j <= Math.max(prev, x); j++)
          energy[j] = Math.max(energy[j], push);
      }
      prev = x;
      previousTime = now;
      if (!frame) {
        last = now;
        frame = requestAnimationFrame(run);
      }
    };
    redraw.current = draw;
    const observer = new ResizeObserver(resize);
    observer.observe(box);
    window.addEventListener("resize", resize);
    const theme = new MutationObserver(() => paint.current());
    for (
      let ancestor: HTMLElement | null = box.parentElement;
      ancestor;
      ancestor = ancestor.parentElement
    )
      theme.observe(ancestor, {
        attributes: true,
        attributeFilter: ["style", "class", "data-theme"],
      });
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", draw);
    motion.addEventListener("change", paint.current);
    resize();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      theme.disconnect();
      scheme.removeEventListener("change", draw);
      motion.removeEventListener("change", paint.current);
      cancelAnimationFrame(frame);
    };
  }, [tint]);
  useLayoutEffect(() => redraw.current(), [spread, wake]);
  useLayoutEffect(() => {
    current.current = initial;
    pos.current.at = aim.current = stops[initial];
    redraw.current();
    setSelection(initial);
    setCopy("idle");
    attempt.current++;
    paint.current();
  }, [initial, stops.join()]);
  function choose(index: number) {
    aim.current = stops[index];
    paint.current();
    if (index === current.current) return;
    attempt.current++;
    clearTimeout(timer.current);
    setCopy("idle");
    current.current = index;
    setSelection(index);
    onChange?.(genes[index]);
  }
  function select(fraction: number, snap: boolean) {
    const at = clamp(fraction, 0, 1);
    const nearest = stops.reduce(
      (best, p, i) =>
        Math.abs(p - at) < Math.abs(stops[best] - at) ? i : best,
      0,
    );
    if (!snap) pos.current.at = at;
    choose(nearest);
    if (!snap) aim.current = at;
  }
  function pointer(x: number, snap = false) {
    const el = track.current!,
      rect = el.getBoundingClientRect();
    select(
      (((x - rect.left) * el.clientWidth) / rect.width - edge) /
        (el.clientWidth - edge * 2),
      snap,
    );
  }
  function release() {
    pos.current.down = false;
    pos.current.pointer = pos.current.touched = null;
    choose(current.current);
  }
  return (
    <div className="loc-root">
      <style>{`
 .loc-root{width:100%;height:100%;display:grid;place-items:center;container-type:size;font-family:Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
 .loc-card{--muted:color-mix(in srgb,currentColor 63%,transparent);width:min(344px,96cqw);box-sizing:border-box;border-radius:20px;padding:16px;background:light-dark(#fff,#262626);color:light-dark(#17181a,#fff);font-size:14px;line-height:18px;letter-spacing:-0.01em;}
 .loc-head,.loc-info{display:flex;align-items:center;justify-content:space-between}
 .loc-head{font-size:16px;font-weight:500;line-height:20px}
 .loc-head span,.loc-stage,.loc-region{font-size:13px;font-weight:400;color:var(--muted)}
 .loc-track{position:relative;width:100%;height:166px;touch-action:pan-y;cursor:ew-resize;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
 .loc-track:focus-visible{outline:2px solid currentColor;outline-offset:0px;border-radius:12px}
 .loc-track canvas{position:absolute;left:0;top:20px;width:100%;height:152px;pointer-events:none}
 .loc-label{position:absolute;top:0;width:76px;margin-left:-38px;text-align:center;font-size:18px;line-height:20px;letter-spacing:-0.02em;font-weight:500;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .loc-axis{position:absolute;bottom:2px;left:38px;right:38px;height:12px;display:flex;align-items:center;pointer-events:none}
 .loc-axis:before{content:"";position:absolute;left:0;right:0;height:1px;background:currentColor;opacity:.16}
 .loc-axis span{position:absolute;font-size:12px;color:var(--muted)}
 .loc-axis span:first-child{left:-37px}.loc-axis span:last-child{right:-37px}
 .loc-axis i{position:absolute;top:1px;margin-left:-5px;width:10px;height:10px;border-radius:50%;background:light-dark(#79797a,#a4a4a4);transform:scale(.8);transform-origin:center;will-change:transform;transition:transform 160ms cubic-bezier(.22,1,.36,1),background-color 160ms ease-out}
 .loc-axis i[data-active=true]{transform:scale(1);background:var(--accent)}
 @media(prefers-reduced-motion:reduce){.loc-axis i{transition:none}}
 .loc-info{margin-top:12px;height:38px;font-weight:500;}
 .loc-stage{margin-left:8px;font-style:italic}
 .loc-region{font-variant-numeric:tabular-nums;letter-spacing:0;line-height:18px;display:block;margin-top:2px}
 .loc-copy{border:none;background:color-mix(in srgb,currentColor 7%,transparent);width:34px;height:34px;display:grid;place-items:center;border-radius:50%;color:inherit;cursor:pointer;padding:0}
 .loc-copy:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
 .loc-copy:active{scale:.96}.loc-copy:focus-visible{outline:2px solid currentColor;outline-offset:2px}
 .loc-info input{background:transparent;color:inherit;border:0;padding:0;font:inherit;width:100%}
 @container (max-height: 284px) {
 .loc-card{padding:9px 16px}
 .loc-info{margin-top:5px}
 }
 .loc-label svg{display:block;margin:4px auto 0}
 `}</style>
      <div className="loc-card" style={{ "--accent": tint } as CSSProperties}>
        <div className="loc-head">
          {species}
          <span>{`${arm} (Mb), ${assembly}`}</span>
        </div>
        <div
          ref={track}
          className="loc-track"
          role="slider"
          aria-label={`${species} polytene puff site, ${arm}`}
          aria-valuenow={value}
          aria-valuetext={
            name +
            ", " +
            selected.symbol +
            ", " +
            selected.context +
            ", " +
            region
          }
          aria-valuemin={1}
          aria-valuemax={count}
          tabIndex={0}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary || pos.current.pointer !== null)
              return;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              return;
            }
            pos.current.pointer = e.pointerId;
            if (e.pointerType === "touch") {
              pos.current.touched = e.clientX;
              return;
            }
            pos.current.down = true;
            pointer(e.clientX);
          }}
          onPointerMove={(e) => {
            const { touched } = pos.current;
            if (e.pointerId !== pos.current.pointer) return;
            if (touched !== null && Math.abs(e.clientX - touched) < 8) return;
            pos.current.touched = null;
            pos.current.down = true;
            pointer(e.clientX);
          }}
          onPointerUp={(e) => {
            if (e.pointerId === pos.current.pointer) {
              pointer(e.clientX, true);
              release();
            }
          }}
          onLostPointerCapture={(e) => {
            if (e.pointerId === pos.current.pointer) release();
          }}
          onPointerCancel={(e) => {
            if (e.pointerId === pos.current.pointer) release();
          }}
          onKeyDown={(e) => {
            if (pos.current.down) return;
            const next: Record<string, number> = {
              ArrowLeft: value - 1,
              ArrowDown: value - 1,
              ArrowRight: value + 1,
              ArrowUp: value + 1,
              Home: 1,
              End: count,
              PageUp: count,
              PageDown: 1,
            };
            if (Object.hasOwn(next, e.key)) {
              e.preventDefault();
              const index = clamp(next[e.key] - 1, 0, count - 1);
              pos.current.at = stops[index];
              choose(index);
              redraw.current();
            }
          }}
        >
          <canvas ref={canvas} aria-hidden="true" />
          <div ref={readout} className="loc-label" aria-hidden="true">
            {name}
            <svg width="8" height="5" viewBox="0 0 8 5">
              <path
                d="M.8 0H7.2Q8 0 7.5 .8L4.55 4.5Q4 5.2 3.45 4.5L.5 .8Q0 0 .8 0"
                fill="currentColor"
              />
            </svg>
          </div>
          <div className="loc-axis" aria-hidden="true">
            <span>{(centers[0] / 1e6).toFixed(1)}</span>
            {genes.map((g, i) => (
              <i
                key={g.symbol}
                data-active={selection === i}
                style={{
                  left: stops[i] * 100 + "%",
                }}
              />
            ))}
            <span>{(centers[count - 1] / 1e6).toFixed(1)}</span>
          </div>
        </div>
        <div className="loc-info">
          <div>
            <div>
              {selected.symbol}
              <span className="loc-stage" title="Documented puff context">
                {selected.context}
              </span>
            </div>
            <div className="loc-region">
              {copy === "manual" ? (
                <input
                  aria-label="Copy coordinates manually"
                  ref={(el) => {
                    el?.select();
                  }}
                  value={region}
                  readOnly
                />
              ) : (
                region
              )}
            </div>
          </div>
          <button
            type="button"
            className="loc-copy"
            title={
              copy === "done"
                ? "Copied"
                : "Copy " + selected.symbol + " coordinates"
            }
            aria-label={
              copy === "done"
                ? "Copied"
                : "Copy " + selected.symbol + " coordinates"
            }
            onClick={copyRegion}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {copy === "done" ? (
                <path d="m5 12 4 4 10-10" />
              ) : (
                <>
                  <rect x="8" y="8" width="13" height="13" rx="3" />
                  <path d="M5 16a2 2 0 0 1-2-2V6a3 3 0 0 1 3-3h8a2 2 0 0 1 2 2" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
