import view0 from "./view-0.webp";
import view1 from "./view-1.webp";
import view2 from "./view-2.webp";
import view3 from "./view-3.webp";
import view4 from "./view-4.webp";
import view5 from "./view-5.webp";
import view6 from "./view-6.webp";
import view7 from "./view-7.webp";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";

export const meta = {
  title: "Facets",
  tags: ["compound-eye", "pseudopupil", "microscopy"],
  caption:
    "The facets that glow are the ones that face the camera, in one honeybee eye seen from eight angles.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  credits: [
    {
      file: "view-0.webp",
      source:
        "HB_190815_Lat0Long-10.tif, E. Rigosi, E. J. Warrant and D. C. O'Carroll (2021), doi:10.5281/zenodo.5570599, cropped around the pseudopupil, false color",
      license: "CC BY 4.0",
    },
    {
      file: "view-1.webp",
      source: "HB_190815_Lat0Long0.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-2.webp",
      source: "HB_190815_Lat0Long10.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-3.webp",
      source: "HB_190815_Lat0Long20.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-4.webp",
      source: "HB_190815_Lat0Long30.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-5.webp",
      source: "HB_190815_Lat0Long40.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-6.webp",
      source: "HB_190815_Lat0Long50.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
    {
      file: "view-7.webp",
      source: "HB_190815_Lat0Long60.tif, same authors, series and changes",
      license: "CC BY 4.0",
    },
  ],
  gesture: "drag",
  keys: { ArrowRight: "next angle", ArrowLeft: "previous angle" },
  ground: "dark",
  duration: 5400,
};
export const scene = { width: 458, height: 372 };
export const demo = [
  ["move", 0.543, 0.5],
  ["wait", 300],
  ["down"],
  ["move", 0.798, 0.5, 1300],
  ["wait", 300],
  ["move", 0.202, 0.5, 2100],
  ["wait", 300],
  ["move", 0.543, 0.5, 1100],
  ["up"],
];
export const params = {
  start: { value: 30, min: -10, max: 60, step: 10 },
  interval: { value: 750, min: 400, max: 1500, step: 50 },
};
/** One picture of the series, and the angle it was taken at, in degrees. */
type View = { src: string; angle: number };
// Honeybee HB_190815, latitude 0. How the pictures were taken: https://doi.org/10.1038/s41598-021-00407-2
const example: readonly View[] = [
  { src: view0, angle: -10 },
  { src: view1, angle: 0 },
  { src: view2, angle: 10 },
  { src: view3, angle: 20 },
  { src: view4, angle: 30 },
  { src: view5, angle: 40 },
  { src: view6, angle: 50 },
  { src: view7, angle: 60 },
];
const written = (angle: number) =>
  `${angle < 0 ? "\u2212" : ""}${Math.abs(angle)}°`;
/** The view taken closest to an angle. */
const closest = (views: readonly View[], angle: number) =>
  views.reduce(
    (best, v, i) =>
      Math.abs(v.angle - angle) < Math.abs(views[best].angle - angle)
        ? i
        : best,
    0,
  );

