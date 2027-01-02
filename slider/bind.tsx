import { useEffect, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export const meta = {
  title: "Bind",
  gesture: "drag",
  keys: {
    Enter: "hold to push",
    Space: "hold to push",
    ArrowRight: "one step closer",
    ArrowLeft: "one step back",
    Escape: "let go",
  },
  tags: ["enzyme", "binding", "confirm", "form"],
  caption: "Binding can reshape an enzyme and its partner until they fit, though here the change starts before they touch.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 7400,
};
export const scene = { width: 320, height: 160 };
export const demo = [
  ["move", 0.14, 0.53, 500],
  ["wait", 200],
  ["down"],
  ["move", 0.5, 0.54, 1100],
  ["wait", 350],
  ["up"],
  ["wait", 750],
  ["move", 0.14, 0.53, 350],
  ["down"],
  ["move", 0.44, 0.54, 900],
  ["move", 0.74, 0.54, 1000],
  ["up"],
  ["wait", 200],
  ["move", 0.6, 0.92, 500],
  ["wait", 1000],
];
export const params = {
  label: { value: "Slide to send", options: ["Slide to send", "Slide to confirm", "Slide to sign"] },
  tint: { color: "#c9b458" },
  threshold: { value: 0.85, min: 0.6, max: 0.95, step: 0.05 },
  width: { value: 288, min: 260, max: 304, step: 4 },
};

const HEIGHT = 52;
const INSET = 4;
const RADIUS = HEIGHT / 2 - INSET;
const SEAM = 50; // from the back of the handle to the line where both parts meet
const POCKET = 54; // from that line to the right end
const CLOSED = 156; // width once confirmed
const PITCH = 2.9; // between dots, in px
const STEPS = 32; // segments along each contour

// Contours from top to bottom, as control points around the seam. FIT is the one both end up with.
const HANDLE = [[4, -36], [8, -27], [12, -20], [16, -13], [19, -6], [20, 1], [18, 8], [14, 15], [10, 21], [5, 28], [0, 36]];
const HOLLOW = [[-1, -36], [-1, -28], [-1, -21], [2, -14], [7, -7], [11, 0], [11, 7], [7, 14], [1, 21], [0, 28], [0, 36]];
const FIT = [[-4, -36], [-4, -27], [5, -22], [18, -18], [19, -7], [3, -1], [-14, 3], [-12, 13], [2, 17], [8, 25], [8, 36]];
// How far each point overreaches halfway, before it settles into the fit.
const HANDLE_REACH = [0, 0, 6, 13, 14, 14, 4, -5, -6, 0, 0];
const HOLLOW_REACH = [0, 0, 6, 8, 2, -8, -14, -15, -12, -3, 0];

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 handle[${STEPS + 1}], hollow[${STEPS + 1}]; // where each point is, and how far it moved
uniform vec4 body; // left, right, half height, density
uniform vec3 tint, deep;
uniform float corner, sealed, fused, flow;
out vec4 color;
float capsule(vec2 p, float left, float right, float r) {
  return r - length(p - vec2(clamp(p.x, left + r, max(right - r, left + r)), ${HEIGHT / 2}.));
}
// Signed distance to a contour, positive on its left, and how far the matter here was carried along.
vec3 contour(vec4 c[${STEPS + 1}], vec2 p) {
  float best = 1e9, side = 1., total = .05;
  vec2 carried = vec2(0);
  for (int i = 0; i < ${STEPS}; i++) {
    vec2 pa = p - c[i].xy, ba = c[i + 1].xy - c[i].xy;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    vec2 q = pa - ba * h;
    float d = dot(q, q);
    if (d < best) { best = d; side = ba.x * pa.y - ba.y * pa.x; }
    float w = 1. / (d + 36.);
    carried += w * mix(c[i].zw, c[i + 1].zw, h);
    total += w;
  }
  return vec3(sqrt(best) * sign(side), carried / total);
}
// The smaller of two depths, with the corner between them rounded off.
float meet(float a, float b) {
  float h = max(corner - abs(a - b), 0.) / corner;
  return min(a, b) - h * h * corner * .25;
}
void main() {
  vec2 p = gl_FragCoord.xy / body.w;
  p.y = ${HEIGHT}. - p.y;
  vec3 a = contour(handle, p), b = contour(hollow, p);
  float left = meet(capsule(p, body.x, 9999., body.z), a.x);
  float right = meet(capsule(p, -9999., body.y, body.z), -b.x);
  // Once in contact both parts share one contour: a slight smooth union leaves no gap along it.
  float k = .01 + 4. * sealed, h = max(k - abs(left - right), 0.) / k;
  float whole = capsule(p, body.x, body.y, body.z);
  float depth = mix(min(max(left, right) + h * h * k * .25, whole), whole, fused);
  float mine = clamp(.5 + (left - right + 90. * fused * fused) * body.w * .5, 0., 1.);
  // The dots sit on a grid laid on each part at rest, so they travel and crowd with the matter.
  vec2 moved = (mine > .5 ? a.yz : b.yz) * (1. - fused);
  vec2 rest = p - vec2(mine > .5 ? body.x : body.y, 0) - moved;
  mat2 stretch = mat2(dFdx(rest), -dFdy(rest)) * body.w;
  vec2 cell = vec2(rest.x + rest.y, rest.x - rest.y) / ${PITCH};
  cell = (floor(cell) + .5 - cell) * ${PITCH / 2};
  vec2 away = vec2(cell.x + cell.y, cell.x - cell.y);
  if (abs(determinant(stretch)) > .05) away = inverse(stretch) * away;
  float strain = smoothstep(2., 20., length(moved));
  float low = (p.y - ${HEIGHT / 2}.) / body.z; // a little more shade underneath
  float shade = 1. - smoothstep(0., mix(15. + 5. * low, 8., fused), depth);
  float seam = min(abs(a.x), abs(b.x)), turn = fract(flow);
  float ripple = exp(-pow((seam - 44. * turn) / 6., 2.)) * smoothstep(0., .15, turn) * smoothstep(1., .75, turn);
  float radius = .1 + .74 * shade + (.34 * strain + .4 * ripple) * (1. - fused);
  radius = min(radius, .98) * mix(1., smoothstep(0., .25, shade), fused);
  float dot_ = clamp((radius - length(away)) * body.w + .5, 0., 1.) * step(.02, radius);
  vec3 paint = mix(mix(deep, mix(deep, tint, .55), dot_), mix(tint, deep, dot_ * .72), mine);
  float cover = clamp(depth * body.w + .5, 0., 1.);
  color = vec4(paint, 1) * cover;
}`;

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/** How far the handle can go in a control this wide, in px. */
const way = (full: number) => Math.max(40, full - 2 * INSET - SEAM - POCKET);

/** A contour for a given closeness, smoothed, as x, y and how far each has moved from its shape at rest. `lead` makes one end answer first. */
function bend(from: number[][], reach: number[], near: number, lead: (s: number) => number, dx: number, squash = 0) {
  const points = from.map(([x, y], i) => {
    const t = smooth((near - 0.08 - 0.2 * lead(i / 10)) / 0.66);
    const px = mix(x, FIT[i][0], t) + 4 * t * (1 - t) * reach[i];
    const py = mix(y, FIT[i][1], t);
    return [px + squash + dx, py + HEIGHT / 2, px + squash - x, py - y];
  });
  const out = new Float32Array((STEPS + 1) * 4);
  for (let i = 0; i <= STEPS; i++) {
    const at = (i / STEPS) * (points.length - 3);
    const k = Math.min(points.length - 4, Math.floor(at));
    const u = at - k;
    const w = [(1 - u) ** 3 / 6, (3 * u ** 3 - 6 * u * u + 4) / 6, (-3 * u ** 3 + 3 * u * u + 3 * u + 1) / 6, u ** 3 / 6];
    for (let axis = 0; axis < 4; axis++) out[i * 4 + axis] = w.reduce((sum, v, j) => sum + v * points[k + j][axis], 0);
  }
  return out;
}

const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);

type Phase = "rest" | "held" | "bound" | "done";
type Signal = "grab" | "release" | "bind" | "click" | "resolve" | "reject" | "reset";
// Only a held handle can bind, so letting go twice never confirms twice.
const NEXT: Record<Phase, Partial<Record<Signal, Phase>>> = {
  rest: { grab: "held", click: "bound" },
  held: { release: "rest", bind: "bound", click: "bound" },
  bound: { resolve: "done", reject: "rest" },
  done: { reset: "rest" },
};

type Props = {
  /** Called once both parts are bound. Resolve to confirm, reject to let go. Without it, the control only pretends. */
  onConfirm?: () => void | Promise<void>;
  label?: string;
  pendingLabel?: string;
  doneLabel?: string;
  failedLabel?: string;
  /** Color of the handle, as #rrggbb. The rest is derived from it. */
  tint?: string;
  /** Share of the way after which the pocket takes the handle. */
  threshold?: number;
  disabled?: boolean;
  /** Milliseconds before a confirmed control is ready again. 0 keeps it confirmed. */
  reset?: number;
  /** Largest width, in px. It shrinks with the room it has. */
  width?: number;
};

/** Stands in for your own request: it waits and sends nothing. */
const pretend = () => wait(1100);

export default function Bind({
  onConfirm = pretend,
  label = "Slide to send",
  pendingLabel = "Sending",
  doneLabel = "Confirmed",
  failedLabel = "Not sent, try again",
  tint = "#c9b458",
  threshold = 0.85,
  disabled = false,
  reset = 2000,
  width = 288,
}: Props) {
  const [phase, send] = useReducer((now: Phase, signal: Signal) => NEXT[now][signal] ?? now, "rest");
  const [failed, setFailed] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const press = useRef<{ id: number; x: number; from: number } | null>(null);
  const live = useRef({ phase, tint, threshold, onConfirm, x: 0, hand: 0, push: 0, hover: 0, exact: false, wake: () => {} });

  useEffect(() => {
    Object.assign(live.current, { phase, tint, threshold, onConfirm });
    live.current.wake();
  }, [phase, tint, threshold, onConfirm]);

  useEffect(() => {
    if (!disabled) return;
    live.current.hover = 0;
    release();
  }, [disabled]);

  useEffect(() => {
    if (phase !== "bound") return;
    let gone = false;
    setFailed(false);
    const contact = wait(520);
    const answer = Promise.resolve().then(() => live.current.onConfirm());
    answer.then(() => "resolve" as const, () => "reject" as const).then(async (signal) => {
      await contact;
      if (gone) return;
      setFailed(signal === "reject");
      send(signal);
    });
    return () => {
      gone = true;
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "done" || !reset) return;
    const timer = setTimeout(() => send("reset"), reset);
    return () => clearTimeout(timer);
  }, [phase, reset]);

  useEffect(() => {
    const [node, box] = [canvas.current!, root.current!];
    const gl = node.getContext("webgl2", { antialias: false });
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let program: WebGLProgram;
    let at: Record<string, WebGLUniformLocation | null> | null = null;
    let [frame, last, seen] = [0, 0, true];
    let [speed, close, closing, trail, flow] = [0, 0, 0, 0, 0];

    function build() {
      if (!gl) return;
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

    const compiling = () => !!gl && !at && !gl.isContextLost();

    /** Asks whether the shader is ready instead of waiting for it, which would freeze the page. */
    function prepare() {
      const parallel = gl!.getExtension("KHR_parallel_shader_compile");
      if (parallel && !gl!.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return;
      gl!.useProgram(program);
      const names = ["handle", "hollow", "body", "tint", "deep", "corner", "sealed", "fused", "flow"];
      at = Object.fromEntries(names.map((name) => [name, gl!.getUniformLocation(program, name)]));
    }

    function draw() {
      const full = box.offsetWidth;
      if (!full) return;
      const dark = getComputedStyle(node).color === "rgb(255, 255, 255)";
      const travel = way(full);
      const x = clamp(state.x);
      const back = INSET + travel * x;
      const half = Math.min(CLOSED, full) / 2;
      const set = (name: string, value: number, unit = "") => box.style.setProperty(name, value.toFixed(3) + unit);
      set("--back", back, "px");
      set("--track", mix(0, full / 2 - half + 1, clamp(close)), "px");
      set("--label", smooth((0.96 - x) / 0.04) * smooth(1 - close * 4));
      set("--bound", smooth((x - 0.96) / 0.04) * smooth(1 - close * 3));
      set("--closed", smooth((close - 0.55) / 0.45));
      box.toggleAttribute("data-flat", !gl || gl.isContextLost());
      if (compiling()) prepare();
      if (!gl || !at || gl.isContextLost()) return;

      const density = Math.min(4, Math.max(1, devicePixelRatio) * 2);
      const pixels = [Math.round(full * density), HEIGHT * density];
      if (node.width !== pixels[0] || node.height !== pixels[1]) [node.width, node.height] = pixels;
      gl.viewport(0, 0, pixels[0], pixels[1]);
      const left = mix(back - trail, full / 2 - half, close);
      const right = mix(full - INSET, full / 2 + half, close);
      const seam = mix(back + SEAM, full / 2, close);
      const goal = mix(INSET + travel + SEAM, full / 2, close);
      const main = rgb(state.tint);
      const gray = (main[0] + main[1] + main[2]) / 3;
      const deep = main.map((v, i) => mix(gray, v, 0.45) * [1.05, 0.96, 1][i] * (dark ? 0.36 : 0.25));
      gl.uniform4fv(at.handle, bend(HANDLE, HANDLE_REACH, x, (s) => s, seam, Math.min(0, state.x) * 90));
      gl.uniform4fv(at.hollow, bend(HOLLOW, HOLLOW_REACH, x, (s) => 1 - s, goal));
      gl.uniform4f(at.body, left, right, mix(RADIUS, HEIGHT / 2, clamp(close)), density);
      gl.uniform3fv(at.tint, main);
      gl.uniform3fv(at.deep, deep);
      gl.uniform1f(at.corner, 0.01 + 15 * smooth((1 - x) / 0.3));
      gl.uniform1f(at.sealed, smooth((x - 0.985) / 0.015));
      gl.uniform1f(at.fused, smooth(close));
      gl.uniform1f(at.flow, flow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** One small step in time. True once everything has settled. */
    function relax(dt: number) {
      const held = state.phase === "held";
      const bound = !held && state.phase !== "rest";
      const pull = held ? 0.05 * smooth((state.hand - state.threshold + 0.2) / 0.2) : 0;
      // The parts only come apart once the closed form has opened again.
      const goal = bound || close > 0.3 ? 1 : held ? state.hand + pull : 0.03 * state.hover;
      const before = state.x;
      if (held && state.exact) {
        state.x = goal;
        speed += ((goal - before) / dt - speed) * Math.min(1, dt * 40);
      } else {
        const [stiffness, damping] = bound ? [330, 33] : held ? [380, 36] : [190, 17];
        speed += ((goal - state.x) * stiffness - speed * damping) * dt;
        state.x += speed * dt;
        if (bound && state.x > 1) [state.x, speed] = [1, 0];
      }
      // The soft back of the handle lags behind the hand.
      trail += (clamp(speed * 7, -5, 12) * clamp(state.x * 8) - trail) * Math.min(1, dt * 18);
      const shut = state.phase === "done" ? 1 : 0;
      closing += ((shut - close) * 120 - closing * 20) * dt;
      close += closing * dt;
      const waiting = state.phase === "bound" && state.x > 0.98;
      const rest = Math.ceil(flow - 0.001);
      if (waiting) flow += dt * 0.9;
      else flow = rest - flow < 0.004 ? 0 : flow + Math.min(rest - flow, dt * Math.max(0.3, (rest - flow) * 6));
      const moving = Math.abs(goal - state.x) + Math.abs(speed) * 0.1 + Math.abs(shut - close) + Math.abs(closing) * 0.1;
      return moving < 0.001 && Math.abs(trail) < 0.05 && !flow && !waiting;
    }

    function tick(time: number) {
      frame = 0;
      const dt = Math.min(0.05, (time - last) / 1000);
      last = time;
      if (state.phase === "held") {
        state.hand = clamp(state.hand + state.push * dt * 0.75);
        if (state.hand >= state.threshold) {
          state.push = 0;
          send("bind");
        }
      }
      let settled = calm.matches;
      if (settled) {
        state.x = { rest: 0, held: state.hand, bound: 1, done: 1 }[state.phase];
        close = +(state.phase === "done");
        [speed, closing, trail, flow] = [0, 0, 0, 0];
      }
      for (let k = 0; k < 6 && !settled && dt > 0; k++) settled = relax(dt / 6);
      draw();
      if (seen && (!settled || state.push || compiling())) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      last = performance.now() - 8;
      frame = requestAnimationFrame(tick);
    };

    build();
    state.wake();
    const resize = new ResizeObserver(draw);
    resize.observe(box);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const on = (type: string, run: (e: Event) => void) => node.addEventListener(type, run, { signal: mounted.signal });
    on("transitionend", draw); // light and dark
    on("webglcontextlost", (e) => {
      e.preventDefault();
      draw();
    });
    on("webglcontextrestored", () => {
      build();
      state.wake();
    });
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      resize.disconnect();
      sight.disconnect();
      mounted.abort();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl?.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  const free = !disabled && (phase === "rest" || phase === "held");
  function grab(exact: boolean) {
    Object.assign(live.current, { exact, hand: Math.max(0, live.current.x), push: 0 });
    setFailed(false);
    send("grab");
  }
  /** Only a hand that lifts can confirm: a quick flick may pass the threshold between two frames. */
  function release(lifted = false) {
    press.current = null;
    live.current.push = 0;
    send(lifted && live.current.hand >= threshold ? "bind" : "release");
  }
  function hover(level: number) {
    live.current.hover = level;
    live.current.wake();
  }
  function onKeyDown(e: KeyboardEvent) {
    delete root.current!.dataset.hand;
    const move = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 }[e.key];
    const hold = e.key === "Enter" || e.key === " ";
    if (e.altKey || e.ctrlKey || e.metaKey || !(move || hold || e.key === "Escape")) return;
    if (e.key === "Escape") return release();
    e.preventDefault();
    if (!free || press.current || (hold && e.repeat)) return;
    if (phase === "rest") grab(false);
    if (hold) live.current.push = 1;
    else live.current.hand = clamp(live.current.hand + move!);
    live.current.wake();
  }

  const said = { rest: failed ? failedLabel : "", held: "", bound: pendingLabel, done: doneLabel }[phase];
  return (
    <div className="bnd-stage">
      <style>{`
.bnd-stage{display:grid;place-items:center;width:100%;height:100%}
.bnd-stage>div{position:relative;height:${HEIGHT}px;border-radius:99px;color:light-dark(#17181a,#fff);font:500 14px/${HEIGHT}px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased;text-align:center;white-space:nowrap;user-select:none;-webkit-user-select:none;transition:opacity 160ms}
.bnd-stage>div[data-disabled]{opacity:.4}
.bnd-stage>div:not([data-hand]):has(button:focus-visible){outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
.bnd-stage>div::before{content:"";position:absolute;inset:0 var(--track,0px);border-radius:99px;background:light-dark(#e6e5e2,#212120)}
.bnd-stage canvas{position:absolute;inset:0;width:100%;height:100%;color:light-dark(#000,#fff);transition:color 1ms!important;pointer-events:none}
.bnd-stage span{position:absolute;inset:0;pointer-events:none;overflow:hidden;text-overflow:ellipsis}
.bnd-stage .bnd-label{padding:0 74px;opacity:var(--label,1)}
.bnd-stage .bnd-pending{right:auto;translate:calc(var(--back,4px)/2 + 2px - 50%);max-width:calc(var(--back) - 24px);opacity:var(--bound,0)}
.bnd-stage .bnd-done{padding:0 calc(50% - ${CLOSED / 2 - 14}px);opacity:var(--closed,0);color:oklch(from var(--tint) clamp(.2,(.62 - l)*999,1) .035 h)}
.bnd-stage button{appearance:none;position:absolute;left:0;top:0;width:76px;height:100%;margin:0;padding:0;border:0;background:none;border-radius:99px;outline:none;translate:calc(var(--back,4px) - 4px);cursor:grab;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.bnd-stage button:active{cursor:grabbing}
.bnd-stage button[aria-disabled=true]{cursor:default}
/* Without WebGL2, or while its context is lost: a plain handle. */
.bnd-stage [data-flat] button::before{content:"";position:absolute;inset:${INSET}px 2px ${INSET}px ${INSET}px;border-radius:99px;background:var(--tint);opacity:calc(1 - var(--closed,0))}
.bnd-stage [data-flat] canvas{visibility:hidden}
.bnd-stage [data-flat] .bnd-done{color:inherit}
.bnd-stage .bnd-reader{inset:auto;width:1px;height:1px;clip-path:inset(50%)}
`}</style>
      <div
        ref={root}
        data-disabled={disabled || undefined}
        style={{ width: `min(100% - 8px, ${width}px)`, ["--tint" as string]: tint }}
      >
        <span className="bnd-label" aria-hidden="true">{failed ? failedLabel : label}</span>
        <canvas ref={canvas} aria-hidden="true" />
        <span className="bnd-pending" aria-hidden="true">{pendingLabel}</span>
        <span className="bnd-done" aria-hidden="true">{doneLabel}</span>
        <button
          type="button"
          aria-label={label}
          aria-disabled={!free || undefined}
          aria-busy={phase === "bound" || undefined}
          disabled={disabled}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            if (live.current.push) release(true);
          }}
          onBlur={() => {
            delete root.current!.dataset.hand;
            if (!press.current) release(); // Safari takes the focus away on each press
          }}
          // A screen reader sends a click with no press before it: that is the simple way in.
          onClick={(e) => e.detail === 0 && free && send("click")}
          onPointerEnter={(e) => e.pointerType === "mouse" && free && hover(1)}
          onPointerLeave={() => hover(0)}
          onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
            if (!free || e.button !== 0 || press.current) return;
            press.current = { id: e.pointerId, x: e.clientX, from: Math.max(0, live.current.x) };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            grab(true);
          }}
          onPointerMove={(e) => {
            const p = press.current;
            if (!p || p.id !== e.pointerId) return;
            const box = root.current!;
            const zoom = box.getBoundingClientRect().width / box.offsetWidth;
            live.current.hand = clamp(p.from + (e.clientX - p.x) / zoom / way(box.offsetWidth));
            live.current.wake();
          }}
          onPointerUp={(e) => {
            if (press.current?.id !== e.pointerId) return;
            release(true);
            // Safari does not focus a pressed button. The ring waits for a key.
            root.current!.dataset.hand = "";
            e.currentTarget.focus({ preventScroll: true });
          }}
          onPointerCancel={(e) => press.current?.id === e.pointerId && release()}
        />
        <span className="bnd-reader" role="status">{said}</span>
      </div>
    </div>
  );
}
