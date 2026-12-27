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
// Render at three device pixels per CSS pixel, including the moving outline.
const W = 1008,
  H = 450,
  scale = W / 672;
const limit = (n: number) => Math.min(1, Math.max(0, n));
const wave = Math.sin;

// A synthetic stain shared at matching coordinates, not measured bands.
function prepare(stain: Stain) {
  let seed = 42;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  return Array.from({ length: 4 }, (_, layer) => {
    const rgb = colors[stain][layer % 2];
    const pixels = new Uint32Array(W * 80);
    const radius = new Float32Array(W);
    for (let col = 0; col < W; col++) {
      const x = col / scale;
      const axis = x + 2 * wave(x * 0.063) + wave(x * 0.125);
      const band =
        wave(axis * 0.09) +
        0.72 * wave(axis * 0.242) +
        0.45 * wave(axis * 0.62);
      radius[col] =
        scale *
        (18 +
          1.35 * wave(x * 0.15 + layer) +
          1.85 * wave(x * 0.083 + layer * 0.6) +
          0.65 * band +
          0.17 * wave(x * 0.93 + layer));
      for (let j = -40; j < 40; j++) {
        const y = j / scale;
        const edge = Math.min(1, Math.abs(j) / radius[col]);
        const t =
          axis +
          2 * wave(y * 0.13 + x * 0.042 + layer) +
          0.6 * wave(y * 0.32 + x * 0.156);
        const bands =
          wave(t * 0.09) +
          0.75 * wave(t * 0.242) +
          0.55 * wave(t * 0.62) +
          0.38 * wave(t * 1.1);
        const grain = (random() - 0.5) * (0.19 - 0.12 * edge);
        const light =
          0.98 + 0.087 * bands + grain - 0.26 * edge ** 3 - (0.055 * y) / 18;
        const hot = Math.max(0, light - 0.98) * 255;
        const channel = (v: number) =>
          Math.min(255, Math.round(v * light + hot));
        pixels[(j + 40) * W + col] =
          channel(rgb[0]) | (channel(rgb[1]) << 8) | (channel(rgb[2]) << 16);
      }
    }
    return { pixels, radius };
  });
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
  const cx = Math.round((site * W) / 20);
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
      const last = Math.ceil(center + radius);
      for (let y = Math.floor(center - radius); y < last; y++) {
        const delta = y + 0.5 - center;
        const coverage = limit(radius + 0.5 - Math.abs(delta));
        const col = source.pixels[(40 + Math.round(delta / factor)) * W + x];
        data[y * W + x] = col | (Math.round(255 * coverage * intensity) << 24);
      }
    }
  }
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

  const layers = useMemo(() => prepare(stain), [stain]);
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
    if (!ctx) return;
    const image =
      output.current ?? (output.current = ctx.createImageData(W, H));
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
          <canvas ref={ref} width={W} height={H} aria-hidden="true" />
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
