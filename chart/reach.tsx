import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

export const meta = {
  title: "Reach",
  gesture: "hover",
  tags: ["pollen", "pipeline", "progress", "roadmap"],
  caption: "In flowering plants, a pollen tube grows only at its tip and leaves plugs of callose across the older part.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  keys: { ArrowRight: "next program", ArrowLeft: "previous program" },
  duration: 6780,
};
export const scene = { width: 344, height: 240 };
export const demo = [
  ["move", 0.02, 0.86, 0],
  ["wait", 1100],
  ["move", 0.5, 0.86, 500],
  ["wait", 500],
  ["move", 0.62, 0.68, 500],
  ["wait", 500],
  ["move", 0.72, 0.5, 500],
  ["wait", 500],
  ["move", 0.84, 0.32, 500],
  ["wait", 300],
  ["down"],
  ["wait", 80],
  ["up"],
  ["wait", 300],
  ["move", 0.9, 0.02, 600],
  ["wait", 900],
];
export const params = {
  tint: { color: "#a0a65c" },
  thickness: { value: 18, min: 14, max: 22, step: 1 },
  speed: { value: 1, min: 0.4, max: 2, step: 0.1 },
};

/** Followed by its name and detail when the list changes. */
export type Program = {
  name: string;
  /** A second line under the name. */
  detail?: string;
  /** Phases completed, plus the share done of the current one: 2.4 is 40% into the third phase. */
  reached: number;
  /** What is happening now, shown next to the phase. */
  status?: string;
};

const PHASES = ["Discovery", "Preclinical", "Phase 1", "Phase 2", "Phase 3"];
const PROGRAMS: Program[] = [
  { name: "BG-101", detail: "Psoriasis", reached: 4.45, status: "Enrolling" },
  { name: "BG-117", detail: "Lupus", reached: 3.3, status: "Dosing" },
  { name: "BG-204", detail: "Asthma", reached: 2.72, status: "Readout" },
  { name: "BG-310", detail: "Celiac", reached: 1.5, status: "Toxicology" },
];

