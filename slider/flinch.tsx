import { useEffect, useRef, useState, type PointerEvent } from "react";

export const meta = {
  title: "Flinch",
  gesture: "drag",
  keys: {
    ArrowRight: "one step up",
    ArrowLeft: "one step down",
    PageUp: "ten steps up",
    PageDown: "ten steps down",
    Home: "minimum",
    End: "maximum",
  },
  tags: ["mimosa", "leaf", "touch", "range"],
  caption: "Touch a mimosa leaf and its leaflets fold upward within seconds, as signals travel through the plant.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 7600,
};
export const scene = { width: 360, height: 220 };
export const demo = [
  ["move", 0.542, 0.62, 700],
  ["wait", 250],
  ["down"],
  ["move", 0.26, 0.64, 1500],
  ["wait", 500],
  ["move", 0.72, 0.6, 420],
  ["wait", 900],
  ["move", 0.543, 0.62, 900],
  ["up"],
  ["wait", 300],
  ["move", 0.62, 0.96, 500],
  ["wait", 900],
];
export const params = {
  color: { color: "#275a52" },
  leaflets: { value: 34, min: 16, max: 44, step: 1 },
  spread: { value: 7, min: 0, max: 16, step: 1 },
  speed: { value: 1, min: 0.4, max: 2, step: 0.1 },
};

// The leaf in px, before it is fitted to the width of the slider.
const LEAF = { width: 328, height: 120, axis: 66, left: 10, right: 36 };
const SPAN = LEAF.width - LEAF.left - LEAF.right; // where the leaflets grow
const LENGTH = 52; // of a leaflet
const BREADTH = 1.12; // of a leaflet, for one step along the stem
const ARCH = 7; // drop of both ends of the stem
const TILT = 0.66; // how far the eye leans over the leaf, in radians
const FOLD = { stiffness: 420, damping: 31 };
const OPEN = { stiffness: 170, damping: 21 };
const FRONT = 75; // leaflets per second reached by a change made at a distance
const RELAY = 0.026; // seconds for a shiver to pass from a pair to the next

const COLUMNS = 14;
const ROWS = 4;

