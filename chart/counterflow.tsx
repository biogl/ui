import { memo, useMemo, useId, useState, useRef, useEffect } from "react";

export const meta = {
  title: "Counterflow",
  gesture: "drag",
  tags: ["gills", "oxygen", "physiology"],
  keys: {
    ArrowRight: "move right",
    ArrowLeft: "move left",
    Home: "water inlet",
    End: "water outlet",
  },
  caption:
    "Linear O₂ pressure model of fish gill counterflow versus hypothetical parallel flow, with illustrative data and motion.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 5500,
};
export const demo = [
  ["move", 0.5, 0.62],
  ["down"],
  ["move", 0.76, 0.62, 560],
  ["up"],
  ["wait", 380],
  ["click", 0.72, 0.205],
  ["wait", 660],
  ["move", 0.76, 0.62, 260],
  ["down"],
  ["move", 0.23, 0.62, 800],
  ["up"],
  ["wait", 440],
  ["click", 0.56, 0.205],
  ["wait", 630],
];
export const scene = { width: 458, height: 320 };
export const params = {
  transfer: { value: 1.6, min: 0.6, max: 2.4, step: 0.1 },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
  water: { color: "#529fff" },
  blood: { color: "#ff474f" },
};
type Props = {
  transfer?: number;
  speed?: number;
  water?: string;
  blood?: string;
  defaultPosition?: number;
  onChange?: (position: number, parallel: boolean) => void;
};
// Bars are 3 wide and 5 apart, so their edges fall on whole pixels.
const span = 265,
  pitch = 5,
  bars = span / pitch + 1,
  height = 100;