const GAP = 26; // between two tubes, in px
const PACE = 0.52; // widths of the chart grown per second
const STREAM = 15; // px per second, for the grains of a tube that is awake

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size;     // of the row, in px
uniform float ratio, bottom, radius, phases, tip, seed, awake, faded, time, dark;
uniform vec3 tint;     // oklab
uniform int samples;
out vec4 color;
vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
// Round grains, at most one per cell, some cells empty.
float grains(vec2 p, float share, float r) {
  vec2 cell = floor(p);
  float h = hash(cell + 7.);
  vec2 at = .5 + .3 * (vec2(hash(cell + 3.), hash(cell + 11.)) * 2. - 1.);
  return step(h, share) * smoothstep(r, r * .45, length(fract(p) - at)) * (.5 + .5 * h / share);
}
vec4 tube(vec2 p) {
  // The path is fixed: only the tip moves.
  float path = size.y / 2. + 1. * sin(p.x * .017 + seed * 6.) + .3 * sin(p.x * .047 + seed * 11.);
  float y = p.y - path, v = y / radius;
  float s = tip - p.x; // distance behind the tip
  float dome = radius * 1.25;
  float half_ = s > dome ? radius : radius * sqrt(max(0., 1. - pow(1. - s / dome, 2.)));
  if (s <= 0. || abs(y) > half_) {
    float mark = 0.;
    float k = round(p.x / size.x * phases);
    float there = floor(k * size.x / phases);
    if (k > 0. && k < phases && p.x > tip + 5. && p.x >= there && p.x < there + 1. && abs(p.y - size.y / 2.) < 3.) mark = .24 - .1 * faded;
    return vec4(vec3(dark), 1) * mark;
  }
  float depth = s > dome ? radius - abs(y) : min(half_ - abs(y), length(vec2((s - dome) / 1.25, y)) < radius ? radius - length(vec2((s - dome) / 1.25, y)) : 0.);

  // One step quieter behind each plug.
  float width = size.x / phases;
  float plugs = floor((tip - 6.) / width) - floor(p.x / width);
  float age = pow(.6, max(plugs, 0.));
  float fresh = exp(-max(s - dome, 0.) / (radius * 5.));

  float streak = noise(vec2(p.x * .035 + seed * 40., y * .85 + seed * 9.)) * .6 + noise(vec2(p.x * .07, y * 1.9 + seed * 30.)) * .4 - .5;
  float clear = smoothstep(dome * 2.3, dome * 1.1, s + abs(y) * .5);
  float ink = .15 + .33 * age + .25 * fresh + streak * (.36 + .34 * age) * (1. - .8 * clear) - .1 * clear;

  // Grains run one way along the wall and the other way through the middle.
  float lane = floor(v * 3.5 + .5);
  float way = abs(lane) > 1.5 ? 1. : -1.2;
  float run = time * way * (.8 + .4 * hash(vec2(lane, seed)));
  ink += .34 * grains(vec2((p.x - run) / 3.6 + lane * 3.7, v * 3.5 + .5), .2 + .35 * fresh, .4) * (.3 + .7 * fresh) * (1. - clear) * age;

  // Vesicles crowd in a cone whose base is the tip.
  float cone = smoothstep(.25, -.15, abs(v) - .8 * (1. - s / (dome * 1.9))) * smoothstep(0., 2., s) * step(plugs, .5);
  ink += cone * (.1 + .06 * awake + (.34 + .12 * awake) * grains(vec2((p.x - tip - time * .5) / 1.6, y / 1.6 + 20.), .7, .55));

  // The wall, drawn heavier at the tip, and the plugs, drawn wider where they meet it.
  float wall = smoothstep(1.7 + .7 * clear, .5, depth);
  ink = mix(ink, .84 + .14 * fresh - .42 * (1. - age), wall);
  float k = round(p.x / width);
  float closing = smoothstep(3., 11., tip - k * width);
  float off = abs(p.x - k * width) - (.7 + .7 * v * v * v * v);
  if (k > 0. && k < phases) ink = mix(ink, .95 - .3 * (1. - age), smoothstep(.5, -.4, off) * step(1. - closing, abs(v) + .001));

  ink = clamp(ink * (1. + .08 * awake), 0., 1.08);
  float light = mix(.95 - .5 * ink, .25 + .66 * ink, dark) - v * .035;
  float chroma = mix(.3 + .75 * ink, .4 + .65 * ink - .8 * max(ink - .7, 0.), dark) * (1. - .75 * faded);
  float cover = (1. - .5 * faded) * smoothstep(0., .8, p.x);
  return vec4(rgb(vec3(light, tint.yz * chroma)), 1) * cover;
}
void main() {
  vec2 at = gl_FragCoord.xy - vec2(0, bottom);
  vec4 sum = vec4(0);
  for (int i = 0; i < samples * samples; i++) {
    vec2 p = (at - .5 + (vec2(i % samples, i / samples) + .5) / float(samples)) / ratio;
    sum += tube(vec2(p.x, size.y - p.y));
  }
  color = sum / float(samples * samples);
}`;

/** The color in OKLab. */
function oklab(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [16, 8, 0].map((k) => {
    const c = ((n >> k) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ] as const;
}

const UNIFORMS = ["size", "ratio", "bottom", "radius", "phases", "tip", "seed", "awake", "faded", "time", "dark", "tint", "samples"] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
type Tube = { order: number; reach: number; awake: number; faded: number; time: number };

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
/** A stable random number for each tube. */
const chance = (n: number) => (((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1) + 1) % 1;
/** One name per program, even when two of them look the same. */
function identify(programs: Program[]) {
  const all = programs.map((p) => `${p.name} ${p.detail ?? ""}`);
  return all.map((id, i) => (all.indexOf(id) === i ? id : `${id} ${i}`));
}

type Props = {
  programs?: Program[];
  phases?: string[];
  title?: string;
  /** The program shown when nothing is under the pointer. */
  defaultSelected?: number;
  onSelect?: (index: number | null) => void;
  /** Color of the tubes, as #rrggbb. */
  tint?: string;
  /** Of a tube, in px. */
  thickness?: number;
  speed?: number;
};

export default function Reach({
  programs = PROGRAMS,
  phases = PHASES,
  title = "Pipeline",
  defaultSelected = -1,
  onSelect,
  tint = "#a0a65c",
  thickness = 18,
  speed = 1,
}: Props) {
  const ids = identify(programs);
  const [selected, setSelected] = useState(ids[defaultSelected] ?? "");
  const [hovered, setHovered] = useState("");
  const [flat, setFlat] = useState(false); // plain bars, without WebGL2
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);

  const kept = ids.indexOf(selected);
  const active = ids.includes(hovered) ? ids.indexOf(hovered) : kept;
  const count = Math.max(1, phases.length);
  const row = thickness + GAP;
  const done = programs.map((p) => clamp(Number(p.reached) || 0, 0, phases.length));
  const current = done.map((reached) => Math.max(0, Math.ceil(reached) - 1));
  const shown = programs[active];
  const place = current[active] ?? 0;

  const now = { ids, goals: done.map((reached) => reached / count), count, active, tint, thickness, speed };
  const live = useRef({ ...now, wake: () => {} });
  useEffect(() => {
    Object.assign(live.current, now);
    live.current.wake();
  });

  // The phase in focus takes its place among the others, which make room for it.
  useEffect(() => {
    const node = head.current!;
    const labels = Array.from(node.querySelectorAll<HTMLElement>("[data-phase]"));
    const focus = node.querySelector<HTMLElement>("[data-now]")!;
    const status = focus.querySelector("small");
    const arrange = () => {
      const width = node.clientWidth;
      const step = width / count;
      const tight = labels.some((label) => label.scrollWidth > step - 6);
      if (status) status.style.maxWidth = `${width - focus.offsetWidth - 8}px`;
      const extra = status ? status.offsetWidth + 8 : 0;
      let start = clamp(step * place, 0, Math.max(0, width - focus.offsetWidth));
      // The name stays over its phase: without room on the right, the status goes before it, or both move left.
      const before = start + focus.offsetWidth + extra > width && start >= extra;
      if (!before) start = Math.min(start, Math.max(0, width - focus.offsetWidth - extra));
      if (status) status.style.cssText += before ? "left:auto;right:calc(100% + 8px)" : "left:calc(100% + 8px);right:auto";
      const from = start - (before ? extra : 0);
      const to = from + focus.offsetWidth + extra;
      if (shown) {
        focus.style.transitionProperty = focus.dataset.now === "on" ? "" : "opacity";
        focus.style.transform = `translateX(${Math.round(start)}px)`;
      }
      focus.dataset.now = shown ? "on" : "off";
      labels.forEach((label, i) => {
        label.style.maxWidth = tight ? "calc(50% - 5px)" : "";
        const spill = step * i + label.offsetWidth - width;
        const x = step * i - (spill > 1 ? spill : 0);
        label.style.translate = spill > 1 ? `${-spill}px` : "";
        const covered = shown && x < to + 10 && x + label.offsetWidth > from - 10;
        label.style.opacity = covered || (tight && i > 0 && i < labels.length - 1) ? "0" : "1";
      });
    };
    arrange();
    const resize = new ResizeObserver(arrange);
    for (const part of [node, ...labels]) resize.observe(part);
    return () => resize.disconnect();
  }, [shown, place, count, phases]);

  useEffect(() => {
    const node = canvas.current!;
    const gl = node.getContext("webgl2", { antialias: false })!;
    setFlat(!gl);
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let program: WebGLProgram;
    let at: Uniforms | null = null;
    let [frame, before, seen] = [0, 0, false];
    let tubes = new Map<string, Tube>();

    function build() {
      at = null;
      program = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
    }

    /** Asks whether the shader is ready instead of waiting for it, which would freeze the page. */
    function prepare() {
      const compiling = gl.getExtension("KHR_parallel_shader_compile");
      if (compiling && !gl.getProgramParameter(program, compiling.COMPLETION_STATUS_KHR)) return;
      gl.useProgram(program);
      at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as Uniforms;
    }

    function draw() {
      if (!at) return;
      const width = node.clientWidth;
      const height = state.thickness + GAP;
      const ratio = Math.min(3, devicePixelRatio || 1, 8192 / (height * tubes.size));
      const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
      if (node.width !== w || node.height !== h * tubes.size) [node.width, node.height] = [w, h * tubes.size];
      gl.uniform2f(at.size, width, height);
      gl.uniform1f(at.ratio, ratio);
      gl.uniform1f(at.radius, state.thickness / 2);
      gl.uniform1f(at.phases, state.count);
      gl.uniform1f(at.dark, getComputedStyle(node).color === "rgb(255, 255, 255)" ? 1 : 0);
      gl.uniform3f(at.tint, ...oklab(state.tint));
      gl.uniform1i(at.samples, ratio > 1.5 ? 3 : 5);
      let bottom = h * tubes.size;
      for (const tube of tubes.values()) {
        bottom -= h;
        gl.viewport(0, bottom, w, h);
        gl.uniform1f(at.bottom, bottom);
        gl.uniform1f(at.tip, tube.reach * width);
        gl.uniform1f(at.seed, chance(tube.order + 1));
        gl.uniform1f(at.awake, tube.awake);
        gl.uniform1f(at.faded, tube.faded);
        gl.uniform1f(at.time, tube.time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    /** One step in time for a tube. True once it no longer moves. */
    function grow(tube: Tube, i: number, dt: number) {
      const goal = state.goals[i];
      const [awake, faded] = [+(state.active === i), +(state.active >= 0 && state.active !== i)];
      if (calm.matches) {
        Object.assign(tube, { reach: goal, awake, faded });
        return true;
      }
      const gap = goal - tube.reach;
      // Each tube advances at its own pace, a little unevenly.
      const pace = PACE * (0.72 + 0.5 * chance(tube.order + 20)) * (1 + 0.45 * Math.sin(tube.reach * 75 + tube.order * 2));
      const there = Math.abs(gap) < 0.0004;
      tube.reach = there ? goal : tube.reach + clamp(gap * 5, -pace, pace) * dt;
      const ease = Math.min(1, dt * 12);
      tube.awake += (awake - tube.awake) * ease;
      tube.faded += (faded - tube.faded) * ease;
      tube.time += dt * STREAM * Math.max(tube.awake, clamp(gap * 12));
      return there && !awake && tube.awake < 0.004 && Math.abs(faded - tube.faded) < 0.004;
    }

    function tick(time: number) {
      frame = 0;
      if (gl.isContextLost()) return;
      if (!at) prepare();
      if (!at) return state.wake();
      const dt = Math.min(0.05, (time - before) / 1000) * state.speed;
      before = time;
      const fresh = (order: number) => ({ order, reach: 0, awake: 0, faded: 0, time: 0 });
      tubes = new Map(state.ids.map((id, i) => [id, tubes.get(id) ?? fresh(i)]));
      const moving = [...tubes.values()].filter((tube, i) => !grow(tube, i, dt));
      draw();
      if (seen && moving.length) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      before = performance.now();
      frame = requestAnimationFrame(tick);
    };

    build();
    const resize = new ResizeObserver(() => seen && draw());
    resize.observe(node);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const { signal } = mounted;
    const lost = (e: Event) => {
      e.preventDefault();
      setFlat(true);
    };
    const back = () => {
      build();
      setFlat(false);
    };
    node.addEventListener("webglcontextlost", lost, { signal });
    node.addEventListener("webglcontextrestored", back, { signal });
    node.addEventListener("transitionend", () => state.wake(), { signal }); // light and dark
    calm.addEventListener("change", () => state.wake(), { signal });
    window.addEventListener("resize", () => state.wake(), { signal }); // zoom, or a screen of another density
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      resize.disconnect();
      sight.disconnect();
      mounted.abort();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  function select(index: number) {
    setSelected(ids[index] ?? "");
    onSelect?.(index < 0 ? null : index);
  }
  function onKeyDown(e: KeyboardEvent, i: number) {
    root.current!.removeAttribute("data-hand");
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.repeat && e.key === "Enter") return e.preventDefault();
    const step = kept < 0 ? 0 : 1; // the first arrow shows the program that has the focus
    const keys: Record<string, number> = {
      ArrowDown: i + step,
      ArrowRight: i + step,
      ArrowUp: i - step,
      ArrowLeft: i - step,
      Home: 0,
      End: programs.length - 1,
      Escape: -1,
    };
    if (!Object.hasOwn(keys, e.key)) return;
    e.preventDefault();
    setHovered("");
    const to = e.key === "Escape" ? -1 : clamp(keys[e.key], 0, programs.length - 1);
    select(to);
    if (to >= 0) root.current!.querySelectorAll("button")[to].focus();
  }
  function onClick(e: MouseEvent<HTMLElement>, i: number) {
    select(kept === i ? -1 : i);
    // Safari does not focus a clicked button. The ring waits for a key.
    e.currentTarget.focus({ preventScroll: true });
    root.current!.toggleAttribute("data-hand", e.detail > 0);
  }

  return (
    <div
      className="rch-stage"
      onPointerMove={(e) => e.target === e.currentTarget && setHovered("")}
      onPointerLeave={() => setHovered("")}
    >
      <style>{`
