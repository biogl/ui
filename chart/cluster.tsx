import { memo, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

export const meta = {
  title: "Cluster",
  tags: ["expression", "heatmap", "clustering"],
  caption:
    "Average linkage groups samples with similar gene expression profiles in this simulated example.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  gesture: "press",
  keys: { ArrowRight: "next sample", ArrowLeft: "previous sample" },
  ground: "dark",
  duration: 4200,
};
export const scene = { width: 458, height: 404 };
export const demo = [
  ["move", 0.42, 0.51],
  ["move", 0.5, 0.5, 420],
  ["click", 0.5, 0.5],
  ["wait", 1150],
  ["move", 0.327, 0.412, 540],
  ["wait", 620],
  ["move", 0.82, 0.38, 650],
  ["wait", 700],
];
export const params = {
  positive: { color: "#ffb643" },
  negative: { color: "#64afff" },
  speed: { value: 1, min: 0.6, max: 1.6, step: 0.1 },
};
// One sample per column. Rows must be aligned across samples and on a common signed scale.
type Matrix = readonly (readonly number[])[];
/** Simulated: four profiles, each shared by three samples, with a little noise. */
const example = [3, 8, 2, 11, 6, 0, 5, 10, 9, 1, 7, 4].map((phase, i) =>
  Array.from(
    { length: 15 },
    (_, j) =>
      Math.sin(j * 0.55 + (Math.floor(phase / 3) * Math.PI) / 2) +
      0.26 * Math.sin(i * 31 + j * 69),
  ),
);
type Branch = {
  leaves: number[];
  distance: number;
  children?: [Branch, Branch];
};
type Linkage = "average" | "complete" | "single";
/** Merges the two closest groups until one is left: the tree, and the order of its leaves. */
function layout(data: Matrix, linkage: Linkage) {
  const n = data.length;
  if (
    n < 2 ||
    n > 16 ||
    !data[0].length ||
    data[0].length > 24 ||
    data.some(
      (col) => col.length !== data[0].length || !col.every(Number.isFinite),
    )
  )
    throw new Error(
      "Cluster expects 2 to 16 samples of 1 to 24 finite values each.",
    );
  const max = Math.max(...data.flat().map(Math.abs)) || 1;
  const distances = data.map((a) =>
    data.map((b) => Math.hypot(...a.map((v, r) => v / max - b[r] / max))),
  );
  const pool: Branch[] = data.map((_, i) => ({ leaves: [i], distance: 0 }));
  while (pool.length > 1) {
    let left = 0,
      right = 1,
      closest = Infinity;
    for (let i = 0; i < pool.length; i++)
      for (let j = i + 1; j < pool.length; j++) {
        const pairs = pool[i].leaves.flatMap((x) =>
          pool[j].leaves.map((y) => distances[x][y]),
        );
        const d =
          linkage === "complete"
            ? Math.max(...pairs)
            : linkage === "single"
              ? Math.min(...pairs)
              : pairs.reduce((sum, v) => sum + v, 0) / pairs.length;
        if (d < closest) {
          closest = d;
          left = i;
          right = j;
        }
      }
    const a = pool[left],
      b = pool[right];
    pool[left] = {
      leaves: [...a.leaves, ...b.leaves],
      distance: closest,
      children: [a, b],
    };
    pool.splice(right, 1);
  }
  const root = pool[0],
    step = 288 / n;
  const branches: { path: string; fraction: number; leaves: number[] }[] = [];
  function draw(node: Branch): [number, number] {
    if (!node.children)
      return [(root.leaves.indexOf(node.leaves[0]) + 0.5) * step, 0];
    const [a, b] = node.children.map(draw);
    const fraction = node.distance / (root.distance || 1);
    const y = -fraction * 48;
    branches.push({
      path: "M" + a + "V" + y + "H" + b[0] + "V" + b[1],
      fraction,
      leaves: node.leaves,
    });
    return [(a[0] + b[0]) / 2, y];
  }
  draw(root);
  return { step, max, branches, order: root.leaves };
}
/** The height of the grid, whatever its number of rows. The drawing is 288 by 246. */
const ROWS = 165;
const id = (n: number) => String(n + 1).padStart(2, "0");
const clamp = (n: number, end: number) => Math.max(0, Math.min(end, n));

type ColumnProps = {
  values: readonly number[];
  label: string;
  left: number;
  step: number;
  max: number;
  duration: number;
  positive: string;
  negative: string;
  lit: boolean;
  /** The row being read, if it is in this column. */
  row?: number;
};
/** One sample. Memoized: reading a cell only draws the columns it leaves and enters. */
const Column = memo(function Column({
  values,
  label,
  left,
  step,
  max,
  duration,
  positive,
  negative,
  lit,
  row,
}: ColumnProps) {
  const height = ROWS / values.length;
  return (
    <g
      style={{
        transform: `translateX(${left}px)`,
        transition: `transform ${duration}ms cubic-bezier(.42,0,.24,1)`,
      }}
    >
      <g className="bcl-strip">
        {values.map((v, j) => (
          <rect
            key={j}
            x="1"
            y={j * height}
            width={step - 2}
            height={height - 2}
            rx="1.8"
            fill={v > 0 ? positive : v < 0 ? negative : "currentColor"}
            opacity={0.18 + 0.81 * Math.pow(Math.abs(v) / max, 0.75)}
          />
        ))}
        {row !== undefined && (
          <rect
            x=".6"
            y={row * height - 0.4}
            width={step - 1.2}
            height={height - 1.2}
            rx="1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
          />
        )}
      </g>
      <text
        x={step / 2}
        y="181"
        fill={lit ? "currentColor" : "var(--soft)"}
        textAnchor="middle"
        fontSize="11"
      >
        {label}
      </text>
    </g>
  );
});

type Props = {
  /** One list of values per sample, genes in the same order, on a common signed scale. */
  matrix?: Matrix;
  /** Names shown when a cell is read. */
  samples?: string[];
  genes?: string[];
  /** How far apart two groups are: the mean, the largest or the smallest distance between their samples. */
  linkage?: Linkage;
  positive?: string;
  negative?: string;
  speed?: number;
  onChange?: (clustered: boolean) => void;
};
export default function Cluster({
  matrix = example,
  samples,
  genes,
  linkage = "average",
  positive = "#ffb643",
  negative = "#64afff",
  speed = 1,
  onChange,
}: Props) {
  const { step, max, branches, order } = useMemo(
    () => layout(matrix, linkage),
    [matrix, linkage],
  );
  const [sorted, setSorted] = useState(false);
  const [probe, setProbe] = useState<{ sample: number; row: number } | null>(
    null,
  );
  const grid = useRef<SVGSVGElement>(null);
  const finger = useRef<number | null>(null);
  const rows = matrix[0].length;
  const duration = 560 / Math.max(0.2, speed);
  function toggle() {
    setProbe(null);
    const cols = grid.current?.querySelectorAll<SVGGElement>(".bcl-strip");
    if (
      cols &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      cols.forEach((col, i) => {
        const distance = (order.indexOf(i) - i) * (sorted ? -1 : 1);
        if (!distance) return;
        const lift = Math.sign(distance) * (3 + Math.abs(distance) * 0.8);
        const start = getComputedStyle(col).transform;
        col.getAnimations().forEach((animation) => animation.cancel());
        const text = col.nextElementSibling;
        if (text) {
          const opacity = getComputedStyle(text).opacity;
          text.getAnimations().forEach((animation) => animation.cancel());
          text.animate(
            [
              { opacity },
              { opacity: 0, offset: 0.21 },
              { opacity: 0, offset: 0.65 },
              { opacity: 1 },
            ],
            { duration },
          );
        }
        col.animate(
          [
            {
              transform: start === "none" ? "translateY(0px) scaleX(1)" : start,
            },
            {
              transform: "translateY(" + lift + "px) scaleX(.48)",
              offset: 0.44,
            },
            { transform: "translateY(0px) scaleX(1)" },
          ],
          {
            duration:
              duration * (0.96 + (0.04 * Math.abs(distance)) / matrix.length),
            easing: "ease-in-out",
          },
        );
      });
    }
    setSorted(!sorted);
    onChange?.(!sorted);
  }

  function read(sample: number, row: number) {
    if (sample !== probe?.sample || row !== probe.row)
      setProbe({ sample, row });
  }
  function point(e: PointerEvent) {
    // A finger that moves up or down scrolls the page: it reads only once it goes sideways.
    if (e.pointerType === "touch") {
      if (finger.current === null) return;
      if (Math.abs(e.clientX - finger.current) > 8) finger.current = Infinity;
      if (finger.current !== Infinity) return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) * matrix.length) / box.width);
    const y = (((e.clientY - box.top) * 246) / box.height - 59) / ROWS;
    if (x >= 0 && x < matrix.length && y >= 0 && y < 1)
      read(sorted ? order[x] : x, Math.floor(y * rows));
    else if (e.pointerType !== "touch") setProbe(null);
  }
  function key(e: KeyboardEvent) {
    const move = {
      ArrowRight: [1, 0],
      ArrowLeft: [-1, 0],
      ArrowDown: [0, 1],
      ArrowUp: [0, -1],
      Escape: null,
    }[e.key];
    if (move === undefined) return;
    e.preventDefault();
    if (!move) return setProbe(null);
    if (!probe) return read(sorted ? order[0] : 0, 0);
    const at = sorted ? order.indexOf(probe.sample) : probe.sample;
    const next = clamp(at + move[0], matrix.length - 1);
    read(sorted ? order[next] : next, clamp(probe.row + move[1], rows - 1));
  }

  const merge =
    sorted && probe
      ? branches.find((branch) => branch.leaves.includes(probe.sample))
      : null;
  const cell = probe && matrix[probe.sample]?.[probe.row];
  const readout =
    probe && cell != null
      ? [
          matrix === example && "Demo",
          samples?.[probe.sample] ?? `Sample ${id(probe.sample)}`,
          genes?.[probe.row] ?? `Gene ${id(probe.row)}`,
          (cell > 0 ? "+" : "") + cell.toFixed(2).replace("-", "\u2212"),
        ]
          .filter(Boolean)
          .join("   ")
      : "";
  return (
    <div className="bcl-host">
      <style>{`
.bcl-host{display:grid;place-items:center;container-type:size;width:100%;height:100%;font:500 13px/18px Inter,"Helvetica Neue",Arial,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none;--soft:light-dark(#606164,#aaa)}
.bcl-frame{width:min(288px,90cqw,calc((100cqh - 72px)*1.17));position:relative;margin-bottom:26px}
.bcl-host button{display:block;color:inherit;cursor:pointer;background:none;padding:0;border:0;font:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.bcl-host button:focus-visible{outline:2px solid currentColor;outline-offset:4px}
.bcl-host .bcl-grid{touch-action:pan-y}
.bcl-grid{width:100%;border-radius:4px;position:relative}
.bcl-grid svg{display:block;width:100%;overflow:visible}
.bcl-strip{transform-box:fill-box;transform-origin:center}
.bcl-rail{position:relative;display:flex;width:218px;max-width:100%;margin:8px auto 0;height:34px;border-radius:20px;align-items:center;background:color-mix(in srgb,currentColor 6%,transparent)}
.bcl-rail:before{content:"";position:absolute;inset:2px auto 2px 2px;width:calc(50% - 2px);background:light-dark(#fff,#363636);border-radius:20px;transition:transform 320ms cubic-bezier(.22,.82,.22,1)}
.bcl-rail[data-sorted=true]:before{transform:translateX(100%)}
.bcl-rail button{position:relative;width:50%;height:100%;color:var(--soft);border-radius:20px;transition:color 150ms ease}
.bcl-rail button[aria-pressed=true]{color:inherit}
.bcl-read{position:absolute;left:50%;transform:translateX(-50%);white-space:pre;top:calc(100% + 6px);color:var(--soft);font-size:12px}
@container(max-height:315px){.bcl-frame{width:min(288px,90cqw,calc((100cqh - 84px)*1.17))}.bcl-rail{margin-top:5px}}
@media(prefers-reduced-motion:reduce){.bcl-host *,.bcl-rail:before{animation:none!important;transition:none!important}}
`}</style>
      <div className="bcl-frame">
        <button
          className="bcl-grid"
          type="button"
          aria-label={
            (matrix === example ? "Simulated " : "") +
            "gene expression. Group samples by similarity"
          }
          aria-pressed={sorted}
          onClick={toggle}
          onPointerDown={(e) => {
            finger.current = e.pointerType === "touch" ? e.clientX : null;
          }}
          onPointerMove={point}
          onPointerCancel={() => {
            finger.current = null;
          }}
          onPointerLeave={(e) => {
            // what a finger read stays once it is lifted
            if (e.pointerType !== "touch") setProbe(null);
          }}
          onBlur={() => setProbe(null)}
          onKeyDown={key}
        >
          <svg aria-hidden="true" viewBox="0 0 288 246" ref={grid}>
            <g transform="translate(0 59)">
              <g
                transform="translate(0,-7)"
                stroke="var(--soft)"
                strokeWidth="1.15"
                fill="none"
                strokeLinejoin="round"
                strokeLinecap="round"
              >
                {branches.map(({ path, fraction, leaves }, i) => (
                  <path
                    key={i}
                    d={path}
                    stroke={
                      merge &&
                      leaves.every((sample) => merge.leaves.includes(sample))
                        ? "currentColor"
                        : "var(--soft)"
                    }
                    style={{
                      opacity: sorted ? 0.88 : 0,
                      transition:
                        "opacity " +
                        (sorted ? 160 : 65) +
                        "ms ease " +
                        (sorted ? duration * (0.84 + 0.14 * fraction) : 0) +
                        "ms, stroke 120ms ease",
                    }}
                  />
                ))}
              </g>
              {matrix.map((values, i) => (
                <Column
                  key={i}
                  values={values}
                  label={id(i)}
                  left={(sorted ? order.indexOf(i) : i) * step}
                  step={step}
                  max={max}
                  duration={duration}
                  positive={positive}
                  negative={negative}
                  lit={probe?.sample === i || !!merge?.leaves.includes(i)}
                  row={probe?.sample === i ? probe.row : undefined}
                />
              ))}
            </g>
          </svg>
        </button>
        <div className="bcl-rail" data-sorted={sorted}>
          {["Sample order", "Clustered"].map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={sorted === !!i}
              onClick={() => {
                if (sorted !== !!i) toggle();
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="bcl-read" aria-live="polite">
          {readout}
        </div>
      </div>
    </div>
  );
}