// Steady linear exchange. Blood enters at the opposite end in counterflow.
function profile(x: number, parallel: boolean, transfer: number) {
  const a = transfer,
    b = 1.5 * a,
    k = parallel ? a + b : a - b;
  const integral = (t: number) => -Math.expm1(-k * t) / k;
  const inletGap = parallel ? 16 : 16 / (1 + b * integral(1));
  const water = 20 - a * inletGap * integral(x);
  const gap = inletGap * Math.exp(-k * x);
  return { water, blood: water - gap, gap };
}
// Interpolate the graphic only during the comparison switch.
function sample(x: number, mix: number, a: number) {
  const first = profile(x, false, a);
  const second = profile(x, true, a);
  const water = first.water + (second.water - first.water) * mix;
  const blood = first.blood + (second.blood - first.blood) * mix;
  return { water, blood, gap: water - blood };
}
const level = (v: number) => 16 + (20 - v) * 4.25;
const format = (v: number) => v.toFixed(1);
const Streams = memo(function Streams({
  water,
  blood,
  parallel,
  mix,
  a,
}: {
  water: string;
  blood: string;
  parallel: boolean;
  mix: number;
  a: number;
}) {
  const uid = useId();
  const profiles = useMemo(
    () =>
      Array.from({ length: bars }, (_, i) => ({
        start: profile(i / (bars - 1), false, a),
        end: profile(i / (bars - 1), true, a),
      })),
    [a],
  );
  let upper = "",
    lower = "";
  const gaps = profiles.map(({ start, end }, i) => {
    const top = level(start.water + (end.water - start.water) * mix);
    const bottom = level(start.blood + (end.blood - start.blood) * mix);
    const x = i * pitch;
    upper += "M" + x + " " + (top - 1.5) + "v-12";
    lower += "M" + x + " " + (bottom + 1.5) + "v12";
    return <rect key={i} x={x - 1.5} width="3" y={top} height={bottom - top} />;
  });
  return (
    <g>
      <defs>
        <linearGradient id={uid} x1="0" x2="0" y1="0" y2="1">
          <stop stopColor={water} />
          <stop offset=".5" stopColor={water} stopOpacity=".08" />
          <stop offset=".52" stopColor={blood} stopOpacity=".08" />
          <stop offset="1" stopColor={blood} />
        </linearGradient>
        <linearGradient
          id={uid + "-wave"}
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="100"
          spreadMethod="repeat"
        >
          <stop stopColor="white" />
          <stop offset=".22" stopColor="white" stopOpacity=".73" />
          <stop offset=".42" stopColor="white" />
        </linearGradient>
        {[false, true].map((second, i) => (
          <mask
            key={i}
            id={uid + "-flow" + i}
            maskUnits="userSpaceOnUse"
            x="-2"
            y="0"
            width="268"
            height={height}
          >
            <rect
              className="cfl-wave"
              style={{
                animationDirection: second && !parallel ? "reverse" : "normal",
              }}
              x="-104"
              width="376"
              height={height}
              fill={"url(#" + uid + "-wave)"}
            />
          </mask>
        ))}
      </defs>
      <g fill={"url(#" + uid + ")"} opacity=".64">
        {gaps}
      </g>
      <g fill="none" strokeWidth="3" strokeLinecap="round">
        <path stroke={water} d={upper} mask={"url(#" + uid + "-flow0)"} />
        <path stroke={blood} d={lower} mask={"url(#" + uid + "-flow1)"} />
      </g>
    </g>
  );
});
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
// Both dots share one outline. The two arcs meet tangentially at the waist.
function markerShape(radius: number, half: number) {
  const r = radius;
  if (half >= r || half === 0) {
    const dot = (y: number) =>
      `M${-r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
    return half === 0 ? dot(0) : dot(-half) + dot(half);
  }
  const bend = 2 * (r - half);
  const dy = (half * bend) / (r + bend);
  const dx = r * Math.sqrt(1 - (half / (r + bend)) ** 2);
  return `M${-dx} ${-dy} A${r} ${r} 0 1 1 ${dx} ${-dy}
    A${bend} ${bend} 0 0 0 ${dx} ${dy}
    A${r} ${r} 0 1 1 ${-dx} ${dy}
    A${bend} ${bend} 0 0 0 ${-dx} ${-dy}Z`;
}

function Probe({
  x,
  upper,
  lower,
}: {
  x: number;
  upper: number;
  lower: number;
}) {
  const gap = lower - upper;
  const t = Math.max(0, Math.min(1, (gap - 2) / 6));
  const merge = 1 - t * t * (3 - 2 * t);
  const half = (gap * (1 - merge)) / 2;
  const radius = 2.5;
  return (
    <g
      className="cfl-marker"
      transform={`translate(${x} ${(upper + lower) / 2})`}
    >
      <path d={markerShape(radius + 2, half)} fill="var(--paper)" />
      <path d={markerShape(radius, half)} fill="var(--ink)" />
    </g>
  );
}
export default function Counterflow({
  transfer = 1.6,
  speed = 1,
  water = "#529fff",
  blood = "#ff474f",
  defaultPosition = 50,
  onChange,
}: Props) {
  const [position, setPosition] = useState(() => clamp(defaultPosition));
  const before = useRef(position);
  const [parallel, setParallel] = useState(false);
  const a = Math.max(0.6, Math.min(2.4, transfer));
  const [mix, setMix] = useState(0);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const values = sample(position / 100, mix, a);
  // Show the difference at the same precision as the two visible pressures.
  const difference =
    Number(format(values.water)) - Number(format(values.blood));
  const delta = values.gap < 0.1 ? "<0.1" : format(difference);
  const x = (position * span) / 100;
  const y1 = level(values.water),
    y2 = level(values.blood);
  function choose(mode: boolean) {
    if (mode === parallel) return;
    setParallel(mode);
    cancelAnimationFrame(frame.current);
    const start = performance.now(),
      goal = Number(mode);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) setMix(goal);
    else {
      function tick(now: number) {
        const t = Math.max(
          0,
          Math.min(1, ((now - start) * Math.max(0.5, speed)) / 520),
        );
        setMix(mix + (goal - mix) * t * t * (3 - 2 * t));
        if (t < 1) frame.current = requestAnimationFrame(tick);
      }
      frame.current = requestAnimationFrame(tick);
    }
    onChange?.(position, mode);
  }
  return (
    <div className="cfl-root">
      <style>{`
.cfl-root{width:100%;height:100%;display:grid;place-items:center}
.cfl-tool{width:min(310px,98%);box-sizing:border-box;padding:14px 16px;border-radius:20px;--paper:light-dark(#fff,#262626);--ink:light-dark(#181819,#fff);--dim:color-mix(in srgb,var(--ink) 60%,var(--paper));background:var(--paper);color:var(--ink);font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-0.02em;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.cfl-head{display:flex;align-items:center;justify-content:space-between}
.cfl-modes{position:relative;display:flex;padding:2px;background:light-dark(#f1f1f0,#191919);border-radius:18px}
.cfl-modes button{appearance:none;position:relative;border:0;color:var(--dim);line-height:18px;font-family:inherit;font-weight:400;font-size:13px;letter-spacing:-0.02em;cursor:pointer;background:none;padding:0;width:72px;height:28px;border-radius:16px}
.cfl-modes button:first-child{width:94px}
.cfl-modes button[aria-pressed=true]{color:var(--ink)}
.cfl-modes:before{content:"";position:absolute;inset:2px auto 2px 2px;width:94px;border-radius:16px;background:var(--paper);transition:transform 320ms cubic-bezier(.22,.85,.25,1),width 320ms cubic-bezier(.22,.85,.25,1)}
.cfl-modes[data-parallel=true]:before{transform:translateX(94px);width:72px}
.cfl-values{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;margin-top:8px}
.cfl-values>div{min-width:88px;white-space:nowrap}
.cfl-values>div:last-of-type{justify-self:end}
.cfl-probe{position:relative;margin-top:6px}
.cfl-range{position:absolute;inset:0;width:100%;height:100%;padding:0;margin:0;appearance:none;background:transparent;cursor:ew-resize;touch-action:pan-y;border-radius:8px}
.cfl-range::-webkit-slider-thumb{appearance:none;width:4.676259%;height:100%;background:transparent}
.cfl-range::-moz-range-thumb{width:4.676259%;height:100%;background:transparent;border:none}
.cfl-wave{animation:cfl-pass var(--pulse) linear infinite}
@keyframes cfl-pass{to{transform:translateX(100px)}}
.cfl-delta{grid-area:1/2;align-self:start;margin-top:27px;text-align:center;color:light-dark(#767676,#9b9b9b);font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap;}
.cfl-tool:has(input:is(:active,:focus-visible)) .cfl-delta{color:var(--dim)}
@media(prefers-reduced-motion:reduce){.cfl-tool *,.cfl-modes:before{transition:none!important;animation:none!important}}

.cfl-number{font-size:30px;line-height:36px;font-variant-numeric:tabular-nums;letter-spacing:-0.04em;}
.cfl-unit{color:var(--dim);font-size:13px;margin-left:4px;font-weight:400;}
.cfl-key{display:flex;align-items:center;gap:6px;color:var(--dim);font-size:13px;font-weight:400;}
.cfl-key i{display:block;width:8px;height:8px;border-radius:3px}
.cfl-plot{display:block;width:100%;cursor:ew-resize;touch-action:pan-y;overflow:visible}
.cfl-tool :focus-visible{outline:2px solid currentColor;outline-offset:3px}
`}</style>
      <div
        className="cfl-tool"
        style={
          {
            "--pulse": 1.55 / speed + "s",
          } as React.CSSProperties
        }
      >
        <div className="cfl-head">
          <span>Gill O₂ model</span>
          <div className="cfl-modes" data-parallel={parallel}>
            {["Counterflow", "Parallel"].map((label, i) => (
              <button
                type="button"
                key={label}
                aria-pressed={parallel === !!i}
                onClick={() => choose(!!i)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="cfl-values">
          {[
            { label: "Water", value: values.water, color: water },
            { label: "Blood", value: values.blood, color: blood },
          ].map(({ label, value, color }, i) => (
            <div key={label}>
              <div className="cfl-key">
                <i style={{ background: color }} />
                {label}
                <svg
                  width="16"
                  height="12"
                  viewBox="0 0 16 12"
                  aria-hidden="true"
                >
                  <path
                    d="M1 6H14 M10 2L14 6 10 10"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                    transform={i && !parallel ? "rotate(180 8 6)" : undefined}
                  />
                </svg>
              </div>
              <span className="cfl-number">{format(value)}</span>
              <span className="cfl-unit">kPa</span>
            </div>
          ))}
          <span className="cfl-delta">Δ {delta} kPa</span>
        </div>
        <div className="cfl-probe">
          <svg
            aria-hidden="true"
            className="cfl-plot"
            viewBox={"-6.5 0 278 " + height}
          >
            <Streams
              water={water}
              blood={blood}
              a={a}
              parallel={parallel}
              mix={mix}
            />
            <path
              d={"M" + x + " 0V" + height}
              stroke="var(--ink)"
              strokeWidth="2"
            />
            <Probe x={x} upper={y1} lower={y2} />
          </svg>
          <input
            type="range"
            min={0}
            max={100}
            step="any"
            value={position}
            className="cfl-range"
            aria-label="Position along water flow"
            aria-valuetext={
              Math.round(position) +
              "%, water " +
              format(values.water) +
              " kPa, blood " +
              format(values.blood) +
              " kPa"
            }
            onPointerDown={() => (before.current = position)}
            // The page took the finger to scroll: the probe goes back where it was.
            onPointerCancel={() => {
              setPosition(before.current);
              onChange?.(before.current, parallel);
            }}
            // Safari leaves a clicked range unfocused, and the arrow keys with it.
            onPointerUp={(e) => e.currentTarget.focus({ preventScroll: true })}
            onChange={(e) => {
              const next = Math.round(Number(e.currentTarget.value) * 10) / 10;
              setPosition(next);
              onChange?.(next, parallel);
            }}
          />
        </div>
      </div>
    </div>
  );
}