const VERTEX = `#version 300 es
precision highp float;
uniform vec4 blade; // x, side (0 for the stem), length, half breadth
uniform vec3 pose; // fold from 0 to 1, seed, slant once open
uniform float shadow; // 1 to paint the shadow of a leaflet, 0 for the leaflet
out vec2 at;
out vec3 normal, along, across;
mat3 aboutX(float a) { float c = cos(a), s = sin(a); return mat3(1,0,0, 0,c,s, 0,-s,c); }
mat3 aboutY(float a) { float c = cos(a), s = sin(a); return mat3(c,0,-s, 0,1,0, s,0,c); }
mat3 aboutZ(float a) { float c = cos(a), s = sin(a); return mat3(c,s,0, -s,c,0, 0,0,1); }
const vec2 SIZE = vec2(${LEAF.width}, ${LEAF.height});
const vec2 CORNERS[6] = vec2[6](vec2(0,0), vec2(1,0), vec2(0,1), vec2(0,1), vec2(1,0), vec2(1,1));
void main() {
  int cell = gl_VertexID / 6;
  vec2 grid = (vec2(cell % ${COLUMNS}, cell / ${COLUMNS}) + CORNERS[gl_VertexID % 6]) / vec2(${COLUMNS}, ${ROWS});
  float side = blade.y;
  vec2 bleed = mix(.8, 3., shadow) / blade.zw;
  at = vec2(mix(-bleed.x, 1. + bleed.x, grid.x), mix(-1. - bleed.y, 1. + bleed.y, grid.y));
  vec3 p;
  if (side == 0.) {
    along = vec3(1, 0, 0);
    across = vec3(0, 1, 0);
    normal = vec3(0, 0, 1);
    p = vec3(at.x * blade.z, at.y * blade.w * mix(1.1, .6, at.x), 0.);
  } else {
    float fold = pose.x;
    // Up around the stem, then forward toward the tip of the leaf.
    float rise = side * mix(.1, 1.5, fold);
    float lean = mix(0., .62, fold * fold) + .05 * (pose.y - .5);
    mat3 turn = aboutY(lean) * aboutX(rise) * aboutZ(-side * mix(pose.z, .04, fold));
    along = turn * vec3(0, side, 0);
    across = turn * vec3(1, 0, 0);
    normal = turn * vec3(0, 0, 1);
    float cup = 1.6 * at.y * at.y - 2.6 * at.x * at.x * (1. - .7 * fold);
    // The upper row is painted first: once open, its slanted bases run on under the stem.
    float root = step(0., side) * max(0., 1. - fold) * (1.5 + 5. * sin(pose.z));
    p = vec3(0, side * .7, .6) + along * (at.x * blade.z - root * smoothstep(.22, 0., at.x) - .6 * fold * step(side, 0.)) + across * (at.y + .5 * at.x * at.x) * blade.w + normal * cup;
  }
  vec2 place = vec2(blade.x + 1.4 * shadow + p.x, ${LEAF.axis}. - p.y * ${Math.cos(TILT)} - p.z * ${Math.sin(TILT)});
  place.y += ${ARCH}. * (pow(place.x / SIZE.x * 2. - 1., 2.) - .4);
  gl_Position = vec4((place / SIZE * 2. - 1.) * vec2(1, -1), 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 tint; // oklab
uniform vec4 blade;
uniform vec3 pose;
uniform float shadow, chosen, dark;
in vec2 at;
in vec3 normal, along, across;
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
// Half breadth along the leaflet, squared: the front edge is straighter than the back one.
// Once open its base is square, so that no light comes through between two leaflets along the stem.
float outline(float u, float front) {
  float base = 1. - clamp((u + .02) / mix(.015, mix(.2, .07, front), clamp(pose.x, 0., 1.)), 0., 1.);
  float tip = clamp((u - mix(.4, .55, front)) / mix(.6, .45, front), 0., 1.);
  return (1. - base * base) * (1. - pow(tip, 2.6)) * mix(1.12, .8, front);
}
void main() {
  float u = at.x, v = at.y;
  float front = step(0., v);
  float reach = blade.y == 0. ? 1. : outline(u, front);
  float edge = reach - v * v - 6. * abs(u - clamp(u, 0., 1.));
  if (shadow > 0.) {
    float soft = smoothstep(-.9, .5, reach - v * v) * smoothstep(-.06, .05, u) * smoothstep(1.06, .9, u);
    color = vec4(0, 0, 0, .42 * soft);
    return;
  }
  float cover = clamp(edge / max(length(vec2(dFdx(edge), dFdy(edge))), 1e-5) + .5, 0., 1.);
  if (blade.y == 0.) {
    cover *= smoothstep(0., .01, u) * smoothstep(1., .99, u);
    color = vec4(rgb(vec3(mix(.62, .7, dark) - .16 * v * v - .1 * v, tint.yz * .7)), 1) * cover;
    return;
  }
  const vec3 eye = vec3(0, ${-Math.sin(TILT)}, ${Math.cos(TILT)});
  float under = smoothstep(.04, -.04, dot(normal, eye));
  float width = sqrt(max(reach, .001));
  float w = v / width;
  // Veins leave the midrib at an angle; both faces show them, the underside more.
  float midrib = v - .1 + .1 * u;
  float px = fwidth(v);
  float rib = smoothstep(max(px, .16) + px, max(px, .16) - px, abs(midrib)) * smoothstep(1., .7, u);
  float wave = u * 13. - abs(midrib) * 1.9 + pose.y * 3.;
  float vein = sin(wave * 6.2832) * smoothstep(.55, .2, fwidth(wave));
  float grain = noise(vec2(u * blade.z * 1.1, v * blade.w * 2.6) + pose.y * 90.) - .5;
  vec3 n = normalize(normal * (under > .5 ? -1. : 1.) + across * (.55 * w * (under > .5 ? 1. : -1.) + .1 * sign(midrib) * exp(-abs(midrib) * 5.)) - along * vein * .1);
  float light = dot(n, normalize(vec3(-.42, .34, .84)));
  float sheen = pow(max(dot(n, normalize(vec3(-.3, -.1, 1.3))), 0.), 22.);
  float tone = tint.x + .03 * dark - .24 + .27 * max(light, mix(.12, .42, dark)) + .07 * sheen + .045 * grain + .02 * vein;
  tone += .06 * (pose.y - .5) + .1 * rib;
  tone -= .16 * exp(-u * 7.);
  vec3 top = vec3(tone, tint.yz * (1. + .25 * light) + vec2(-.004, .012) * sheen);
  float pale = mix(.78, .7, dark) + .16 * (light - .6) + .05 * grain + .03 * vein + .09 * rib + .05 * (pose.y - .5);
  // The far margin and the tip catch the light, so each folded leaflet stands out from the next.
  pale += .1 * smoothstep(.2, -.9, w) * smoothstep(.1, .8, u) - .14 * smoothstep(.1, .95, w);
  pale -= .2 * exp(-u * 4.5);
  vec3 bottom = vec3(pale, tint.yz * .62 + vec2(0, .012));
  vec3 paint = mix(top, bottom, under);
  paint.x += .13 * chosen;
  paint.yz *= 1. + .2 * chosen;
  color = vec4(rgb(paint), 1) * cover;
}`;

