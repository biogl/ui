import { useEffect, useRef, type ReactNode } from "react";

export const meta = {
  title: "Mantle",
  gesture: "hover",
  tags: ["shell", "pattern", "background", "hero"],
  caption: "Many seashells are colored only at their growing edge, line after line, so the pattern records how they grew.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "light",
  duration: 7000,
};
export const scene = { width: 640, height: 480 };
export const demo = [
  ["move", 0.2, 0.3, 500],
  ["move", 0.24, 0.44, 500],
  ["move", 0.46, 0.8, 1900],
  ["move", 0.33, 0.62, 1300],
  ["move", 0.12, 0.86, 600],
  ["wait", 2200],
];
export const params = {
  ink: { color: "#672a20" },
  pattern: { value: "tents", options: ["tents", "waves"] },
  scale: { value: 1, min: 0.6, max: 2, step: 0.05 },
  speed: { value: 1, min: 0, max: 4, step: 0.1 },
  seed: { value: 2, min: 1, max: 40, step: 1 },
};

/**
 * The pattern is drawn with a mathematical model, not with what a real shell does: along one line of cells, a pigment
 * uses up its food and spreads slower than it. Feed and decay choose the pattern; `drift` varies the decay from place to place.
 */
const PATTERNS = {
  tents: { feed: 0.029, decay: 0.0535, drift: 0.0004 },
  waves: { feed: 0.0205, decay: 0.0523, drift: 0.0006 },
};
type Pattern = keyof typeof PATTERNS;