.rch-stage{display:grid;place-items:center;width:100%;height:100%;--ink:light-dark(#17181a,#fff);--mute:color-mix(in srgb,var(--ink) 58%,transparent);color:var(--ink);font:500 14px/18px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased}
.rch-stage>div{position:relative;display:grid;grid-template-columns:fit-content(40%) minmax(0,1fr);width:min(100% - 32px,720px)}
.rch-stage :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:inherit}
.rch-title{box-sizing:border-box;min-width:76px;padding-right:12px;line-height:20px}
.rch-head{position:relative;height:26px;line-height:20px;white-space:nowrap}
.rch-head::before{content:"";display:block;width:240px;max-width:100%}
.rch-head span{position:absolute;left:0;top:0;transition:opacity 160ms,transform 320ms cubic-bezier(.22,1,.36,1)}
.rch-head [data-phase]{top:1px;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:400;letter-spacing:0;color:var(--mute)}
.rch-head [data-now]{max-width:100%;font-size:16px}
.rch-head [data-now]:has(small){max-width:60%}
.rch-head [data-now=off]{opacity:0}
.rch-head small{position:absolute;top:1px;font-size:13px;font-weight:400;color:var(--mute)}
.rch-stage button{appearance:none;position:relative;grid-column:1/-1;display:grid;grid-template-columns:subgrid;align-items:center;min-height:0;margin:0;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:13px;letter-spacing:inherit;text-align:left;cursor:pointer;outline:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:color 160ms}
.rch-stage>div:not([data-hand]) button:focus-visible::after{content:"";position:absolute;inset:0 -8px;border-radius:10px;outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:-2px}
.rch-stage button>span{min-width:0;padding-right:12px}
.rch-stage button small{font-size:12px;line-height:15px;font-weight:400;letter-spacing:0;color:var(--mute);transition:opacity 160ms}
.rch-stage [data-faded=true]{color:color-mix(in srgb,var(--ink) 38%,transparent)}
.rch-stage [data-faded=true] small{opacity:.6}
.rch-stage canvas{position:absolute;grid-column:2;left:0;bottom:0;width:100%;pointer-events:none;color:light-dark(#000,#fff);transition:color 1ms!important}
.rch-stage i{transition:clip-path 600ms cubic-bezier(.22,1,.36,1),opacity 160ms}
.rch-stage [data-faded=true] i{opacity:.35}
.rch-empty{grid-column:1/-1;margin:0;font-size:13px;font-weight:400;color:var(--mute)}
@media(prefers-reduced-motion:reduce){.rch-stage :is(span,button,small,i){transition:none}}
`}</style>
      <div ref={root} role="group" aria-label={title} onBlur={(e) => e.currentTarget.removeAttribute("data-hand")}>
        <b className="rch-title" aria-hidden="true">
          {title}
        </b>
        <div ref={head} className="rch-head" aria-hidden="true">
          {phases.map((phase, i) => (
            <span key={i} data-phase="" style={{ left: `${(i / count) * 100}%` }}>
              {phase}
            </span>
          ))}
          <span data-now="off">
            <b>{shown && phases[place]}</b>
            {shown?.status && <small>{shown.status}</small>}
          </span>
        </div>
        {programs.map((p, i) => (
          <button
            key={ids[i]}
            type="button"
            style={{ height: row }}
            tabIndex={i === Math.max(0, kept) ? 0 : -1}
            aria-pressed={kept === i}
            aria-label={[p.name, p.detail, `${Math.round((done[i] - current[i]) * 100)}%${phases[current[i]] ? ` of ${phases[current[i]]}` : ""}`, p.status]
              .filter(Boolean)
              .join(", ")}
            data-faded={active >= 0 && active !== i}
            onPointerMove={(e) => e.pointerType === "mouse" && setHovered(ids[i])}
            onClick={(e) => onClick(e, i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            <span>
              <b title={p.name}>{p.name}</b>
              {p.detail && <small>{p.detail}</small>}
            </span>
            {flat && <i style={bar(tint, thickness, count, done[i])} />}
          </button>
        ))}
        {!programs.length && <p className="rch-empty">No programs yet</p>}
        <canvas ref={canvas} aria-hidden="true" style={{ height: row * programs.length, visibility: flat ? "hidden" : "visible" }} />
      </div>
    </div>
  );
}

/** A tube as a plain bar, cut at each phase. */
function bar(tint: string, thickness: number, count: number, reached: number) {
  const plug = "linear-gradient(90deg,transparent calc(100% - 1px),light-dark(#0006,#fff9) 0)";
  return {
    height: thickness,
    background: `${plug} 0 0/${100 / count}% 100%,${tint}`,
    clipPath: `inset(0 ${100 - (100 * reached) / count}% 0 0 round 0 99px 99px 0)`,
  };
}
