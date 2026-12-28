import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent } from "react";

export const meta = {
  title: "Arcmap",
  gesture: "press",
  tags: ["apoptosis", "bh3", "bcl-2"],
  keys: {
    ArrowRight: "next molecule",
    ArrowLeft: "previous molecule",
    Home: "first molecule",
    End: "last molecule",
  },
  caption:
    "Arcs join BH3 peptides to truncated BCL-2 family proteins, human or mouse, bound in vitro below the chosen IC50.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 7200,
};
export const scene = { width: 458, height: 404 };
export const demo = [
  ["move", 0.42, 0.27],
  ["move", 0.247, 0.46, 1100],
  ["wait", 580],
  ["move", 0.28, 0.65, 780],
  ["wait", 300],
  ["move", 0.39, 0.73, 480],
  ["wait", 520],
  ["move", 0.65, 0.71, 650],
  ["click", 0.65, 0.71],
  ["wait", 700],
  ["move", 0.5, 0.5, 450],
  ["down"],
  ["move", 0.425, 0.5, 680],
  ["up"],
  ["wait", 760],
];
export const params = {
  gene: {
    value: "BCL2L11",
    options: [
      "BCL2L11",
      "BBC3",
      "Bmf",
      "BAD",
      "BIK",
      "HRK",
      "BID",
      "PMAIP1",
      "BCL2",
      "BCL2L1",
      "BCL2L2",
      "Mcl1",
    ],
  },
  accent: { color: "#ff804c" },
  curve: { value: 0.44, min: 0.18, max: 0.68, step: 0.01 },
};

type Molecule = { name: string; gene: string; mouse?: boolean };
/** One IC50 in nM per target, in the same order. null: above 100,000 nM, the highest dose tested. */
type Peptide = Molecule & { ic50: (number | null)[] };
type Props = {
  /** Down the left side. The circle has room for eight. */
  peptides?: Peptide[];
  /** Down the right side. The circle has room for five. */
  targets?: Molecule[];
  /** The gene selected first. */
  gene?: string;
  accent?: string;
  /** How far the arcs keep from the center, from 0 to 1. */
  curve?: number;
  onChange?: (gene: string) => void;
};

// Competition for a BIM peptide, by surface plasmon resonance. Chen et al. 2005,
// doi:10.1016/j.molcel.2004.12.030, as listed in table 1 of doi:10.1038/cddis.2013.436.
// Species: patent WO2005075645A1, by the same group.
const TARGETS: Molecule[] = [
  { name: "Bcl-2", gene: "BCL2" },
  { name: "Bcl-xL", gene: "BCL2L1" },
  { name: "Bcl-w", gene: "BCL2L2" },
  { name: "Mcl-1", gene: "Mcl1", mouse: true },
];
const PEPTIDES: Peptide[] = [
  { name: "BIM", gene: "BCL2L11", ic50: [2.6, 4.6, 4.3, 2.4] },
  { name: "PUMA", gene: "BBC3", ic50: [3.3, 6.3, 5.1, 5] },
  { name: "BMF", gene: "Bmf", mouse: true, ic50: [3, 9.7, 9.8, 1100] },
  { name: "BAD", gene: "BAD", ic50: [16, 5.3, 30, null] },
  { name: "BIK", gene: "BIK", ic50: [850, 43, 12, 1700] },
  { name: "HRK", gene: "HRK", ic50: [320, 3.7, 49, 370] },
  { name: "BID", gene: "BID", ic50: [6800, 82, 40, 2100] },
  { name: "NOXA", gene: "PMAIP1", ic50: [null, null, null, 24] },
];
const CUTOFFS = [10, 50, 100, 1000];

/* The drawing is 312 by 220, around this center. */
const CX = 156,
  CY = 110;
/** Where the molecules stand, in degrees. Another number of them spreads along the same curve. */
const LEFT = [-105, -130, -151, -170, -190, -209, -230, -255];
const RIGHT = [-62, -21, 21, 62];
/** The names on the left are evenly spaced, from this height over this span. */
const TOP = 16,
  SPAN = 188;

const share = (i: number, count: number) => (count > 1 ? i / (count - 1) : 0.5);
function along(curve: number[], t: number) {
  const at = t * (curve.length - 1),
    i = Math.min(curve.length - 2, Math.floor(at));
  return curve[i] + (curve[i + 1] - curve[i]) * (at - i);
}
function point(degrees: number, radius: number) {
  const t = (degrees * Math.PI) / 180;
  return [CX + radius * Math.cos(t), CY + radius * Math.sin(t)];
}

