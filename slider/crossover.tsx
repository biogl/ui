import { useEffect, useMemo, useLayoutEffect, useRef, useState } from "react";

export const scene = { width: 458, height: 394 };
export const demo = [
  ["move", 0.57, 0.5, 430],
  ["down"],
  ["move", 0.32, 0.52, 680],
  ["move", 0.7, 0.47, 810],
  ["move", 0.39, 0.5, 510],
  ["up"],
  ["wait", 380],
  ["click", 0.59, 0.75],
  ["wait", 520],
  ["move", 0.64, 0.46, 460],
  ["wait", 480],
  ["move", 0.6, 0.58, 450],
  ["wait", 400],
  ["move", 0.39, 0.28, 290],
  ["down"],
  ["move", 0.57, 0.28, 560],
  ["up"],
  ["click", 0.41, 0.75],
  ["wait", 620],
];
export const meta = {
  title: "Crossover",
  gesture: "drag",
  tags: ["meiosis", "recombination", "chromatids"],
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 8400,
  caption:
    "A reciprocal crossover scenario, not a frequency, in a fictional arm, with schematic layout, colors, texture and motion.",
  keys: {
    ArrowRight: "next megabase",
    ArrowLeft: "previous megabase",
    Home: "first site",
    End: "last site",
    Enter: "switch view",
    ArrowDown: "inspect next product",
    ArrowUp: "inspect previous product",
    Escape: "clear inspection",
  },
};
export const params = {
  breakpointMb: { value: 12, min: 1, max: 19, step: 1 },
  view: { value: "exchange", options: ["exchange", "products"] },
  stain: { value: "coral", options: ["coral", "amber", "mint"] },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
};
const css = `
.cx-host{width:100%;height:100%;display:grid;place-items:center;container-type:size}
.cx-control{width:min(336px,90cqw,129cqh);color:light-dark(#212125,#eeeef0);font:400 13px/16px Inter,"Helvetica Neue",Arial,sans-serif;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.cx-site{position:relative;cursor:ew-resize;touch-action:pan-y;outline-offset:6px;border-radius:6px}
.cx-site canvas{display:block;position:relative;width:100%;height:auto}
.cx-guide{position:absolute;top:30px;bottom:6px;width:1px;background:color-mix(in srgb,currentColor 42%,transparent);pointer-events:none}
.cx-guide::before{content:"";position:absolute;top:-2px;left:-4px;width:9px;height:10px;background:currentColor;clip-path:polygon(0 0,100% 0,100% 55%,50% 100%,0 55%);transform-origin:50% 100%;will-change:scale;transition:scale 160ms ease}
.cx-guide::after{content:"";position:absolute;top:4px;left:0;width:1px;height:6px;background:currentColor}
.cx-site:hover .cx-guide::before,.cx-site:focus-visible .cx-guide::before{scale:1.2}
.cx-site:active .cx-guide{background:currentColor}
.cx-site:active .cx-guide::before{scale:1.1}
.cx-scale{display:flex;justify-content:space-between;align-items:center;height:28px;position:relative;color:color-mix(in srgb,currentColor 62%,transparent);font-variant-numeric:tabular-nums}
.cx-scale>.cx-end:first-child{transform:translateX(-50%)}
.cx-scale>.cx-end:last-child{transform:translateX(50%)}
.cx-scale strong{position:absolute;transform:translateX(-50%);white-space:nowrap;color:light-dark(#171719,#fff);font-size:16px;font-weight:500;letter-spacing:-0.01em;}
.cx-ticks{overflow:visible;display:block;width:100%;height:12px}
.cx-share{display:flex;align-items:center;gap:6px;color:light-dark(#29292e,#eeeeef)}
.cx-share i{width:8px;height:8px;border-radius:50%}
.cx-foot button:hover{opacity:1}
.cx-foot button:active{scale:.96}
@media(prefers-reduced-motion:reduce){.cx-foot button,.cx-guide::before{transition:none}}
.cx-foot{display:flex;justify-content:center;margin-top:8px}
.cx-foot button{border:0;padding:0 12px;height:32px;background:transparent;color:inherit;font:inherit;cursor:pointer;border-radius:999px;opacity:.62;transition:background-color 160ms ease,opacity 160ms ease,scale 160ms ease}
.cx-foot button[aria-pressed=true]{background:color-mix(in srgb,currentColor 9%,transparent);opacity:1;font-weight:500;}
.cx-control :focus-visible{outline:2px solid currentColor;outline-offset:4px}
.cx-control .cx-site:focus-visible{outline-offset:10px}
`;
type Stain = "coral" | "amber" | "mint";
const colors = {
  coral: [
    [255, 100, 68],
    [106, 187, 255],
  ],
  amber: [
    [255, 187, 46],
    [115, 150, 255],
  ],
  mint: [
    [52, 213, 171],
    [242, 126, 180],
  ],
};
const limit = (n: number) => Math.min(1, Math.max(0, n));
const wave = Math.sin;

