import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";

export const meta = {
  title: "Ribbon",
  tags: ["synteny", "drosophila", "chromosomes"],
  caption:
    "Equal-width ribbons link homologous Muller elements in two fruit flies, irrespective of chromosome length.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  gesture: "press",
  keys: { ArrowRight: "next ribbon", ArrowLeft: "previous ribbon" },
  ground: "dark",
  duration: 5300,
};
export const scene = { width: 458, height: 404 };
export const demo = [
  ["move", 0.33, 0.27],
  ["move", 0.67, 0.27, 750],
  ["wait", 430],
  ["click", 0.67, 0.27],
  ["move", 0.5, 0.5, 460],
  ["click", 0.5, 0.5],
  ["wait", 1080],
  ["move", 0.44, 0.6, 570],
  ["wait", 410],
  ["move", 0.26, 0.61, 420],
  ["wait", 650],
];
export const params = {
  element: { value: "B", options: ["A", "B", "C", "D", "E", "F"] },
  speed: { value: 1, min: 0.6, max: 1.6, step: 0.1 },
  bend: { value: 0.52, min: 0.3, max: 0.75, step: 0.01 },
};
/** One ribbon: a name, and what it is called at the top and at the bottom. */
type Link = {
  name: string;
  /** Shown when it is read, if the name alone is too short. */
  label?: string;
  /** Short names: three characters fit when there are twelve ribbons. */
  top: string;
  bottom: string;
  color?: string;
};
// Muller elements, Genetics 210 (2018), table 2: https://doi.org/10.1534/genetics.118.301084
const example: readonly Link[] = [
  { name: "A", label: "Muller A", top: "X", bottom: "X" },
  { name: "B", label: "Muller B", top: "2L", bottom: "4" },
  { name: "C", label: "Muller C", top: "2R", bottom: "5" },
  { name: "D", label: "Muller D", top: "3L", bottom: "3" },
  { name: "E", label: "Muller E", top: "3R", bottom: "2" },
  { name: "F", label: "Muller F", top: "4", bottom: "6" },
];
const exampleOrder = ["A", "E", "D", "B", "C", "F"];
const colors = [
  "#8dc6ff",
  "#ff9563",
  "#68d4bc",
  "#ed96b2",
  "#f7c762",
  "#b2acff",
];
/** The drawing is 312 by 162. Equal slots are identifiers, not a length scale. */
const WIDTH = 312;
const GAP = 6;
const START = GAP / 2;
const percent = (x: number) => (x / WIDTH) * 100 + "%";
const mix = (from: number, to: number, amount: number) =>
  from + (to - from) * amount;