export default function Facets({
  start = 30,
  interval = 750,
  views = example,
  title = "Honeybee eye",
  subtitle = "Fluorescent pseudopupil",
  onChange,
}: {
  /** The angle shown first. */
  start?: number;
  /** Milliseconds on each view while it plays. */
  interval?: number;
  /** Your own series, 2 to 8 pictures in 8:5, in the order of the scale. Keep the array outside the render. */
  views?: readonly View[];
  title?: string;
  subtitle?: string;
  onChange?: (angle: number) => void;
}) {
  const [index, setIndex] = useState(() => closest(views, start));
  const [playing, setPlaying] = useState(false);
  const latest = useRef(index);
  const step = useRef(1);
  const input = useRef<HTMLInputElement>(null);
  const hand = useRef<{
    id: number;
    x: number;
    y: number;
    dragging: boolean;
  } | null>(null);
  const last = views.length - 1;

  function show(i: number) {
    const next = Math.max(0, Math.min(last, i));
    if (next === latest.current) return;
    latest.current = next;
    setIndex(next);
    onChange?.(views[next].angle);
  }
  const showNow = useRef(show);
  useEffect(() => {
    showNow.current = show;
  });
  useEffect(() => {
    latest.current = closest(views, start);
    setIndex(latest.current);
    setPlaying(false);
  }, [start, views]);
  // Back and forth: the end of the series is next to the view before it, not to the first one.
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      if (latest.current >= last) step.current = -1;
      if (latest.current <= 0) step.current = 1;
      showNow.current(latest.current + step.current);
    }, interval);
    return () => window.clearInterval(timer);
  }, [playing, interval, last]);

  function showUnder(x: number) {
    const box = input.current!.getBoundingClientRect();
    show(Math.floor(((x - box.left) / box.width) * views.length));
  }
  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    e.preventDefault();
    setPlaying(false);
    // A finger may be scrolling the page: it only takes the slider once it moves sideways.
    const dragging = e.pointerType !== "touch";
    hand.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging };
    if (dragging) showUnder(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    const h = hand.current;
    if (h?.id !== e.pointerId) return;
    if (!h.dragging) {
      const dx = Math.abs(e.clientX - h.x);
      const dy = Math.abs(e.clientY - h.y);
      if (Math.max(dx, dy) < 5) return;
      if (dy > dx) {
        hand.current = null;
        return;
      }
      h.dragging = true;
    }
    showUnder(e.clientX);
  }
  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (hand.current?.id !== e.pointerId) return;
    hand.current = null;
    input.current?.focus({ preventScroll: true });
    showUnder(e.clientX);
  }
  const release = () => {
    hand.current = null;
  };

  return (
    <div className="fct">
      <style>{`
.fct{width:100%;height:100%;display:grid;place-items:center;container-type:size;font:500 13px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.02em;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.fct figure{margin:0;width:min(312px,90cqw,calc((100cqh - 108px)*1.6));user-select:none;-webkit-user-select:none}
.fct figcaption{display:flex;align-items:center;justify-content:space-between;margin:0 0 11px 1px}
.fct-title{font-size:14px;letter-spacing:-.01em}
.fct-sub{font-weight:400;font-style:italic;opacity:.67}
.fct button{display:grid;place-items:center;flex:none;border:0;padding:0;width:32px;height:32px;border-radius:50%;color:inherit;background:light-dark(#e4e4e5,#303031);cursor:pointer;transition:background .15s}
@media(hover:hover){.fct button:hover{background:light-dark(#dadadb,#424244)}}
.fct button:focus-visible,.fct-slide:has(:focus-visible){outline:2px solid currentColor;outline-offset:4px;border-radius:16px}
.fct-slide{position:relative;cursor:ew-resize;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.fct-view{position:relative;aspect-ratio:8/5;overflow:hidden;border-radius:16px;background:#061312}
.fct-view img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;pointer-events:none}
.fct-view img[data-on=true]{opacity:1}
.fct input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none}
.fct-scale{position:relative;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);margin-top:10px;line-height:34px;text-align:center;white-space:nowrap}
.fct-scale span{position:relative;color:light-dark(#686868,#aaa);transition:color .16s}
.fct-scale span[data-on=true]{color:inherit}
.fct-scale i{position:absolute;inset:0 auto 0 0;background:light-dark(#e4e4e5,#353536);border-radius:12px;transition:transform .16s cubic-bezier(.22,.75,.22,1)}
@container(max-height:300px) or (max-width:300px){.fct-scale{font-size:12px}}
@container(max-height:300px){.fct figure{width:min(224px,90cqw,calc((100cqh - 116px)*1.6))}.fct figcaption{margin-bottom:8px}.fct-scale{margin-top:8px;line-height:28px}}
@media(prefers-reduced-motion:reduce){.fct *{transition:none!important}}
`}</style>
      <figure>
        <figcaption>
          <div>
            <div className="fct-title">{title}</div>
            <div className="fct-sub">{subtitle}</div>
          </div>
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play every angle"}
            onClick={() => setPlaying(!playing)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <path
                d={
                  playing
                    ? "M4 2h1.5a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM10.5 2H12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-1.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z"
                    : "M4 3.2Q4 1.6 5.5 2.45L13.1 7Q14.7 8 13.1 9L5.5 13.55Q4 14.4 4 12.8Z"
                }
              />
            </svg>
          </button>
        </figcaption>
        <div
          className="fct-slide"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={release}
          onLostPointerCapture={release}
        >
          {/* Every view stays in place, so the next one shows at once. */}
          <div className="fct-view">
            {views.map((v, i) => (
              <img
                key={v.angle}
                src={v.src}
                alt=""
                decoding="sync"
                draggable={false}
                data-on={i === index}
              />
            ))}
          </div>
          <div className="fct-scale" aria-hidden="true">
            <i
              style={{
                width: `${100 / views.length}%`,
                transform: `translateX(${index * 100}%)`,
              }}
            />
            {views.map((v, i) => (
              <span key={v.angle} data-on={i === index}>
                {written(v.angle)}
              </span>
            ))}
          </div>
          <input
            ref={input}
            type="range"
            min={0}
            max={last}
            step={1}
            value={index}
            aria-label={`${title}, viewing angle`}
            aria-valuetext={`${views[index]?.angle ?? start} degrees`}
            onChange={(e) => {
              setPlaying(false);
              show(e.currentTarget.valueAsNumber);
            }}
          />
        </div>
      </figure>
    </div>
  );
}