/** Every molecule on the circle, with its angle and the place of its name. */
function place(peptides: Peptide[], targets: Molecule[]) {
  const left = peptides.map((molecule, i) => {
    const t = share(i, peptides.length),
      angle = along(LEFT, t),
      x = point(angle, 94)[0];
    return {
      ...molecule,
      right: false,
      angle,
      x: 312 - x + (x > 86 ? 6 : 0),
      y: TOP + SPAN * t,
    };
  });
  const right = targets.map((molecule, i) => {
    const angle = along(RIGHT, share(i, targets.length)),
      steep = Math.abs(angle) > 45;
    return {
      ...molecule,
      right: true,
      angle,
      x: point(angle, 99)[0] + (steep ? 10 : 0),
      y: point(angle, steep ? 94 : 79.5)[1],
    };
  });
  return [...left, ...right];
}

/** The pairs below the cutoff. Each one has a tick of its own at both ends. */
function join(
  nodes: ReturnType<typeof place>,
  peptides: Peptide[],
  cutoff: number,
  curve: number,
) {
  const rows = peptides.length,
    columns = nodes.length - rows;
  const pairs = peptides.flatMap(({ ic50 }, i) =>
    ic50
      .slice(0, columns)
      .flatMap((value, j) =>
        value !== null && value < cutoff ? [{ i, j: rows + j }] : [],
      ),
  );
  // Degrees between two ticks, less when there are more molecules to fit.
  const steps = [
    -Math.min(4.9, 150 / Math.max(1, rows - 1) / (columns + 0.3)),
    Math.min(4.7, 124 / Math.max(1, columns - 1) / (rows + 0.7)),
  ];
  return pairs.map((pair) => {
    const ends = [pair.i, pair.j].map((node, side) => {
      const own = pairs.filter((p) => (side ? p.j : p.i) === node);
      const angle =
        nodes[node].angle +
        (own.indexOf(pair) - (own.length - 1) / 2) * steps[side];
      return { node, angle };
    });
    const [a, b] = ends.map((end) => end.angle);
    const facing = Math.cos(((a - b) * Math.PI) / 360) ** 4;
    const radius = 70 * (curve + (1 - curve) * facing * 0.68);
    return {
      ...pair,
      d: `M${point(a, 70)}C${point(a, radius)} ${point(b, radius)} ${point(b, 70)}`,
      ticks: ends.map(({ node, angle }) => ({
        node,
        at: `translate(${point(angle, 73)}) rotate(${angle + 90})`,
      })),
    };
  });
}