// A single outline keeps both rounded ends tangent to the ribbon at every scale.
function outline(x: number, y: number, width: number, bend: number) {
  const c = 110 * bend;
  return [
    `M${x} 26 C${x} ${26 + c} ${y} ${136 - c} ${y} 136`,
    `v20 a6 6 0 0 0 6 6 h${width - 12} a6 6 0 0 0 6 -6 v-20`,
    `C${y + width} ${136 - c} ${x + width} ${26 + c} ${x + width} 26`,
    `v-20 a6 6 0 0 0 -6 -6 h${12 - width} a6 6 0 0 0 -6 6 Z`,
  ].join(" ");
}
type Props = {
  /** The ribbons, from left to right at the top. */
  links?: readonly Link[];
  /** The names of the ribbons, from left to right at the bottom. */
  order?: readonly string[];
  /** What the top and the bottom are. */
  top?: string;
  bottom?: string;
  /** The two buttons: the bottom in its own order, then in the order of the top. */
  views?: readonly [string, string];
  /** The name of the ribbon read first. */
  element?: string;
  speed?: number;
  bend?: number;
  onChange?: (name: string) => void;
};
export default function Ribbon({
  links = example,
  order = links === example ? exampleOrder : links.map((link) => link.name),
  top = "D. melanogaster",
  bottom = "D. virilis",
  views = ["Chromosome", "Muller element"],
  element = "B",
  speed = 1,
  bend = 0.52,
  onChange,
}: Props) {
  const slots = links.map((link) => order.indexOf(link.name));
  const count = links.length;
  if (
    count < 2 ||
    count > 12 ||
    order.length !== count ||
    new Set(slots).size !== count ||
    slots.includes(-1)
  )
    throw new Error(
      "Ribbon expects 2 to 12 links, and an order that names each of them once.",
    );
  const pitch = WIDTH / count;
  const width = pitch - GAP;
  const base = Math.max(
    0,
    links.findIndex((link) => link.name === element),
  );
  const [selected, setSelected] = useState(base);
  const [preview, setPreview] = useState<number | null>(null);
  const [aligned, setAligned] = useState(false);
  const active = Math.min(preview ?? selected, count - 1);
  const uid = useId().replace(/:/g, "");
  const map = useRef<HTMLDivElement>(null);
  /** 0: the bottom is in its own order. 1: it is in the order of the top. */
  const progress = useRef(0);
  useEffect(() => {
    setSelected(base);
    setPreview(null);
  }, [base]);
  function choose(i: number) {
    setPreview(null);
    if (i !== selected) {
      setSelected(i);
      onChange?.(links[i].name);
    }
  }
  /** Where a ribbon ends, and how visible its label is: it hides while it crosses the others. */
  const left = (i: number, amount: number) =>
    START + mix(slots[i], i, amount) * pitch;
  const label = (i: number, amount: number) =>
    slots[i] === i ? 1 : Math.max(0, 1 - 2 * Math.sin(amount * Math.PI));
  const path = (i: number, amount: number) =>
    outline(START + i * pitch, left(i, amount), width, bend);
  // The ribbons and their labels move without React: a frame only writes twelve attributes.
  const draw = useRef<(amount: number) => void>(null);
  useEffect(() => {
    draw.current = (amount) => {
      progress.current = amount;
      map.current
        ?.querySelectorAll<SVGPathElement>(".rib-band")
        .forEach((band) =>
          band.setAttribute("d", path(Number(band.dataset.i), amount)),
        );
      map.current
        ?.querySelectorAll<HTMLElement>(".rib-bottom button")
        .forEach((button, i) => {
          button.style.left = percent(left(i, amount));
          button.style.setProperty("--label", String(label(i, amount)));
        });
    };
  });
  useEffect(() => {
    const initial = progress.current;
    const goal = aligned ? 1 : 0;
    if (initial === goal) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      draw.current?.(goal);
      return;
    }
    const duration =
      (620 * Math.sqrt(Math.abs(goal - initial))) / Math.max(0.2, speed);
    const time = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.max(0, Math.min(1, (now - time) / duration));
      const blend = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      draw.current?.(t === 1 ? goal : mix(initial, goal, blend));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [aligned, speed]);
  function hitRibbon(x: number, y: number) {
    const svg = map.current?.querySelector("svg");
    const transform = svg?.getScreenCTM();
    if (!svg || !transform) return null;
    const point = new DOMPoint(x, y).matrixTransform(transform.inverse());
    const paths = svg.querySelectorAll<SVGPathElement>(".rib-band");
    for (let i = paths.length - 1; i >= 0; i--) {
      if (paths[i].isPointInFill(point)) return Number(paths[i].dataset.i);
    }
    return null;
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape") return setPreview(null);
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const target = e.target as Element;
    const row = target.closest(".rib-caps");
    // Along the bottom row, the arrows follow what is on screen.
    const own = row?.matches(".rib-bottom") && !aligned;
    const at = own ? slots[active] : active;
    const next = (at + (e.key === "ArrowRight" ? 1 : count - 1)) % count;
    const i = own ? slots.indexOf(next) : next;
    choose(i);
    row?.querySelectorAll("button")[i].focus();
  }
  function caps(below: boolean) {
    return (
      <div
        className={below ? "rib-caps rib-bottom" : "rib-caps"}
        role="group"
        aria-label={below ? bottom : top}
      >
        {links.map((link, i) => (
          <button
            type="button"
            key={link.name}
            style={
              {
                width: percent(width),
                left: percent(
                  below ? left(i, progress.current) : START + i * pitch,
                ),
                "--label": below ? label(i, progress.current) : 1,
              } as CSSProperties
            }
            aria-label={`${link.label ?? link.name}, ${top} ${link.top}, ${bottom} ${link.bottom}`}
            aria-pressed={i === selected}
            data-on={i === active}
            onPointerEnter={(e) => {
              if (e.pointerType !== "touch") setPreview(i);
            }}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) setPreview(i);
            }}
            onBlur={() => setPreview(null)}
            onClick={(e) => {
              // Safari does not focus a clicked button: the arrows need to know the row.
              e.currentTarget.focus({ preventScroll: true });
              choose(i);
            }}
          >
            <span>{below ? link.bottom : link.top}</span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <div className="rib-host">
      <style>{`
.rib-host{display:grid;place-items:center;container-type:size;width:100%;height:100%;font:500 13px/18px Inter,"Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;--soft:light-dark(#606164,#aaa)}
.rib-shell{display:flex;flex-direction:column;width:min(264px,90cqw,88cqh)}
.rib-host button{display:block;font:inherit;color:inherit;cursor:pointer;background:none;padding:0;border:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.rib-host button:focus-visible{outline:2px solid currentColor;outline-offset:3px;z-index:5}
.rib-row{display:flex;justify-content:space-between;align-items:center;margin:0 3px;font-size:14px;letter-spacing:-.01em}
.rib-row span{color:var(--soft);font-size:13px;letter-spacing:0}
.rib-map{margin:10px 0;position:relative;aspect-ratio:312/162}
.rib-caps{height:16.049383%;position:relative;z-index:1}
.rib-caps button{position:absolute;height:100%;border-radius:5px;color:light-dark(#212121,#f2f2f2);}
.rib-caps button[data-on=true]{color:#171717;z-index:1}
.rib-caps button:focus-visible{outline-color:light-dark(#171717,#fff)}
.rib-caps span{opacity:var(--label)}
.rib-host .rib-weave{width:100%;height:67.901234%}
.rib-weave svg{pointer-events:none;position:absolute;inset:0;display:block;width:100%;height:100%}
.rib-caps button[data-on=true] span{opacity:1}
.rib-switch{display:flex;align-self:center;margin-top:16px;width:min(218px,100%);height:34px;border-radius:20px;align-items:center;position:relative;background:color-mix(in srgb,currentColor 6%,transparent)}
.rib-switch:before{content:"";position:absolute;inset:2px auto 2px 2px;width:calc(50% - 2px);background:light-dark(#fff,#363636);border-radius:20px;transition:transform 340ms cubic-bezier(.22,.82,.22,1)}
.rib-switch[data-aligned=true]:before{transform:translateX(100%)}
.rib-switch button{position:relative;width:50%;height:100%;color:var(--soft);border-radius:20px;transition:color 150ms ease}
.rib-switch button[aria-pressed=true]{color:inherit}
@container(max-height:315px){.rib-map{margin:7px 0;aspect-ratio:auto;height:min(138px,46cqw,calc(100cqh - 140px))}.rib-switch{margin-top:10px}}
@media(prefers-reduced-motion:reduce){.rib-host *,.rib-switch:before{animation:none!important;transition:none!important}}
`}</style>
      <div className="rib-shell" onKeyDown={key}>
        <div className="rib-row">
          {top}
          <span aria-live="polite">
            {links[active].label ?? links[active].name}
          </span>
        </div>
        <div
          className="rib-map"
          ref={map}
          onPointerLeave={() => setPreview(null)}
        >
          {caps(false)}
          <button
            className="rib-weave"
            type="button"
            aria-pressed={aligned}
            aria-label={views[1]}
            onPointerMove={(e) => {
              if (e.pointerType === "touch") return;
              const hit = hitRibbon(e.clientX, e.clientY);
              if (hit !== null) setPreview(hit);
            }}
            onClick={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              choose(
                e.detail ? (hitRibbon(e.clientX, e.clientY) ?? active) : active,
              );
              setAligned(!aligned);
            }}
          >
            <svg
              viewBox="0 0 312 162"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                {/* Sample the four adjacent device pixels to soften stair steps at bends. */}
                <filter id={uid + "-edge"} colorInterpolationFilters="sRGB">
                  <feConvolveMatrix
                    order="3"
                    kernelMatrix="0 1 0 1 7 1 0 1 0"
                    divisor="11"
                  />
                </filter>
                {/* Solid ends, a lighter middle: one gradient for the ribbon being read, one for the others. */}
                {[true, false].map((on) => (
                  <linearGradient
                    key={String(on)}
                    id={uid + (on ? "-on" : "-off")}
                    x2="0"
                    y2="1"
                  >
                    {[0, 0.15, 0.26, 0.42, 0.5, 0.58, 0.74, 0.85, 1].map(
                      (offset, k) => (
                        <stop
                          key={offset}
                          offset={offset}
                          stopColor={
                            on
                              ? (links[active].color ??
                                colors[active % colors.length])
                              : "light-dark(#dedee1,#38383b)"
                          }
                          stopOpacity={
                            (on
                              ? [1, 1, 0.95, 0.81, 0.79, 0.81, 0.95, 1, 1]
                              : [1, 1, 0.78, 0.5, 0.46, 0.5, 0.78, 1, 1])[k]
                          }
                        />
                      ),
                    )}
                  </linearGradient>
                ))}
              </defs>
              <g filter={"url(#" + uid + "-edge)"}>
                {/* the one being read comes last, over the others */}
                {links
                  .map((_, i) => i)
                  .sort((a, b) => Number(a === active) - Number(b === active))
                  .map((i) => (
                    <path
                      key={links[i].name}
                      data-i={i}
                      className="rib-band"
                      fill={`url(#${uid}${i === active ? "-on" : "-off"})`}
                      d={path(i, progress.current)}
                    />
                  ))}
              </g>
            </svg>
          </button>
          {caps(true)}
        </div>
        <div className="rib-row">
          {bottom}
          <span>
            {links[active].top} ↔ {links[active].bottom}
          </span>
        </div>
        <div className="rib-switch" data-aligned={aligned}>
          {views.map((text, i) => (
            <button
              key={text}
              type="button"
              aria-pressed={aligned === !!i}
              onClick={() => setAligned(!!i)}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
