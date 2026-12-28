import { useId, useMemo, useRef, useState } from "react";
export const meta = {
  title: "Notch",
  gesture: "drag",
  tags: ["notch", "lateral-inhibition", "neuro"],
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 4800,
  keys: {
    ArrowRight: "next cell",
    ArrowLeft: "previous cell",
    Space: "toggle cell",
    Home: "first cell",
    End: "last cell",
  },
  caption:
    "A reversible cell picker inspired by Delta–Notch lateral inhibition in fly neural development, with schematic cells.",
};
export const demo = [
  ["move", 0.42, 0.4],
  ["down"],
  ["wait", 100],
  ["up"],
  ["wait", 480],
  ["move", 0.24, 0.27, 340],
  ["down"],
  ["move", 0.77, 0.27, 1350],
  ["up"],
  ["wait", 720],
  ["click", 0.57, 0.51],
  ["wait", 640],
];
export const scene = { width: 458, height: 396 };
export const params = {
  tint: { color: "#f68747" },
  rounding: { value: 8, min: 2, max: 12, step: 1 },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
};
const w = 300,
  h = 184,
  gap = 2;
type Point = { x: number; y: number };
type Cell = Point & { id: string };
const example: Cell[] = Array.from({ length: 28 }, (_, i) => ({
  id: String(i + 1),
  x:
    ((i % 7) +
      0.5 +
      ((Math.floor(i / 7) % 2) - 0.5) * 0.44 +
      0.16 * Math.sin(i * 17 + 2)) /
    7,
  y: (Math.floor(i / 7) + 0.5 + 0.18 * Math.cos(13.71 * i + 3)) / 4,
}));
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function towards(a: Point, b: Point, t: number) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
// The part of a convex polygon where side(p) <= 0.
function clip(poly: Point[], side: (p: Point) => number) {
  const kept: Point[] = [];
  poly.forEach((v, k) => {
    const u = poly[(k + 1) % poly.length],
      dv = side(v),
      du = side(u);
    if (dv <= 0) kept.push(v);
    if (dv <= 0 !== du <= 0) kept.push(towards(v, u, dv / (dv - du)));
  });
  return kept;
}
// Distance from p to the line through v and u, positive inside the polygon.
function depth(p: Point, v: Point, u: Point) {
  return (
    ((u.x - v.x) * (p.y - v.y) - (u.y - v.y) * (p.x - v.x)) / distance(u, v)
  );
}
// Path of a polygon with rounded corners, drawn around the origin o.
function rounded(poly: Point[], round: number, o: Point) {
  const at = (p: Point) =>
    (p.x - o.x).toFixed(2) + " " + (p.y - o.y).toFixed(2);
  let path = "";
  poly.forEach((v, i) => {
    const atCorner = (v.x < 2 || v.x > w - 2) && (v.y < 2 || v.y > h - 2);
    const r = atCorner ? Math.max(round, 20) : round;
    const edge = (u: Point) =>
      towards(v, u, Math.min(0.48, r / Math.max(0.001, distance(u, v))));
    const a = edge(poly[(i + poly.length - 1) % poly.length]),
      b = edge(poly[(i + 1) % poly.length]);
    path += (i ? "L" : "M") + at(a) + "Q" + at(v) + " " + at(b);
  });
  return path + "Z";
}
// Clip by perpendicular bisectors. Only a shared segment counts as contact.
function tissue(cells: Cell[], r: number) {
  const points = cells.map((c) => ({ x: w * c.x, y: h * c.y }));
  return points.map((a, i) => {
    let poly = [
      { x: 0, y: 0 },
      { x: w, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    const sides = points.map(
      (b) => (p: Point) =>
        (p.x - (a.x + b.x) / 2) * (b.x - a.x) +
        (p.y - (a.y + b.y) / 2) * (b.y - a.y),
    );
    sides.forEach((side, j) => {
      if (i === j) return;
      poly = clip(poly, side);
    });
    const adjacent: number[] = [];
    // Each wall is a real gap, half of it taken from each cell.
    let body = poly;
    poly.forEach((v, k) => {
      const u = poly[(k + 1) % poly.length];
      if (distance(u, v) < 0.0001) return;
      body = clip(body, (p) => gap / 2 - depth(p, v, u));
      const j = sides.findIndex(
        (side, j) =>
          i !== j && Math.abs(side(v)) < 0.0001 && Math.abs(side(u)) < 0.0001,
      );
      if (j >= 0) adjacent.push(j);
    });
    const center = {
      x: poly.reduce((n, v) => n + v.x, 0) / poly.length,
      y: poly.reduce((n, v) => n + v.y, 0) / poly.length,
    };
    const nucleus = towards(a, center, 0.55);
    const inset = Math.min(
      ...poly.map((v, k) => {
        const u = poly[(k + 1) % poly.length];
        return distance(u, v) < 0.0001 ? Infinity : depth(nucleus, v, u);
      }),
    );
    return {
      path: rounded(body, r, nucleus),
      adjacent,
      nucleus,
      site: a,
      scale: Math.min(1, inset / 13),
      extent: Math.max(...poly.map((v) => distance(v, nucleus))),
    };
  });
}
type Props = {
  cells?: Cell[];
  defaultSelection?: string[];
  onChange?: (ids: string[]) => void;
  tint?: string;
  rounding?: number;
  speed?: number;
};
export default function Notch({
  cells = example,
  defaultSelection,
  onChange,
  tint = "#f68747",
  rounding = 8,
  speed = 1,
}: Props) {
  const uid = useId();
  const mesh = useMemo(() => tissue(cells, rounding), [cells, rounding]);
  // One gradient for every cell, as wide as an average cell.
  const reach = mesh.reduce((n, c) => n + c.extent, 0) / (mesh.length || 1);
  const [selected, setSelected] = useState(
    () => defaultSelection ?? (cells === example ? ["10", "19"] : []),
  );
  const active = new Set<string>();
  const [hover, setHover] = useState(-1);
  const [cursor, setCursor] = useState(0);
  // The focus ring is for the keyboard: a click moves the focus without showing it.
  const [clicked, setClicked] = useState(false);
  const stroke = useRef<{
    pointer: number;
    remove: boolean;
    last: Point;
    ids: Set<string>;
    waiting: boolean;
  } | null>(null);
  function toggle(ids: Set<string>, i: number, remove: boolean) {
    const id = cells[i].id;
    if (remove) return ids.delete(id);
    if (ids.has(id) || mesh[i].adjacent.some((j) => ids.has(cells[j].id)))
      return false;
    ids.add(id);
    return true;
  }
  for (const id of selected) {
    const i = cells.findIndex((c) => c.id === id);
    if (i >= 0) toggle(active, i, false);
  }
  const blocked = mesh.map((c) =>
    c.adjacent.some((j) => active.has(cells[j].id)),
  );
  function commit(ids: Set<string>) {
    const next = Array.from(ids);
    setSelected(next);
    onChange?.(next);
  }
  function nearest(point: Point) {
    let best = Infinity,
      index = -1;
    mesh.forEach(({ site }, i) => {
      const d = (point.x - site.x) ** 2 + (point.y - site.y) ** 2;
      if (d < best) {
        best = d;
        index = i;
      }
    });
    return index;
  }
  // A click moves the focus too, so the arrow keys carry on from that cell.
  function moveTo(field: SVGSVGElement, i: number) {
    setCursor(i);
    field
      .querySelectorAll<SVGGElement>('[role="checkbox"]')
      [i]?.focus({ preventScroll: true });
  }
  function paint(e: React.PointerEvent<SVGSVGElement>, start = false) {
    const el = e.currentTarget,
      box = el.getBoundingClientRect();
    const pos = {
      x: (w * (e.clientX - box.x)) / box.width,
      y: (h * (e.clientY - box.y)) / box.height,
    };
    const hit =
      pos.x < 0 || pos.y < 0 || pos.x > w || pos.y > h ? -1 : nearest(pos);
    setHover(hit);
    if (start) {
      if (stroke.current || !e.isPrimary || e.button !== 0 || !mesh.length)
        return;
      const i = hit;
      if (i < 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      moveTo(el, i);
      setClicked(true);
      stroke.current = {
        pointer: e.pointerId,
        remove: active.has(cells[i].id),
        last: pos,
        ids: new Set(active),
        // A finger may be about to scroll the page: it paints once it lifts or goes sideways.
        waiting: e.pointerType === "touch",
      };
    }
    const drag = stroke.current;
    if (!drag || drag.pointer !== e.pointerId) return;
    if (drag.waiting && e.type !== "pointerup") {
      const x = Math.abs(pos.x - drag.last.x);
      if (x < 8 || x < Math.abs(pos.y - drag.last.y)) return;
    }
    drag.waiting = false;
    const steps = Math.max(1, Math.ceil(distance(pos, drag.last) / 4));
    let changed = false;
    for (let k = 1; k <= steps; k++) {
      const point = towards(drag.last, pos, k / steps);
      if (point.x < 0 || point.x > w || point.y < 0 || point.y > h) continue;
      if (toggle(drag.ids, nearest(point), drag.remove)) changed = true;
    }
    drag.last = pos;
    if (changed) commit(drag.ids);
  }
  function navigate(e: React.KeyboardEvent<SVGGElement>, i: number) {
    let next = i;
    switch (e.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = mesh.length - 1;
        break;
      case "ArrowLeft":
        next = Math.max(0, i - 1);
        break;
      case "ArrowRight":
        next = Math.min(mesh.length - 1, i + 1);
        break;
      case "ArrowUp":
      case "ArrowDown": {
        const a = mesh[i].site;
        const direction = e.key === "ArrowUp" ? -1 : 1;
        let min = Infinity;
        mesh.forEach(({ site: b }, j) => {
          const d = distance(a, b) + Math.abs(a.x - b.x);
          if ((b.y - a.y) * direction > Math.abs(a.x - b.x) && d < min) {
            next = j;
            min = d;
          }
        });
        break;
      }
      case " ":
      case "Enter":
        if (!e.repeat && toggle(active, i, active.has(cells[i].id)))
          commit(active);
        break;
      default:
        return;
    }
    e.preventDefault();
    if (next !== i) {
      setHover(next);
      moveTo(e.currentTarget.ownerSVGElement!, next);
    }
  }
  return (
    <div className="ntc-root">
      <style>{`
.ntc-root{display:grid;place-items:center;width:100%;height:100%}
.ntc-tool{width:min(300px,94%);font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-0.01em;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.ntc-field{width:100%;display:block;touch-action:pan-y;cursor:crosshair;overflow:visible;--body:light-dark(#d4d4d2,#363636);--quiet:light-dark(#e5e5e3,#222);--core:light-dark(#828280,#797979)}
.ntc-cell{fill:var(--body);transition:fill var(--time)}
.ntc-ring{fill:none;pointer-events:none}
.ntc-off .ntc-cell{fill:var(--quiet)}
.ntc-ink,.ntc-nucleus{pointer-events:none}
.ntc-ink{transform:scale(0);transition:transform var(--time) cubic-bezier(.27,.75,.22,1)}
.ntc-on .ntc-ink{transform:scale(1)}
.ntc-field g[role]{outline:none}
.ntc-field:not(.ntc-clicked) g[role]:focus-visible .ntc-ring{stroke:currentColor;stroke-width:4}
.ntc-off{cursor:not-allowed}
@media(hover:hover){.ntc-free:hover .ntc-cell{fill:light-dark(#cacac8,#505050)}}
.ntc-bottom button:hover{opacity:1}
.ntc-bottom button:disabled{opacity:.3;cursor:default}
@media(prefers-reduced-motion:reduce){.ntc-field *{transition:none!important}}
.ntc-nucleus{fill:var(--core);transition:transform var(--time) cubic-bezier(.2,.8,.25,1.3),opacity var(--time),fill var(--time)}
.ntc-off .ntc-nucleus{opacity:.32}
.ntc-off.ntc-hot .ntc-nucleus{opacity:.7;fill:var(--tint)}
.ntc-on .ntc-nucleus{fill:#fff5e3}
.ntc-bottom{display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding:0 4px;font-variant-numeric:tabular-nums}
.ntc-bottom button{font:inherit;font-size:13px;letter-spacing:-0.01em;color:inherit;background:none;border:none;padding:4px 0 4px 12px;opacity:.6;cursor:pointer}
 `}</style>
      <div
        className="ntc-tool"
        style={
          {
            "--tint": tint,
            "--time": 280 / Math.max(0.5, speed) + "ms",
          } as React.CSSProperties
        }
      >
        <svg
          className={"ntc-field" + (clicked ? " ntc-clicked" : "")}
          viewBox="0 0 300 184"
          role="group"
          aria-label="Select non-touching cells"
          onKeyDown={() => setClicked(false)}
          onBlur={() => setClicked(false)}
          onPointerDown={(e) => paint(e, true)}
          onPointerMove={(e) => {
            if (e.isPrimary) paint(e);
          }}
          onPointerLeave={() => setHover(-1)}
          onPointerCancel={() => {
            stroke.current = null;
            setHover(-1);
          }}
          onPointerUp={(e) => {
            if (stroke.current?.pointer === e.pointerId) {
              paint(e);
              stroke.current = null;
            }
            if (e.pointerType !== "mouse") setHover(-1);
          }}
          onLostPointerCapture={(e) => {
            if (stroke.current?.pointer === e.pointerId) stroke.current = null;
          }}
        >
          <defs>
            <radialGradient
              id={uid + "-stain"}
              gradientUnits="userSpaceOnUse"
              cx="0"
              cy="0"
              r={reach}
            >
              <stop
                offset="0"
                stopColor="color-mix(in srgb,var(--tint),white 50%)"
              />
              <stop
                offset=".35"
                stopColor="color-mix(in srgb,var(--tint),white 23%)"
              />
              <stop offset=".9" stopColor="var(--tint)" />
            </radialGradient>
          </defs>
          {mesh.map(({ path, nucleus, scale }, i) => {
            const on = active.has(cells[i].id);
            const linked =
              on && blocked[hover] && mesh[hover].adjacent.includes(i);
            return (
              <g
                key={cells[i].id}
                transform={"translate(" + nucleus.x + " " + nucleus.y + ")"}
                className={
                  (on ? "ntc-on" : blocked[i] ? "ntc-off" : "ntc-free") +
                  (hover === i ? " ntc-hot" : "")
                }
                onFocus={() => setHover(i)}
                onBlur={() => setHover(-1)}
                role="checkbox"
                aria-label={
                  "Cell " +
                  cells[i].id +
                  (blocked[i] ? ", neighboring cell selected" : "")
                }
                aria-checked={on}
                aria-disabled={blocked[i]}
                tabIndex={i === Math.min(cursor, mesh.length - 1) ? 0 : -1}
                onKeyDown={(e) => navigate(e, i)}
                onClick={(e) => {
                  if (e.detail === 0 && toggle(active, i, on)) commit(active);
                }}
              >
                <path className="ntc-cell" d={path} />
                {/* The faint stroke softens the edge: on a GPU, a bright fill alone looks jagged. */}
                <path
                  className="ntc-ink"
                  d={path}
                  fill={"url(#" + uid + "-stain)"}
                  stroke={"url(#" + uid + "-stain)"}
                  strokeOpacity={0.5}
                />
                <ellipse
                  className="ntc-nucleus"
                  rx={8.6 + Math.sin(i * 1.6)}
                  ry={7.4 + 0.6 * Math.cos(i * 14)}
                  style={{
                    transform:
                      "rotate(" +
                      ((i * 137) % 180) +
                      "deg) scale(" +
                      scale *
                        (linked ? 1.22 : on ? 1.09 : blocked[i] ? 0.78 : 1) +
                      ")",
                  }}
                />
                <path className="ntc-ring" d={path} />
              </g>
            );
          })}
        </svg>
        <div className="ntc-bottom">
          <span aria-live="polite">
            {active.size
              ? active.size +
                (active.size === 1 ? " cell" : " cells") +
                " selected"
              : "Select cells"}
          </span>
          <button
            type="button"
            disabled={!active.size}
            onClick={() => commit(new Set())}
          >
            Clear
          </button>
        </div>
      </div>
    </div>
  );
}
