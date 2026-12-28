import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";

export const scene = { width: 458, height: 390 };
export const params = {
  start: { value: "precursor", options: ["precursor", "lariat", "joined"] },
  firstExonLength: { value: 64, min: 16, max: 400, step: 8 },
  intronLength: { value: 120, min: 80, max: 800, step: 10 },
  lastExonLength: { value: 64, min: 16, max: 400, step: 8 },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
  tint: { color: "#10ba82" },
  sites: { value: "GU-AG", options: ["GU-AG", "GC-AG", "AU-AC"] },
};
export const demo = [
  ["move", 0.435, 0.4, 440],
  ["down"],
  ["move", 0.465, 0.302, 760],
  ["up"],
  ["wait", 710],
  ["down"],
  ["move", 0.465, 0.237, 640],
  ["up"],
  ["wait", 740],
  ["move", 0.46, 0.258, 290],
  ["down"],
  ["move", 0.396, 0.42, 1030],
  ["up"],
  ["wait", 540],
  ["click", 0.435, 0.4],
  ["wait", 1030],
  ["click", 0.46, 0.255],
  ["wait", 1130],
];
export const meta = {
  title: "Splice",
  gesture: "drag",
  ground: "dark",
  duration: 7400,
  tags: ["rna", "splicing"],
  author: { name: "Pierre Natiez", url: "https://x.com/tieepie", avatar: "https://unavatar.io/x/tieepie" },
  caption:
    "Fictional pre-mRNA: the intron loops into a lariat at its branch A, then the exons join.",
  keys: {
    ArrowUp: "next stage",
    ArrowDown: "previous stage",
    Home: "pre-mRNA",
    End: "spliced RNA",
    Enter: "play or rewind",
  },
};
const css = `
.spl-host{width:100%;height:100%;container-type:size;display:grid;place-items:center}
.spl-view{
 --ink:light-dark(#333333,#e5e5e5);
 --paper:light-dark(#fff,#000);
 --intron:oklch(from var(--tint) clamp(0.57,l,0.8) c h);
 --site:oklch(from var(--intron) clamp(0,(0.61 - l) * 1000,1) 0 0);
 color:var(--ink);font-family:"Inter biogl",Inter,"Helvetica Neue",Arial,sans-serif;
 -webkit-font-smoothing:antialiased;font-size:16px;letter-spacing:-0.025em;
 width:min(320px,92cqw,136cqh);container-type:inline-size;touch-action:pan-y;user-select:none;-webkit-user-select:none;
 cursor:grab;-webkit-tap-highlight-color:transparent;border-radius:12px;
}
.spl-view:active{cursor:grabbing}
.spl-view:focus-visible{outline:2px solid var(--ink);outline-offset:6px}
.spl-view svg{display:block;width:100%;overflow:visible;transition:scale 160ms ease}
.spl-view:hover svg{scale:1.012}
.spl-view:active svg{scale:1}
@media(prefers-reduced-motion:reduce){.spl-view svg{transition:none;scale:1!important}}
.spl-read{display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between;align-items:baseline;padding:16px 2px 8px;line-height:24px;font-size:14px;font-weight:500;letter-spacing:-0.01em;}
@container (max-width:260px){.spl-read{padding-top:8px;gap:0 6px}}
.spl-read span{white-space:nowrap;font-variant-numeric:tabular-nums;font-size:13px;font-weight:400;letter-spacing:0;color:color-mix(in srgb,var(--ink) 80%,transparent)}
`;
type Point = [number, number];
function neck(
  [x, y]: Point,
  [u, v]: Point,
  r: number,
  s: number,
  waist: number,
) {
  const d = Math.hypot(u - x, v - y);
  const angle = Math.atan2(v - y, u - x);
  const a = Math.sin(waist),
    b = Math.cos(waist);
  const h = (d - r * b - s * b) * 0.48;
  const start = r * b,
    end = d - s * b;
  const point = (t: number, z: number) =>
    [
      x + t * Math.cos(angle) - z * Math.sin(angle),
      y + t * Math.sin(angle) + z * Math.cos(angle),
    ].join(" ");
  const side = (sign: number) => [
    point(start, sign * r * a),
    point(start + h * a, sign * (r * a - h * b)),
    point(end - h * a, sign * (s * a - h * b)),
    point(end, sign * s * a),
  ];
  const [i, j, k, l] = side(1),
    [m, n, o, p] = side(-1);
  return `M${i} C${j} ${k} ${l} L${p} C${o} ${n} ${m} Z`;
}
function Chain({
  points,
  labels,
  color,
  ink,
}: {
  points: Point[];
  labels: string[];
  color: string;
  ink: string;
}) {
  const radius = points.map((_, i) => (labels[i] || i === 3 ? 16 : 14));
  return (
    <g fill={color}>
      {points.slice(1).map((pt, i) => (
        <path
          key={i}
          d={neck(
            points[i],
            pt,
            radius[i],
            radius[i + 1],
            1.08 + 0.07 * Math.sin(5 * i),
          )}
        />
      ))}
      {points.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={radius[i]} />
      ))}
      {labels.map(
        (text, i) =>
          text && (
            <text key={i} x={points[i][0]} y={points[i][1] + 5} fill={ink}>
              {text}
            </text>
          ),
      )}
    </g>
  );
}
const initial: Point[] = [
  [101, 148],
  [85, 116],
  [98, 85],
  [130, 74],
  [161, 87],
  [175, 117],
  [161, 148],
  [191, 158],
  [222, 145],
];
// The first and seventh sites meet while the last one remains attached downstream.
const closure: Point[] = [
  [109, 137],
  [86, 111],
  [96, 77],
  [128, 61],
  [160, 75],
  [169, 109],
  [145, 137],
  [180, 149],
  [217, 146],
];
const branch: Point[] = [
  [108, 108],
  [86, 81],
  [96, 48],
  [129, 35],
  [160, 50],
  [165, 84],
  [143, 108],
  [179, 123],
  [211, 141],
];
const transfer: Point[] = [
  [98, 91],
  [77, 65],
  [87, 34],
  [119, 22],
  [148, 35],
  [153, 66],
  [132, 91],
  [164, 104],
  [198, 97],
];
const free: Point[] = [
  [119, 85],
  [96, 57],
  [110, 27],
  [143, 16],
  [173, 34],
  [175, 65],
  [151, 85],
  [184, 95],
  [218, 80],
];
const startLeft: Point[] = [
  [16, 147],
  [44, 136],
  [70, 151],
];
const startRight: Point[] = [
  [252, 154],
  [276, 134],
  [304, 147],
];
const endLeft: Point[] = [
  [80, 151],
  [107, 135],
  [134, 151],
];
const endRight: Point[] = [
  [167, 147],
  [195, 140],
  [224, 152],
];
const clamp = (v: number) => Math.max(0, Math.min(1, v));
function between(from: Point[], to: Point[], t: number): Point[] {
  return from.map(([x, y], i) => [
    x + (to[i][0] - x) * t,
    y + (to[i][1] - y) * t,
  ]);
}
const cut = 0.32,
  join = 0.8;