const COLUMNS = 720;
const ROWS = 720; // lines kept in memory, in a ring
const STEPS = 25; // rounds of the model between two lines
const SPREAD = 0.16;
const LEAD_IN = 160; // lines grown and thrown away before the first one shown
const REST = 2; // lines per second at rest
const RUSH = 26; // and more of them while a hand brushes the edge
const GRASP = 56; // how close to the edge a hand is felt, in px

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function random(seed: number) {
  let s = seed * 7919;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The growing edge. Each call to `grow` lays one more line; nothing already laid ever changes. */
function edge(pattern: Pattern, seed: number) {
  const { feed, decay, drift } = PATTERNS[pattern];
  const chance = random(seed);
  // The line closes on itself: one more cell at the end repeats the first.
  const food = new Float32Array(COLUMNS + 1).fill(1);
  const ink = new Float32Array(COLUMNS + 1);
  const loss = new Float32Array(COLUMNS);
  const waves = [1, 2, 3, 5].map((n) => [n, chance() * 6.28]);
  for (let i = 0; i < COLUMNS; i++) {
    const bend = waves.reduce((sum, [n, at]) => sum + Math.sin((i / COLUMNS) * n * 6.2832 + at), 0) / 2.4;
    loss[i] = feed + decay + drift * bend;
  }
  const spot = (center: number, half: number, dose: number) => {
    for (let j = -half * 2; j <= half * 2; j++) {
      const i = (Math.round(center) + j + COLUMNS * 2) % COLUMNS;
      const amount = dose * Math.exp(-((j / half) ** 2));
      ink[i] += amount * food[i];
      food[i] *= 1 - amount;
    }
  };
  for (let k = 0; k < 48; k++) spot(chance() * COLUMNS, 3 + chance() * 5, 0.5);

  function grow(line: Float32Array) {
    // Now and then a rested cell starts on its own. Waves also end here and there, or they would fill the shell.
    const at = Math.floor(chance() * COLUMNS);
    if (chance() < 0.12 && food[at] > 0.96) spot(at, 3, 0.5);
    if (pattern === "waves" && chance() < 0.008) for (let j = 0; j < 14; j++) ink[(at + j) % COLUMNS] *= 0.1;
    for (let k = 0; k < STEPS; k++) {
      food[COLUMNS] = food[0];
      ink[COLUMNS] = ink[0];
      let foodBefore = food[COLUMNS - 1];
      let inkBefore = ink[COLUMNS - 1];
      for (let i = 0; i < COLUMNS; i++) {
        const f = food[i];
        const v = ink[i];
        const made = f * v * v;
        food[i] = f + SPREAD * (foodBefore + food[i + 1] - 2 * f) - made + feed * (1 - f);
        ink[i] = v + (SPREAD / 2) * (inkBefore + ink[i + 1] - 2 * v) + made - loss[i] * v;
        foodBefore = f;
        inkBefore = v;
      }
    }
    for (let i = 0; i < COLUMNS; i++) {
      line[i * 2] = ink[i];
      line[i * 2 + 1] = food[i];
    }
  }
  return { grow, spot };
}

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1); }`;

const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D shell;
uniform vec4 frame;  // apex x, apex y, reach of the edge, density
uniform vec4 turn;   // cells per radian, heading of the middle, newest line, half opening
uniform float height;
uniform vec3 ivory, wash, tint, deep; // oklab
out vec4 color;
const vec2 SIZE = vec2(${COLUMNS}, ${ROWS});

float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p) + 32768) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  return float(n ^ (n >> 15)) / 4294967295.;
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
/** Cubic reading of the lines, so that no cell ever shows. */
vec2 lines(vec2 p) {
  vec2 i = floor(p - .5) + .5, f = p - i, g = 1. - f;
  vec2 a = g * g * g / 6., d = f * f * f / 6.;
  vec2 b = 2. / 3. - f * f * (1. - f * .5), c = 1. - a - b - d;
  vec2 lo = (i - 1. + b / (a + b)) / SIZE, hi = (i + 1. + d / (c + d)) / SIZE;
  vec2 w = a + b;
  return mix(
    mix(texture(shell, hi).rg, texture(shell, vec2(lo.x, hi.y)).rg, w.x),
    mix(texture(shell, vec2(hi.x, lo.y)).rg, texture(shell, lo).rg, w.x), w.y);
}
vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, height - gl_FragCoord.y) / frame.w - frame.xy;
  float r = length(p);
  float a = atan(p.y, p.x) - turn.y;
  float side = a / turn.w;
  float lip = frame.z * (1. + .035 * sin(side * 2.6 + .5) - .02 * side * side);
  float age = turn.x * log(lip / r);
  float cell = r / turn.x; // px
  float cover = clamp((lip - r) * frame.w + .5, 0., 1.);
  if (cover <= 0.) { color = vec4(0); return; }

  float u = a * turn.x + SIZE.x * .5;
  float v = turn.z - max(age, 0.);
  // Pigment is laid by lines, and each line stops a little sooner or later than the one before.
  float loose = smoothstep(.25, .8, noise(vec2(u * .035, v * .06)));
  float fray = noise(vec2(u * .09, v * .8)) - .5 + (.25 + loose) * (noise(vec2(u * .2, v * 3.3)) - .5);
  vec2 cells = lines(vec2(u + fray * clamp(1.9 / cell, .4, 1.3), v));
  float ink = cells.x * 2.9;
  float fresh = noise(vec2(u * .012 + 9., v * .02)); // slow change of the load
  float grain = noise(vec2(u * .7, v * 5.)) - .5;
  ink *= .84 + .32 * fresh;
  ink += grain * .08 * smoothstep(.05, .3, ink);

  // Growth lines: thin ridges that follow the edge.
  float step1 = noise(vec2(7.3, v * 1.3)), step2 = noise(vec2(2.1, v * .31)), step3 = noise(vec2(u * .05, v * 2.));
  float ridge = (step1 - .5) * .3 + (step3 - .5) * .3 + (step2 - .5) * .9;

  vec3 lab = mix(ivory, wash, smoothstep(.08, .56, ink));
  lab = mix(lab, tint, smoothstep(.62, .76, ink));
  lab = mix(lab, deep, smoothstep(.78, .98, ink));

  // A rounded body, lit from the upper left.
  float light = 1.01 - .24 * pow(abs(side - .15) * .85, 2.);
  light += .034 * ridge * smoothstep(.25, .6, cell);
  light *= 1. - .10 * exp(-age * cell / 26.);
  lab.x *= light;
  lab.yz += (1. - light) * wash.yz * 1.5; // shade stays warm
  lab = mix(lab, ivory * vec3(1.02, 1, 1), .85 * (1. - smoothstep(1.2, 2.6, lip - r)));
  color = vec4(rgb(lab), 1.) * cover;
}`;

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
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ] as const;
}