/** Stable pseudo random numbers, so the leaf is the same on every visit. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));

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

function compile(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

type Props = {
  value?: number;
  defaultValue?: number;
  onChange?: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Name of the field in a form. */
  name?: string;
  label?: string;
  /** Writes the value above the leaf, and for screen readers. */
  format?: (value: number) => string;
  showValue?: boolean;
  disabled?: boolean;
  /** Color of the open leaflets, as #rrggbb. The rest of the leaf is derived from it. */
  color?: string;
  /** Pairs of leaflets along the stem. */
  leaflets?: number;
  /** How many pairs a sharp move makes shiver ahead of the hand. */
  spread?: number;
  speed?: number;
};

export default function Flinch({
  value,
  defaultValue = 60,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  name,
  label = "Amount",
  format = String,
  showValue = true,
  disabled = false,
  color = "#275a52",
  leaflets = 34,
  spread = 7,
  speed = 1,
}: Props) {
  const [own, setOwn] = useState(defaultValue);
  /** The nearest value a native range input would accept. */
  const snap = (v: number) => {
    const last = Math.max(0, Math.floor((max - min) / step + 1e-9));
    return +(min + step * clamp(Math.round((v - min) / step), 0, last)).toFixed(10);
  };
  const now = snap(value ?? own);
  const share = (now - min) / (max - min || 1);
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const press = useRef<{ id: number; x: number; from: number; last: number; held: boolean } | null>(null);
  const live = useRef({ share, hand: null as number | null, near: 0, color, leaflets, spread, speed, wake: () => {} });

  useEffect(() => {
    Object.assign(live.current, { share, color, leaflets, spread, speed });
    live.current.wake();
  }, [share, color, leaflets, spread, speed]);

  useEffect(() => {
    if (disabled) release();
  }, [disabled]);

  useEffect(() => {
    const reset = (e: Event) => e.target === field.current!.form && !e.defaultPrevented && setOwn(defaultValue);
    document.addEventListener("reset", reset);
    return () => document.removeEventListener("reset", reset);
  }, [defaultValue]);

  useEffect(() => {
    const node = canvas.current!;
    const gl = node.getContext("webgl2", { antialias: false })!;
    node.parentElement!.toggleAttribute("data-flat", !gl);
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let program = compile(gl);
    let at: Record<string, WebGLUniformLocation | null> | null = null;
    let [frame, last, seen, reach, glow] = [0, 0, true, -1, 0];
    let folds: { fold: number; speed: number; lit: number }[] = [];
    let shivers: number[] = []; // newest first, one every RELAY seconds, positive to the right
    let [previous, pace, clock] = [0, 0, 0];

    const goal = () => (state.hand ?? state.share) * state.leaflets;
    // A pair is open or folded, never left halfway. Only the two ends of the scale fold or open them all.
    const opened = (front: number) => {
      const n = state.leaflets;
      return front < 0.01 ? 0 : front > n - 0.01 ? n : clamp(Math.round(front), 1, n - 1);
    };

    /** Asks whether the shader is ready instead of waiting for it, which would freeze the page. */
    function prepare() {
      const parallel = gl.getExtension("KHR_parallel_shader_compile");
      if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return;
      gl.useProgram(program);
      gl.enable(gl.BLEND);
      const names = ["blade", "pose", "tint", "shadow", "chosen", "dark"];
      at = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(program, name)]));
    }

    function draw() {
      const width = node.clientWidth;
      if (!width || gl.isContextLost()) return;
      if (!at) prepare();
      if (!at) return;
      const density = Math.min(4, Math.max(1, devicePixelRatio) * 2);
      const pixels = Math.round(width * density);
      const tall = Math.round((pixels * LEAF.height) / LEAF.width);
      if (node.width !== pixels || node.height !== tall) [node.width, node.height] = [pixels, tall];
      gl.viewport(0, 0, pixels, tall);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform3f(at.tint, ...oklab(state.color));
      gl.uniform1f(at.dark, +(getComputedStyle(node).color === "rgb(255, 255, 255)"));

      const n = folds.length;
      const pitch = SPAN / n;
      const paint = (shadow: number) => {
        gl.uniform1f(at!.shadow, shadow);
        // A shadow only darkens what is already painted: the page around stays clean.
        if (shadow) gl.blendFuncSeparate(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.TRIANGLES, 0, COLUMNS * ROWS * 6);
      };
      for (const side of [1, -1]) {
        for (let i = n - 1; i >= 0; i--) {
          const { fold, lit } = folds[i];
          const seed = chance(i * 2 + (side > 0 ? 1 : 0));
          // Shorter at both ends.
          const taper = Math.min(1, 0.66 + 0.1 * i) * Math.min(1, 0.52 + 0.1 * (n - 1 - i));
          const grown = 1 + lit * (0.1 + 0.06 * glow);
          const length = LENGTH * taper * (0.97 + 0.06 * seed) * grown;
          const half = (pitch * BREADTH * grown * (0.75 + 0.25 * taper)) / 2;
          gl.uniform4f(at.blade, LEAF.left + (i + 0.5) * pitch, side, length, half);
          gl.uniform3f(at.pose, fold, seed, 0.28 + 0.5 * clamp(1 - (n - 1 - i) / 6) ** 1.6);
          gl.uniform1f(at.chosen, lit * (0.75 + 0.25 * glow));
          paint(1);
          paint(0);
        }
      }
      gl.uniform4f(at.blade, 0, 0, LEAF.left + (n - 0.1) * pitch, 1.35);
      gl.uniform3f(at.pose, 0, 0, 0);
      paint(0);
    }

    /** One small step in time. True once everything has settled. */
    function relax(dt: number) {
      const target = goal();
      const gap = target - reach;
      // A near change is followed at once, a far one runs along the leaf.
      const run = clamp(gap, -FRONT * dt, FRONT * dt);
      reach += run + (Math.abs(gap) < 2.5 ? (gap - run) * Math.min(1, dt * 60) : 0);
      pace += ((reach - previous) / dt - pace) * Math.min(1, dt * 30);
      previous = reach;
      clock += dt;
      while (clock >= RELAY) {
        clock -= RELAY;
        shivers = [Math.sign(pace) * clamp((Math.abs(pace) - 22) / 60), ...shivers.slice(0, 23)];
      }
      let still = Math.abs(gap) < 0.002 && Math.abs(pace) < 0.05 && !shivers.some((s) => Math.abs(s) > 0.01);
      const open = opened(reach);
      folds.forEach((leaf, i) => {
        const ahead = i + 0.5 - reach;
        const far = Math.abs(ahead);
        const signal = far < state.spread ? (shivers[Math.floor(far)] ?? 0) * (1 - far / state.spread) ** 0.7 : 0;
        const rest = i < open ? 0 : 1;
        // A move to the right opens pairs ahead of it for an instant, a move to the left folds them.
        const want = signal * ahead > 0 ? rest + ((ahead > 0 ? 0 : 1) - rest) * Math.abs(signal) * 0.8 : rest;
        const pull = want - leaf.fold;
        const muscle = pull > 0 ? FOLD : OPEN;
        const vigor = 0.8 + 0.4 * chance(i + 70);
        leaf.speed += (pull * muscle.stiffness * vigor - leaf.speed * muscle.damping) * dt;
        leaf.fold += leaf.speed * dt;
        const chosen = +(i === Math.max(open, 1) - 1);
        leaf.lit += (chosen - leaf.lit) * Math.min(1, dt * 18);
        if (Math.abs(chosen - leaf.lit) > 0.01 || Math.abs(pull) > 0.002 || Math.abs(leaf.speed) > 0.02) still = false;
      });
      glow += (state.near - glow) * Math.min(1, dt * 14);
      return still && Math.abs(state.near - glow) < 0.01;
    }

    function rest() {
      previous = reach = goal();
      [pace, glow, shivers] = [0, state.near, []];
      const open = opened(reach);
      folds = Array.from({ length: state.leaflets }, (_, i) => ({
        fold: i < open ? 0 : 1,
        speed: 0,
        lit: +(i === Math.max(open, 1) - 1),
      }));
    }

    function tick(time: number) {
      frame = 0;
      const dt = Math.min(0.05, (time - last) / 1000) * state.speed;
      last = time;
      let settled = calm.matches || folds.length !== state.leaflets;
      for (let k = 0; k < 6 && !settled && dt > 0; k++) settled = relax(dt / 6);
      if (settled) rest();
      draw();
      if (seen && (!settled || (!at && !gl.isContextLost()))) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    rest();
    state.wake();
    const resize = new ResizeObserver(draw);
    resize.observe(node);
    const sight = new IntersectionObserver((entries) => {
      seen = entries.at(-1)!.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const on = (type: string, run: (e: Event) => void) => node.addEventListener(type, run, { signal: mounted.signal });
    on("transitionend", draw); // light and dark
    on("webglcontextlost", (e) => {
      e.preventDefault();
      at = null;
      node.parentElement!.toggleAttribute("data-flat", true);
    });
    on("webglcontextrestored", () => {
      node.parentElement!.toggleAttribute("data-flat", false);
      program = compile(gl);
      state.wake();
    });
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

  function commit(next: number) {
    const to = snap(next);
    const p = press.current;
    if (to === (p ? p.last : now)) return;
    if (p) p.last = to; // two moves may come before React renders again
    setOwn(to);
    onChange?.(to);
  }
  function hold(hand: number | null) {
    live.current.hand = hand;
    live.current.wake();
  }
  function point(e: PointerEvent) {
    const box = canvas.current!.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * LEAF.width;
    const hand = clamp((x - LEAF.left) / SPAN);
    hold(hand);
    commit(min + hand * (max - min));
  }
  function near(level: number) {
    live.current.near = level;
    live.current.wake();
  }
  function release() {
    press.current = null;
    hold(null);
  }

  return (
    <div className="fln-stage">
      <style>{`
.fln-stage{display:grid;place-items:center;width:100%;height:100%}
.fln-stage>div{position:relative;width:min(100% - 16px,${LEAF.width}px);color:light-dark(#17181a,#fff);font:500 30px/36px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased;text-align:center}
.fln-leaf{position:relative;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;outline:none}
.fln-leaf:active{cursor:grabbing}
.fln-leaf:has(:focus-visible)::after{content:"";position:absolute;inset:6px -6px 4px;border-radius:16px;outline:2px solid light-dark(#2231dd,#8c9bff)}
.fln-leaf:has(:disabled){cursor:default;opacity:.45}
.fln-stage canvas{display:block;width:100%;aspect-ratio:${LEAF.width}/${LEAF.height};color:light-dark(#000,#fff);transition:color 1ms}
/* The real field, for the keyboard, forms and screen readers. The hand works on the leaf around it. */
.fln-leaf input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;pointer-events:none;direction:ltr}
/* Without WebGL2, or while its context is lost: a plain bar. */
.fln-leaf[data-flat] canvas{visibility:hidden}
.fln-leaf[data-flat]::before{content:"";position:absolute;left:${(LEAF.left / LEAF.width) * 100}%;right:${(LEAF.right / LEAF.width) * 100}%;top:calc(50% - 4px);height:8px;border-radius:99px;background:linear-gradient(90deg,color-mix(in oklab,var(--color),currentColor 25%) var(--share),color-mix(in oklab,transparent,currentColor 18%) 0)}
`}</style>
      <div>
        {showValue && <div aria-hidden="true">{format(now)}</div>}
        <div
          className="fln-leaf"
          style={{ ["--color" as string]: color, ["--share" as string]: `${share * 100}%` }}
          tabIndex={-1}
          onFocus={(e) => e.target === e.currentTarget && field.current!.focus({ preventScroll: true })}
          onPointerEnter={(e) => e.pointerType === "mouse" && !field.current!.matches(":disabled") && near(1)}
          onPointerLeave={() => near(0)}
          onPointerDown={(e) => {
            if (e.button !== 0 || press.current || field.current!.matches(":disabled")) return;
            const held = e.pointerType !== "touch";
            press.current = { id: e.pointerId, x: e.clientX, from: now, last: now, held };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
            if (held) point(e);
          }}
          onPointerMove={(e) => {
            const p = press.current;
            if (p?.id !== e.pointerId) return;
            // A finger may be scrolling the page: wait until it goes sideways.
            if (!p.held && Math.abs(e.clientX - p.x) < 8) return;
            p.held = true;
            point(e);
          }}
          onPointerUp={(e) => {
            if (press.current?.id !== e.pointerId) return;
            point(e);
            release();
          }}
          onPointerCancel={(e) => {
            if (press.current?.id !== e.pointerId) return;
            commit(press.current.from);
            release();
          }}
        >
          <canvas ref={canvas} aria-hidden="true" />
          <input
            ref={field}
            type="range"
            min={min}
            max={max}
            step={step}
            value={now}
            name={name}
            disabled={disabled}
            aria-label={label}
            aria-valuetext={format(now)}
            onChange={(e) => commit(e.currentTarget.valueAsNumber)}
            onKeyDown={(e) => {
              const far = { PageUp: 10, PageDown: -10 }[e.key];
              if (!far || e.altKey || e.ctrlKey || e.metaKey) return;
              e.preventDefault();
              commit(now + far * step);
            }}
          />
        </div>
      </div>
    </div>
  );
}