/** Texels per CSS pixel: two at least, then what the screen shows. */
function resolution() {
  const density = window.devicePixelRatio || 1;
  return density <= 2 ? 2 : density <= 3 ? 3 : 6;
}

// The stain along a chromatid, tabulated once: thirty-two samples per unit.
const BANDS = Float32Array.from({ length: 700 * 32 }, (_, i) => {
  const t = i / 32 - 10;
  return (
    wave(t * 0.09) +
    0.75 * wave(t * 0.242) +
    0.55 * wave(t * 0.62) +
    0.38 * wave(t * 1.1)
  );
});
// The stain is computed at six samples per CSS pixel, then averaged to the density of the screen.
const FINE = 6;
const LINES = 27 * FINE;
// What the two waves across a chromatid need of each line.
const ACROSS = Array.from({ length: LINES }, (_, j) => {
  const y = (j - LINES / 2 + 0.5) / 3;
  return {
    y,
    sin1: wave(y * 0.13),
    cos1: Math.cos(y * 0.13),
    sin2: wave(y * 0.32),
    cos2: Math.cos(y * 0.32),
  };
});

function prepare(stain: Stain, density: number) {
  const step = FINE / density,
    area = step * step,
    width = 336 * density,
    stride = 27 * density;
  let seed = 42;
  return Array.from({ length: 4 }, (_, layer) => {
    const [red, green, blue] = colors[stain][layer % 2];
    // Rounded and capped by the array itself.
    const texel = new Uint8ClampedArray(4);
    const pixels = new Uint32Array(width * stride);
    const column = new Uint16Array(stride * 3);
    const radius = new Float32Array(width);
    for (let col = 0; col < 336 * FINE; col++) {
      const x = (col + 0.5) / 3;
      const out = Math.floor(col / step);
      if (col % step === 0) column.fill(0);
      const axis = x + 2 * wave(x * 0.063) + wave(x * 0.125);
      const band =
        wave(axis * 0.09) +
        0.72 * wave(axis * 0.242) +
        0.45 * wave(axis * 0.62);
      const r =
        3 *
        (18 +
          1.35 * wave(x * 0.15 + layer) +
          1.85 * wave(x * 0.083 + layer * 0.6) +
          0.65 * band +
          0.17 * wave(x * 0.93 + layer));
      radius[out] += r / area;
      const sin1 = 2 * wave(x * 0.042 + layer),
        cos1 = 2 * Math.cos(x * 0.042 + layer),
        sin2 = 0.6 * wave(x * 0.156),
        cos2 = 0.6 * Math.cos(x * 0.156);
      for (let j = 0; j < LINES; j++) {
        const line = ACROSS[j];
        const edge = Math.min(1, (3 * Math.abs(line.y)) / r);
        const t =
          axis +
          line.sin1 * cos1 +
          line.cos1 * sin1 +
          line.sin2 * cos2 +
          line.cos2 * sin2;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const grain = (seed / 4294967296 - 0.5) * (0.19 - 0.12 * edge);
        const light =
          0.98 +
          0.087 * BANDS[((t + 10) * 32 + 0.5) | 0] +
          grain -
          0.26 * edge * edge * edge -
          (0.055 * line.y) / 18;
        const hot = Math.max(0, light - 0.98) * 255;
        texel[0] = red * light + hot;
        texel[1] = green * light + hot;
        texel[2] = blue * light + hot;
        const k = Math.floor(j / step) * 3;
        column[k] += texel[0];
        column[k + 1] += texel[1];
        column[k + 2] += texel[2];
      }
      if ((col + 1) % step) continue;
      for (let i = 0; i < stride; i++) {
        const k = i * 3;
        pixels[out * stride + i] =
          Math.round(column[k] / area) |
          (Math.round(column[k + 1] / area) << 8) |
          (Math.round(column[k + 2] / area) << 16);
      }
    }
    return { pixels, radius };
  });
}
// Interpolate adjacent samples instead of snapping each column to a pixel.
function blend(a: number, b: number, t: number) {
  const w = Math.round(256 * t),
    k = 256 - w;
  return (
    ((((a & 0xff00ff) * k + (b & 0xff00ff) * w) >>> 8) & 0xff00ff) |
    ((((a & 0xff00) * k + (b & 0xff00) * w) >>> 8) & 0xff00)
  );
}
function paint(
  image: ImageData,
  layers: ReturnType<typeof prepare>,
  site: number,
  opened: number,
  selected: number,
  focus: number,
) {
  const data = new Uint32Array(image.data.buffer);
  data.fill(0);
  const W = image.width,
    scale = W / 672,
    stride = 27 * (W / 336);
  const cx = (site * W) / 20;
  for (let x = 0; x < W; x++) {
    const d = (x + 0.5 - cx) / scale,
      turn = Math.tanh(
        d / Math.min(67, (cx * 1.7) / scale, ((W - cx) * 1.7) / scale),
      ),
      curve = 1 - turn * turn;
    const shift =
      wave((x / scale) * 0.013) * 4 + wave((x / scale) * 0.032 + 1) * 2;
    for (const row of d < 0 ? [0, 3, 2, 1] : [0, 3, 1, 2]) {
      const outer = row === 0 || row === 3;
      const side = row < 2 ? -1 : 1;
      // Keep both flanking chromatids intact. The inner pair switches ancestry at the same coordinate.
      const origin = outer ? Number(row === 3) : d < 0 ? row - 1 : 2 - row;
      const gap = outer
        ? 98 + 10 * curve * (1 - opened)
        : 43 * Math.abs(turn) * (1 - opened) + 32 * opened;
      const mid =
        150 +
        shift * (1 - 0.82 * opened) +
        side * gap +
        wave((x / scale) * 0.026 + origin * 2) * 1.6 * (1 - opened);
      const factor = outer ? 1 : 1 + 0.18 * curve * (1 - opened);
      const source = layers[origin + (outer ? 2 : 0)];
      const intensity =
        (row === selected ? 1 : 1 - 0.77 * focus) *
        (row === 1 || row === 2
          ? 1 - (origin === 1 ? 0.4 * curve ** 5 * (1 - opened) : 0)
          : 1);
      const center = mid * scale,
        radius = source.radius[x] * factor;
      const last = Math.ceil(center + radius + 1);
      for (let y = Math.floor(center - radius - 1); y < last; y++) {
        const delta = y + 0.5 - center;
        const coverage = limit(
          0.5 + (radius - Math.abs(delta)) / Math.max(1, scale),
        );
        if (!coverage) continue;
        const v = stride / 2 - 0.5 + delta / factor;
        const j = v | 0;
        const index = x * stride + j;
        const col = blend(
          source.pixels[index],
          source.pixels[index + 1],
          v - j,
        );
        const k = y * W + x;
        const back = data[k];
        const alpha = coverage * intensity;
        if (back && coverage < 1) {
          const opacity = alpha + ((back >>> 24) / 255) * (1 - alpha);
          data[k] =
            blend(back, col, alpha / opacity) |
            (Math.round(255 * opacity) << 24);
        } else data[k] = col | (Math.round(255 * alpha) << 24);
      }
    }
  }
}