/** Four coats from one ink. On a dark page the tents carry more pigment, and the waves keep a dimmer shell. */
function coats(ink: string, dark: boolean, pattern: Pattern) {
  const [l, a, b] = oklab(ink);
  const deep = [0.2, a * 0.35, b * 0.3];
  if (!dark) return { ivory: [0.965, a * 0.04, b * 0.1 + 0.01], wash: [0.835, a * 0.3, b * 0.5 + 0.024], tint: [l, a, b], deep };
  if (pattern === "waves") return { ivory: [0.8, a * 0.12, b * 0.25 + 0.02], wash: [0.64, a * 0.5, b * 0.8 + 0.03], tint: [l * 0.9, a, b], deep };
  return { ivory: [0.84, a * 0.16, b * 0.3 + 0.022], wash: [0.4, a * 0.55, b * 0.7 + 0.01], tint: [l * 0.72, a * 0.8, b * 0.75], deep: [0.16, a * 0.2, b * 0.2] };
}

/** Where the shell sits: its apex is outside, up on the right, and its edge crosses the frame. */
function pose(w: number, h: number, scale: number) {
  const m = Math.min(w, h);
  const apex = [w + 0.12 * m, -0.42 * m];
  const reach = Math.hypot(0.31 * w - apex[0], 0.62 * h - apex[1]);
  const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => [x - apex[0], y - apex[1]]);
  const headings = corners.map(([x, y]) => Math.atan2(y, x));
  const [from, to] = [Math.min(...headings), Math.max(...headings)];
  const nearest = Math.hypot(0.12 * m, 0.42 * m);
  const fit = Math.min((ROWS - 8) / Math.log((reach * 1.1) / nearest), COLUMNS / (to - from));
  const cells = Math.min(reach / (clamp(reach / 360, 1.15, 2.2) * scale), fit);
  return { apex, reach, cells, heading: (from + to) / 2, opening: (to - from) / 2 };
}

type Props = {
  /** Color of the pigment. The other tones follow from it. */
  ink?: string;
  pattern?: Pattern;
  /** Size of the pattern. */
  scale?: number;
  /** Pace of growth at rest. 0 holds still. */
  speed?: number;
  seed?: number;
  /** Laid over the shell, for a title or a call to action. */
  children?: ReactNode;
};