function Ribbon({
  progress: p,
  bend,
  sites: [donor, acceptor],
}: {
  progress: number;
  bend: number;
  sites: string[];
}) {
  const fold = clamp(p / cut),
    lift = clamp((p - cut) / (0.5 - cut)),
    dock = clamp((p - 0.5) / (join - 0.5)),
    release = clamp((p - join) / (1 - join));
  const loop =
    p < cut
      ? between(initial, closure, fold)
      : p < 0.5
        ? between(closure, branch, lift)
        : p < join
          ? between(branch, transfer, dock)
          : between(transfer, free, release);
  loop.forEach((point, i) => {
    point[0] += bend * Math.max(0, 1 - Math.abs(i - 3) / 3);
  });
  const left = between(startLeft, endLeft, dock * dock);
  const right = between(startRight, endRight, dock);
  // Keep the 3′ end clear of the downstream exon until the second transfer.
  loop[8][1] -= Math.sin(dock * Math.PI) * 6;
  const exon = "var(--ink)";
  const lettering = "var(--paper)";
  return (
    <svg
      viewBox="0 0 320 178"
      aria-hidden="true"
      fontSize="13"
      textAnchor="middle"
      fontWeight="500"
    >
      <g fill="var(--intron)">
        {p < cut ? (
          <path d={neck(left[2], loop[0], 14, 16, 1 - 0.16 * fold)} />
        ) : (
          <path d={neck(loop[0], loop[6], 16, 16, 0.91 + 0.15 * lift)} />
        )}
        {p < join ? (
          <path d={neck(loop[8], right[0], 16, 14, 1 - 0.1 * dock)} />
        ) : (
          <path
            fill={exon}
            d={neck(left[2], right[0], 14, 14, 0.91 + 0.23 * release)}
          />
        )}
      </g>
      <Chain points={left} labels={["5′"]} color={exon} ink={lettering} />
      <Chain
        points={right}
        labels={["", "", "3′"]}
        color={exon}
        ink={lettering}
      />
      <Chain
        points={loop}
        labels={[donor, "", "", "", "", "", "A", "", acceptor]}
        color="var(--intron)"
        ink="var(--site)"
      />
      <g transform={`translate(${loop[3][0]} ${loop[3][1]})`}>
        <path
          d="M-6 -2H6 M-6 2H6"
          fill="none"
          stroke="var(--site)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

const stageIds = ["precursor", "lariat", "joined"] as const;
const stageOf = (p: number) => (p < cut ? 0 : p < join ? 1 : 2);
// Map the crown's vertical travel to the same knots as the drawing.
const travel = [
  0,
  initial[3][1] - closure[3][1],
  initial[3][1] - branch[3][1],
  initial[3][1] - transfer[3][1],
  initial[3][1] - free[3][1],
];
const progress = [0, cut, 0.5, join, 1];
function remap(value: number, from: number[], to: number[]) {
  const hi = from.findIndex((x) => x >= value);
  if (hi < 0) return to[to.length - 1];
  if (!hi) return to[0];
  const t = (value - from[hi - 1]) / (from[hi] - from[hi - 1]);
  return to[hi - 1] + t * (to[hi] - to[hi - 1]);
}
const stages = ["Pre-mRNA", "Lariat intermediate", "Spliced RNA"];
// The intron's end pairs, from about 99 % of mammalian introns to the rare minor ones (Burset et al., 2000).
const siteTypes = ["GU-AG", "GC-AG", "AU-AC"] as const;
type Props = {
  start?: (typeof stageIds)[number];
  sites?: (typeof siteTypes)[number];
  tint?: string;
  speed?: number;
  firstExonLength?: number;
  intronLength?: number;
  lastExonLength?: number;
  /** Called with the stage shown, to drive another view of the page. */
  onStageChange?: (stage: (typeof stageIds)[number]) => void;
};
export default function Splice(props: Props) {
  const { firstExonLength = 64, intronLength = 120, lastExonLength = 64 } = props;
  const lengths = [firstExonLength, intronLength, lastExonLength];
  // The counts are shown as given: an input outside the model is refused, never silently corrected.
  if (
    !lengths.every((n) => Number.isSafeInteger(n) && n > 0) ||
    intronLength < 80 ||
    !Number.isSafeInteger(firstExonLength + intronLength + lastExonLength)
  )
    return <span role="alert">Unsupported RNA lengths</span>;
  return <Timeline key={props.start} {...props} />;
}
function Timeline({
  start = "precursor",
  sites = "GU-AG",
  tint = "#10ba82",
  speed = 1,
  firstExonLength: first = 64,
  intronLength = 120,
  lastExonLength: last = 64,
  onStageChange,
}: Props) {
  const [position, setPosition] = useState({
    p: Math.max(0, stageIds.indexOf(start)) / 2,
    bend: 0,
  });
  const state = useRef(position);
  const frame = useRef(0);
  const rate = useRef(1);
  rate.current = Number.isFinite(speed) ? Math.max(0.5, Math.min(2, speed)) : 1;
  const destination = useRef(position.p);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    scale: number;
    origin: number;
    moved: boolean;
  } | null>(null);
  const { p, bend } = position;
  const stage = stageOf(p);
  const name = stages[stage];
  const count =
    stage === 1
      ? `${first} + ${last + intronLength}`
      : String(first + last + (stage === 0 ? intronLength : 0));
  const callback = useRef(onStageChange);
  callback.current = onStageChange;
  useEffect(() => {
    callback.current?.(stageIds[stage]);
  }, [stage]);
  function update(p: number, bend = 0) {
    state.current = { p: clamp(p), bend };
    setPosition(state.current);
  }
  function settle(goal: number, play = false) {
    cancelAnimationFrame(frame.current);
    destination.current = goal;
    let previous = performance.now(),
      elapsed = 0;
    const from = state.current;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      update(goal);
      return;
    }
    function step(now: number) {
      elapsed += Math.max(0, now - previous) * (play ? rate.current : 1);
      previous = now;
      const t = elapsed / 1000;
      const amount = play
        ? clamp(t / (0.42 + 0.4 * Math.abs(goal - from.p)))
        : 1 -
          Math.exp(-17 * t) * (Math.cos(9.54 * t) + 1.782 * Math.sin(9.54 * t));
      if (amount >= 0.9999) {
        update(goal);
        return;
      }
      const part = play ? 1 - (1 - amount) ** 1.35 : amount;
      update(from.p + (goal - from.p) * part, from.bend * (1 - amount));
      frame.current = requestAnimationFrame(step);
    }
    frame.current = requestAnimationFrame(step);
  }
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function release(e: PointerEvent, cancelled: boolean) {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    gesture.current = null;
    if (cancelled) settle(stageOf(g.origin) / 2);
    else if (!g.moved) settle(g.origin >= join ? 0 : 1, true);
    else settle(stageOf(state.current.p) / 2);
  }
  return (
    <div className="spl-host">
      <style>{css}</style>
      <div
        className="spl-view"
        style={{ "--tint": /^#([0-9a-f]{3}){1,2}$/i.test(tint) ? tint : "#10ba82" } as CSSProperties}
        role="slider"
        aria-label="RNA splicing, illustrative model"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={2}
        aria-valuenow={stage}
        aria-valuetext={name + ", " + count + " nucleotides"}
        tabIndex={0}
        onPointerDown={(e) => {
          if (e.button !== 0 || gesture.current) return;
          cancelAnimationFrame(frame.current);
          gesture.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            scale: e.currentTarget.getBoundingClientRect().width / 320,
            origin: p,
            moved: false,
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {}
        }}
        onPointerMove={(e) => {
          const g = gesture.current;
          if (!g || e.pointerId !== g.id) return;
          const dx = (e.clientX - g.x) / g.scale,
            dy = (g.y - e.clientY) / g.scale;
          const touch = e.pointerType === "touch";
          if (!g.moved && Math.hypot(dx, dy) < 3) return;
          // A finger that goes up or down is scrolling the page.
          if (!g.moved && touch && Math.abs(dx) < Math.max(8, Math.abs(dy))) return;
          g.moved = true;
          // So under a finger, a pull to the right folds the RNA too.
          const pull = touch ? dx + dy : dy;
          update(
            remap(remap(g.origin, progress, travel) + pull, travel, progress),
            16 * Math.tanh(dx / 16),
          );
        }}
        onPointerUp={(e) => release(e, false)}
        onPointerCancel={(e) => release(e, true)}
        onLostPointerCapture={(e) => release(e, true)}
        onKeyDown={(e) => {
          if (gesture.current || e.altKey || e.ctrlKey || e.metaKey) return;
          const next = clamp(destination.current + 0.5),
            previous = clamp(destination.current - 0.5);
          const keys: Record<string, number> = {
            ArrowUp: next,
            ArrowRight: next,
            ArrowDown: previous,
            ArrowLeft: previous,
            Home: 0,
            End: 1,
            " ": destination.current === 1 ? 0 : 1,
            Enter: destination.current === 1 ? 0 : 1,
          };
          if (Object.hasOwn(keys, e.key)) {
            e.preventDefault();
            settle(keys[e.key], true);
          }
        }}
      >
        <Ribbon
          progress={p}
          bend={bend}
          sites={(siteTypes.includes(sites) ? sites : "GU-AG").split("-")}
        />
        <div className="spl-read">
          {name}
          <span>{count} nt</span>
        </div>
      </div>
    </div>
  );
}