const Arrow = ({ back = false }: { back?: boolean }) => (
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
    <path d={back ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
  </svg>
);

export default function Arcmap({
  peptides = PEPTIDES,
  targets = TARGETS,
  gene = "BCL2L11",
  accent = "#ff804c",
  curve = 0.44,
  onChange,
}: Props) {
  const rows = peptides.length;
  const nodes = useMemo(() => place(peptides, targets), [peptides, targets]);
  const total = nodes.length;
  const first = Math.max(
    0,
    nodes.findIndex((node) => node.gene === gene),
  );
  const [chosen, setChosen] = useState(first);
  const [preview, setPreview] = useState<number | null>(null);
  const [level, setLevel] = useState(2);
  const cutoff = CUTOFFS[level];
  const active = Math.min(preview ?? chosen, total - 1);
  const press = useRef<{
    id: number;
    x: number;
    from: number;
    at: number;
    touch: boolean;
    sliding: boolean;
  } | null>(null);

  useEffect(() => {
    setChosen(first);
    setPreview(null);
  }, [first]);

  const links = useMemo(
    () => join(nodes, peptides, cutoff, curve),
    [nodes, peptides, cutoff, curve],
  );

  function select(i: number) {
    setPreview(null);
    if (i === chosen) return;
    setChosen(i);
    onChange?.(nodes[i].gene);
  }
  const wrap = (i: number) => ((i % total) + total) % total;

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") select(wrap(active - 1));
    else if (e.key === "ArrowRight" || e.key === "ArrowDown")
      select(wrap(active + 1));
    else if (e.key === "Home") select(0);
    else if (e.key === "End") select(total - 1);
    else if (e.key === "Escape") setPreview(null);
    else if (e.key === " " || e.key === "Enter") select(active);
    else return;
    e.preventDefault();
  }

  /** The molecule under the pointer. None in the middle, where the arcs cross. */
  function hit(e: PointerEvent<HTMLDivElement>) {
    const name = (e.target as Element).closest("[data-index]");
    if (name) return Number(name.getAttribute("data-index"));
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 312,
      y = ((e.clientY - box.top) / box.height) * 220;
    const radius = Math.hypot(x - CX, y - CY);
    if (radius < 61) return null;
    if (radius > 91 && x < CX) {
      const row = Math.round(((y - TOP) / SPAN) * (rows - 1));
      return Math.max(0, Math.min(rows - 1, row));
    }
    let nearest: number | null = null,
      best = 60;
    nodes.forEach((node, i) => {
      if (node.right !== x >= CX) return;
      const [nx, ny] = point(node.angle, 90),
        distance = Math.hypot(x - nx, y - ny);
      if (distance < best) [best, nearest] = [distance, i];
    });
    return nearest;
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary) return;
    const p = press.current;
    if (p) {
      const dx = e.clientX - p.x;
      if (Math.abs(dx) > 7) p.sliding = true;
      if (p.sliding) {
        p.at = wrap(p.from + Math.round(dx / 17));
        return setPreview(p.at);
      }
      if (p.touch) return; // it may still be a scroll
    }
    const i = hit(e);
    e.currentTarget.style.cursor = i === null ? "ew-resize" : "pointer";
    if (i === null) return;
    if (p) p.at = i;
    setPreview(i);
  }

  function release() {
    press.current = null;
    setPreview(null);
  }

  /** The IC50 of the active molecule with another one, undefined on the same side. */
  function measure(i: number) {
    if (nodes[i].right === nodes[active].right) return undefined;
    const value =
      peptides[Math.min(active, i)].ic50[Math.max(active, i) - rows];
    return { text: value === null ? ">100k" : String(value), value };
  }

  const current = nodes[active];
  const role =
    (current.mouse ? "Mouse " : "") +
    (current.right
      ? current.mouse
        ? "target"
        : "Target protein"
      : "BH3 peptide");
  const bound = links.filter((l) => l.i === active || l.j === active).length;
  const spoken = nodes.flatMap(({ name }, i) => {
    const m = measure(i);
    return m
      ? [`${name} ${m.value === null ? "above 100,000" : m.value} nM`]
      : [];
  });

  return (
    <div className="arm-host">
      <style>{css}</style>
      <div className="arm-panel" style={{ "--color": accent } as CSSProperties}>
        <div className="arm-head">
          BH3 binding
          <div className="arm-nav arm-limit">
            <button
              type="button"
              aria-label="Lower IC50 cutoff"
              aria-disabled={level === 0}
              onClick={() => setLevel(Math.max(0, level - 1))}
            >
              <Arrow back />
            </button>
            <span>IC₅₀ &lt; {cutoff} nM</span>
            <button
              type="button"
              aria-label="Raise IC50 cutoff"
              aria-disabled={level === CUTOFFS.length - 1}
              onClick={() => setLevel(Math.min(CUTOFFS.length - 1, level + 1))}
            >
              <Arrow />
            </button>
          </div>
        </div>
        <div
          className="arm-chart"
          role="slider"
          aria-label="BH3 peptides on the left and target proteins on the right, IC50 in nanomolar"
          aria-valuemin={1}
          aria-valuemax={total}
          aria-valuenow={active + 1}
          aria-valuetext={`${current.name}, ${current.gene}, ${role}, ${bound} below cutoff. ${spoken.join(", ")}`}
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerMove={onPointerMove}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            const from = hit(e) ?? active,
              touch = e.pointerType === "touch";
            press.current = {
              id: e.pointerId,
              x: e.clientX,
              from,
              at: from,
              touch,
              sliding: false,
            };
            if (!touch) setPreview(from);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => {
            const p = press.current;
            if (p?.id !== e.pointerId) return;
            press.current = null;
            select(p.at);
          }}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onPointerLeave={() => !press.current && setPreview(null)}
        >
          <svg className="arm-map" viewBox="0 0 312 220" aria-hidden="true">
            <g fill="none" strokeWidth="1.5" strokeLinecap="round">
              {links.map(({ i, j, d }) => (
                <path key={`${i}-${j}`} className="arm-link" d={d} />
              ))}
              {links.map(({ i, j, d }) => (
                <path
                  key={`${i}-${j}-lit`}
                  className="arm-lit"
                  data-on={i === active || j === active}
                  d={d}
                />
              ))}
            </g>
            {links.map(({ i, j, ticks }) =>
              ticks.map(({ node, at }) => (
                <rect
                  key={`${i}-${j}-${node}`}
                  className="arm-bar"
                  data-index={node}
                  data-on={i === active || j === active}
                  transform={at}
                  x="-2.1"
                  y="-13"
                  width="4.2"
                  height="13"
                  rx="2.1"
                />
              )),
            )}
          </svg>
          {nodes.map(({ name, right, x, y }, i) => {
            const m = measure(i);
            return (
              <div
                key={i}
                className="arm-node"
                data-index={i}
                data-right={right}
                data-main={i === active}
                data-on={!!m && m.value !== null && m.value < cutoff}
                style={{
                  [right ? "left" : "right"]: `${(x / 312) * 100}%`,
                  top: `${(y / 220) * 100}%`,
                }}
              >
                {name}
                {m && <small>{m.text}</small>}
              </div>
            );
          })}
        </div>
        <div className="arm-foot">
          <div aria-live="polite">
            {current.gene}
            <span>
              {role} · {bound}/{current.right ? rows : total - rows}
            </span>
          </div>
          <div className="arm-nav">
            <button
              type="button"
              aria-label="Previous molecule"
              onClick={() => select(wrap(active - 1))}
            >
              <Arrow back />
            </button>
            <span>{current.name}</span>
            <button
              type="button"
              aria-label="Next molecule"
              onClick={() => select(wrap(active + 1))}
            >
              <Arrow />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const css = `
.arm-host{width:100%;height:100%;display:grid;place-items:center;container-type:size;font:500 14px/18px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.arm-panel{width:min(344px,97cqw);padding:16px;box-sizing:border-box;border-radius:20px;--paper:light-dark(#fff,#262626);--ink:light-dark(#17181a,#fff);--mid:light-dark(#68696c,#aaa);background:var(--paper);color:var(--ink);font-variant-numeric:tabular-nums}
.arm-head,.arm-foot{display:flex;align-items:center;justify-content:space-between}
.arm-head{font-size:16px;letter-spacing:-.01em}
.arm-nav{display:flex;align-items:center;justify-content:space-between;font-size:13px;border-radius:20px;background:color-mix(in srgb,currentColor 6%,transparent);font-variant-numeric:tabular-nums}
.arm-nav button{background:none;color:inherit;cursor:pointer;width:30px;height:30px;display:grid;place-items:center;padding:0;border:none;border-radius:50%;touch-action:manipulation}
.arm-nav button[aria-disabled=true]{opacity:.35;cursor:default}
.arm-nav button:not([aria-disabled=true]):hover{background:color-mix(in srgb,currentColor 8%,transparent)}
.arm-host :focus-visible{outline:2px solid currentColor;outline-offset:1px}
.arm-limit{min-width:151px}
.arm-chart{position:relative;margin:8px auto;width:100%;max-width:calc((100cqh - 118px) * 1.418);aspect-ratio:312/220;container-type:inline-size;touch-action:pan-y;border-radius:8px}
.arm-map{display:block;width:100%;height:100%;overflow:visible}
.arm-link{stroke:color-mix(in srgb,currentColor 10%,transparent)}
.arm-lit{stroke:var(--color);opacity:0;transition:opacity 135ms ease}
.arm-lit[data-on=true]{opacity:1}
.arm-bar{fill:color-mix(in srgb,var(--ink) 46%,var(--paper));transition:fill 135ms ease}
.arm-bar[data-on=true]{fill:var(--color)}
.arm-node{position:absolute;transform:translateY(-50%);white-space:nowrap;line-height:1;font-size:clamp(10.5px,4.05cqw,13px);color:var(--mid);cursor:pointer;letter-spacing:-.01em}
.arm-node[data-right=false]{text-align:right}
.arm-node[data-on=true]{color:var(--ink)}
.arm-node[data-main=true]{color:light-dark(#b43f15,var(--color))}
.arm-node small{position:absolute;top:100%;left:0;font-size:clamp(9px,3.55cqw,11px);font-weight:400;color:var(--mid);margin-top:1px}
.arm-node[data-right=false] small{left:auto;right:calc(100% + 1.2cqw);top:50%;transform:translateY(-50%);margin-top:0}
.arm-foot{font-size:13px;line-height:16px}
.arm-foot span{display:block;color:var(--mid);font-size:12px;font-weight:400}
.arm-foot .arm-nav{width:128px}
.arm-foot .arm-nav span{font-size:13px;color:var(--ink);font-weight:500}
@container(max-height:322px){.arm-panel{padding:8px 13px}.arm-chart{margin:2px auto;max-width:calc((100cqh - 104px) * 1.418)}}
@media(prefers-reduced-motion:reduce){.arm-host *{transition:none!important}}
`;