export default function Mantle({ ink = "#672a20", pattern = "tents", scale = 1, speed = 1, seed = 2, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ ink, pattern, scale, speed, wake: () => {}, sow: (_seed: number) => {} });

  useEffect(() => {
    const node = canvas.current!;
    const root = node.parentElement!;
    const gl = node.getContext("webgl2", { antialias: false })!;
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const history = new Float32Array(COLUMNS * ROWS * 2);
    const row = (n: number) => history.subarray((n % ROWS) * COLUMNS * 2, ((n % ROWS) + 1) * COLUMNS * 2);
    let living: ReturnType<typeof edge>;
    let head = 0; // the newest line
    let [grown, rush, frame, last, seen, linked, ready] = [0, 0, 0, 0, false, false, false];
    let hand: { x: number; y: number } | null = null;
    let program: WebGLProgram | null = null;
    const uniform: Record<string, WebGLUniformLocation | null> = {};

    function setup() {
      if (gl.isContextLost()) return;
      linked = ready = false;
      program = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
    }

    /** The first lines grow over a few frames, and the shader compiles meanwhile, so the page never freezes. */
    function prepare() {
      const until = performance.now() + 10;
      while (head < ROWS && performance.now() < until) living.grow(row(Math.max(0, ++head)));
      if (head < ROWS) return;
      if (!linked) {
        const compiling = gl.getExtension("KHR_parallel_shader_compile");
        if (compiling && !gl.getProgramParameter(program!, compiling.COMPLETION_STATUS_KHR)) return;
        gl.useProgram(program);
        for (const name of ["frame", "turn", "height", "ivory", "wash", "tint", "deep"]) uniform[name] = gl.getUniformLocation(program!, name);
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        linked = true;
      }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, COLUMNS, ROWS, 0, gl.RG, gl.FLOAT, history);
      ready = true;
    }

    function draw() {
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h) return;
      const density = Math.min(2, Math.sqrt(8e6 / (w * h)));
      const [pw, ph] = [Math.round(w * density), Math.round(h * density)];
      if (node.width !== pw || node.height !== ph) [node.width, node.height] = [pw, ph];
      gl.viewport(0, 0, pw, ph);
      const { apex, reach, cells, heading, opening } = pose(w, h, state.scale);
      gl.uniform4f(uniform.frame, apex[0], apex[1], reach, density);
      gl.uniform4f(uniform.turn, cells, heading, grown + 0.5, opening);
      gl.uniform1f(uniform.height, ph);
      const dark = getComputedStyle(node).color === "rgb(255, 255, 255)";
      const tones = coats(state.ink, dark, state.pattern);
      for (const [name, lab] of Object.entries(tones)) gl.uniform3fv(uniform[name], lab);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function tick(now: number) {
      frame = 0;
      if (gl.isContextLost()) return;
      if (!ready) prepare();
      if (!ready) return state.wake();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      rush *= Math.exp(-dt * 3.2);
      if (rush < 0.01) rush = 0;
      grown += dt * ((calm.matches ? 0 : REST * state.speed) + RUSH * rush);
      while (head < grown + 1) {
        head++;
        if (hand && rush > 0.1) {
          const { apex, cells, heading } = pose(node.clientWidth, node.clientHeight, state.scale);
          living.spot((Math.atan2(hand.y - apex[1], hand.x - apex[0]) - heading) * cells + COLUMNS / 2, 5, 0.25);
        }
        living.grow(row(head));
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head % ROWS, COLUMNS, 1, gl.RG, gl.FLOAT, row(head));
      }
      draw();
      if (seen && (rush || (!calm.matches && state.speed))) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    state.sow = (seed) => {
      living = edge(state.pattern, seed);
      [head, grown, rush, ready] = [-LEAD_IN, ROWS - 1, 0, false];
      state.wake();
    };

    const brush = (e: PointerEvent, tap = false) => {
      const box = node.getBoundingClientRect();
      const zoom = node.clientWidth / box.width;
      const [x, y] = [(e.clientX - box.left) * zoom, (e.clientY - box.top) * zoom];
      const { apex, reach } = pose(node.clientWidth, node.clientHeight, state.scale);
      const near = Math.abs(Math.hypot(x - apex[0], y - apex[1]) - reach) < GRASP;
      if (near) {
        const travel = tap ? GRASP : hand ? Math.hypot(x - hand.x, y - hand.y) : 0;
        rush = Math.min(1, rush + travel / GRASP);
        state.wake();
      }
      hand = near ? { x, y } : null;
    };
    // A finger that scrolls the page changes nothing: it has to move sideways first, or tap.
    let landed: number | null = null; // where a finger came down, until it does either
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch") [landed, hand] = [e.clientX, null];
      else brush(e, true);
    };
    const move = (e: PointerEvent) => {
      if (landed !== null && Math.abs(e.clientX - landed) < 8) return;
      landed = null;
      brush(e);
    };
    const up = (e: PointerEvent) => {
      if (landed !== null) brush(e, true);
      landed = null;
    };

    setup();
    const size = new ResizeObserver(() => seen && ready && draw());
    size.observe(node);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const { signal } = mounted;
    root.addEventListener("pointerdown", down, { signal });
    root.addEventListener("pointermove", move, { signal });
    root.addEventListener("pointerup", up, { signal });
    root.addEventListener("pointercancel", () => (hand = landed = null), { signal });
    // A lifted finger leaves at once, but the mark of its tap still has to grow.
    root.addEventListener("pointerleave", (e) => e.pointerType !== "touch" && (hand = null), { signal });
    node.addEventListener("transitionend", () => state.wake(), { signal }); // the theme changed
    node.addEventListener("webglcontextlost", (e) => e.preventDefault(), { signal });
    node.addEventListener("webglcontextrestored", () => (setup(), state.wake()), { signal });
    calm.addEventListener("change", () => state.wake(), { signal });
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      size.disconnect();
      sight.disconnect();
      mounted.abort();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  useEffect(() => {
    Object.assign(live.current, { ink, scale, speed });
    live.current.wake();
  }, [ink, scale, speed]);

  useEffect(() => {
    live.current.pattern = pattern;
    live.current.sow(seed);
  }, [pattern, seed]);

  return (
    <div className="mantle">
      <style>{`
.mantle{position:relative;width:100%;height:100%;overflow:hidden;touch-action:pan-y}
.mantle canvas{position:absolute;inset:0;width:100%;height:100%;color:light-dark(#000,#fff);transition:color 1ms}
.mantle>div{position:relative;height:100%}
`}</style>
      <canvas ref={canvas} aria-hidden="true" />
      {children && <div>{children}</div>}
    </div>
  );
}