/** 0 on the server, where there is no screen to read and nothing to draw. */
function useDensity() {
  const [density, setDensity] = useState(0);
  useLayoutEffect(() => {
    function refresh() {
      setDensity(resolution());
    }
    refresh();
    window.addEventListener("resize", refresh);
    return () => window.removeEventListener("resize", refresh);
  }, []);
  return density;
}

type View = "exchange" | "products";
type Props = {
  breakpointMb?: number;
  view?: View;
  stain?: Stain;
  speed?: number;
  onChange?: (positionMb: number) => void;
  onViewChange?: (view: View) => void;
};

const bound = (n: number) =>
  Math.max(1, Math.min(19, Math.round(Number.isFinite(n) ? n : 12)));
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Crossover({
  breakpointMb = 12,
  view = "exchange",
  stain = "coral",
  speed = 1,
  onChange,
  onViewChange,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [site, setSite] = useState(() => bound(breakpointMb));
  const [opened, setOpen] = useState(view === "products");
  const [row, setRow] = useState<number | null>(null);

  const density = useDensity();
  const layers = useMemo(
    () => (density ? prepare(stain, density) : null),
    [stain, density],
  );
  const hand = useRef<{
    id: number;
    offset: number;
    firstX: number;
    hold: boolean;
    contact: boolean;
    waiting: boolean;
  } | null>(null);
  const position = useRef(site);
  // Where the drawing is (pos, in Mb, between whole sites while it glides) and where it heads (aim).
  const motion = useRef({
    open: Number(opened),
    focus: 0,
    selected: 0,
    pos: site,
    aim: site,
    last: 0,
    frame: 0,
  });
  const guide = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLElement>(null);
  const output = useRef<ImageData | null>(null);
  const callbacks = useRef({ onChange, onViewChange });
  callbacks.current = { onChange, onViewChange };
  const live = {
    layers,
    open: Number(opened),
    focus: Number(row !== null && opened),
    speed,
  };
  const state = useRef(live);
  state.current = live;
  useLayoutEffect(() => {
    position.current = motion.current.aim = bound(breakpointMb);
    setSite(position.current);
  }, [breakpointMb]);
  useLayoutEffect(() => {
    setOpen(view === "products");
    setRow(null);
  }, [view]);

  // One loop for every motion: each value eases toward its target, so a new target never restarts it.
  function tick(now: number) {
    const ctx = ref.current?.getContext("2d");
    const m = motion.current,
      { layers, open, focus, speed } = state.current;
    if (!ctx || !layers) return;
    const { width, height } = ctx.canvas;
    const image =
      output.current?.width === width
        ? output.current
        : (output.current = ctx.createImageData(width, height));
    const dt = m.last ? Math.min(64, now - m.last) : 0;
    const rate = Number.isFinite(speed) ? Math.max(0.5, Math.min(2, speed)) : 1;
    const ease = (from: number, to: number, ms: number) => {
      const next = reduced() ? to : to + (from - to) * Math.exp(-dt / ms);
      return Math.abs(next - to) < 0.002 ? to : next;
    };
    m.open = ease(m.open, open, 140 / rate);
    m.focus = ease(m.focus, focus, 50 / rate);
    // Under the hand the drawing follows closely; let go, it settles on the whole megabase.
    m.pos = ease(m.pos, m.aim, hand.current ? 24 : 60);
    paint(image, layers, m.pos, m.open, m.selected, m.focus);
    ctx.putImageData(image, 0, 0);
    label.current?.style.setProperty("left", m.pos * 5 + "%");
    place();
    const moving = m.open !== open || m.focus !== focus || m.pos !== m.aim;
    m.last = moving ? now : 0;
    m.frame = moving ? requestAnimationFrame(tick) : 0;
  }
  // The marker sits on whole device pixels: odd widths (head 9, stem 1, line 1) then share one center, and a hover never snaps it.
  function place() {
    const line = guide.current,
      box = line?.parentElement?.getBoundingClientRect();
    if (!line || !box) return;
    const dpr = devicePixelRatio || 1,
      x = box.left + (motion.current.pos / 20) * box.width - 0.5;
    line.style.left = Math.round(x * dpr) / dpr - box.left + "px";
  }
  useEffect(() => {
    const observer = new ResizeObserver(place);
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  function wake() {
    if (!motion.current.frame)
      motion.current.frame = requestAnimationFrame(tick);
  }
  useLayoutEffect(() => {
    if (row !== null) motion.current.selected = row;
    cancelAnimationFrame(motion.current.frame);
    tick(performance.now());
  }, [layers, site, opened, row, speed]);
  useEffect(() => () => cancelAnimationFrame(motion.current.frame), []);

  function change(n: number, exact = bound(n)) {
    motion.current.aim = exact;
    wake();
    const value = bound(n);
    if (position.current === value) return;
    position.current = value;
    setSite(value);
    callbacks.current.onChange?.(value);
  }
  function show(products: boolean) {
    if (products === opened) return;
    setOpen(products);
    setRow(null);
    callbacks.current.onViewChange?.(products ? "products" : "exchange");
  }
  function coordinate(clientX: number) {
    const box = ref.current!.getBoundingClientRect();
    return (20 * (clientX - box.left)) / box.width;
  }
  function inspect(clientY: number) {
    const box = ref.current!.getBoundingClientRect();
    const y = (clientY - box.y) / box.height;
    setRow(
      y < 0.075 || y > 0.925
        ? null
        : Math.max(0, Math.min(3, Math.floor((y - 0.075) / 0.2125))),
    );
  }
  useEffect(() => {
    function move(e: PointerEvent) {
      const g = hand.current;
      if (g?.id !== e.pointerId) return;
      if (Math.abs(e.clientX - g.firstX) < (g.waiting ? 8 : g.hold ? 4 : 0))
        return;
      g.hold = g.waiting = false;
      const x = coordinate(e.clientX) - g.offset;
      change(x, Math.max(1, Math.min(19, x)));
    }
    function finish(e?: PointerEvent) {
      if (!hand.current || (e && hand.current.id !== e.pointerId)) return;
      const keep = hand.current.contact && e?.type === "pointerup";
      if (keep && hand.current.waiting) {
        // A tap: move to the site under the finger, or read the row it is on.
        const box = ref.current!.getBoundingClientRect();
        if (state.current.open && e.clientY >= box.y) inspect(e.clientY);
        else change(coordinate(e.clientX));
      }
      hand.current = null;
      motion.current.aim = position.current;
      wake();
      if (!keep) setRow(null);
    }
    const blur = () => finish();
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const portion = row === 0 ? 20 : row === 1 ? site : row === 2 ? 20 - site : 0;
  const readout = opened && row !== null;
  const info = readout
    ? `, product ${row + 1}, homolog A ${portion}, homolog B ${20 - portion} megabases`
    : "";
  return (
    <div className="cx-host">
      <style>{css}</style>
      <div className="cx-control">
        <div
          role="slider"
          aria-label="Crossover position in a model interval"
          aria-valuenow={site}
          aria-valuemin={1}
          aria-valuemax={19}
          aria-valuetext={site + " of 20 megabases" + info}
          tabIndex={0}
          className="cx-site"
          onPointerDown={(e) => {
            if (e.button !== 0 || hand.current) return;
            const x = coordinate(e.clientX);
            const offset = Math.abs(x - site) < 0.8 ? x - site : 0;
            const onRow =
              opened && e.clientY >= ref.current!.getBoundingClientRect().y;
            hand.current = {
              id: e.pointerId,
              offset: onRow ? x - site : offset,
              firstX: e.clientX,
              hold: onRow,
              contact: e.pointerType !== "mouse",
              // A finger may be about to scroll the page: it acts once it lifts or goes sideways.
              waiting: e.pointerType === "touch",
            };

            if (opened && !hand.current.waiting) inspect(e.clientY);
            if (!onRow && !hand.current.waiting)
              change(x - offset, Math.max(1, Math.min(19, x - offset)));
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
          }}
          onPointerMove={(e) => {
            if (!hand.current && opened && e.pointerType !== "touch")
              inspect(e.clientY);
          }}
          onPointerLeave={(e) => {
            if (!hand.current && e.pointerType === "mouse") setRow(null);
          }}
          onBlur={() => setRow(null)}
          onKeyDown={(e) => {
            if (hand.current || e.ctrlKey || e.altKey || e.metaKey) return;
            const step = e.shiftKey ? 5 : 1;
            const keys: Record<string, number> = {
              ArrowLeft: site - step,
              ArrowRight: site + step,
              Home: 1,
              End: 19,
            };
            if (Object.hasOwn(keys, e.key)) change(keys[e.key]);
            else if (e.key === "Enter" || e.key === " ") show(!opened);
            else if (e.key === "Escape") setRow(null);
            else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              const dir = e.key === "ArrowDown" ? 1 : -1;
              if (opened)
                setRow(
                  row === null ? (dir === 1 ? 0 : 3) : (row + dir + 4) % 4,
                );
              else change(site - dir);
            } else return;
            e.preventDefault();
          }}
        >
          <div className="cx-scale" aria-hidden="true">
            {readout ? (
              [portion, 20 - portion].map((n, i) => (
                <span className="cx-share" key={i}>
                  <i
                    style={{
                      background: "rgb(" + colors[stain][i].join(",") + ")",
                    }}
                  />
                  {i ? "B" : "A"} · {n} Mb
                </span>
              ))
            ) : (
              <>
                <span
                  className="cx-end"
                  style={{ visibility: site < 4 ? "hidden" : "visible" }}
                >
                  0
                </span>
                <strong
                  ref={label}
                  style={{ left: motion.current.pos * 5 + "%" }}
                >
                  {site} Mb
                </strong>
                <span
                  className="cx-end"
                  style={{ visibility: site > 16 ? "hidden" : "visible" }}
                >
                  20
                </span>
              </>
            )}
          </div>
          <svg
            className="cx-ticks"
            viewBox="0 0 336 12"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {Array.from({ length: 41 }, (_, i) => (
              <path
                key={i}
                d={`M${(i * 336) / 40} 0v${i % 10 === 0 ? 9 : i % 2 === 0 ? 6 : 3}`}
                stroke="currentColor"
                opacity={i % 2 === 0 ? 0.45 : 0.24}
                strokeWidth={1}
              />
            ))}
          </svg>
          <div ref={guide} className="cx-guide" aria-hidden="true" />
          <canvas
            ref={ref}
            width={336 * (density || 2)}
            height={150 * (density || 2)}
            aria-hidden="true"
          />
        </div>
        <div className="cx-foot" role="group" aria-label="Chromatid view">
          {["Exchange", "Products"].map((label, i) => (
            <button
              type="button"
              onClick={() => show(!!i)}
              key={label}
              aria-pressed={opened === !!i}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
