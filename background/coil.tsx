import { useEffect, useRef, type ReactNode } from "react";

export const meta = {
  title: "Coil",
  gesture: "drag",
  keys: {
    ArrowLeft: "Unwind the strand",
    ArrowRight: "Wind the strand tighter",
    Home: "Loosest",
    End: "Tightest",
  },
  tags: ["dna", "supercoiling", "background", "hero"],
  caption: "An overwound DNA molecule held at both ends buckles into loops, drawn simpler than the real coiled ones.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "light",
  duration: 7600,
};
export const scene = { width: 640, height: 480 };
export const demo = [
  ["move", 0.4, 0.56, 500],
  ["down"],
  ["move", 0.74, 0.52, 1300],
  ["wait", 400],
  ["move", 0.22, 0.56, 1900],
  ["wait", 400],
  ["move", 0.4, 0.56, 1100],
  ["up"],
  ["wait", 800],
];
export const params = {
  tint: { color: "#2f7040" },
  twist: { value: 3, min: 1.5, max: 4.5, step: 0.1 },
  strokes: { value: 360, min: 80, max: 480, step: 10 },
  speed: { value: 1, min: 0, max: 2, step: 0.1 },
};

const MIN = 1.5;
const MAX = 4.5;
const TURNS_PER_WIDTH = 5; // twist added by a drag across the whole frame

// Lengths are in loop radii. The brush is almost as wide as the bend it follows.
const HALF_WIDTH = 0.74;
const COLUMNS = 2000;
const STEP = 0.08;
const ACROSS = 12;
const SIGHT = 1600; // columns drawn at most: whatever its shape, a frame shows fewer
const GAP = 10; // columns between two points sent to the graphics card, which rounds the curve in between
const KNOTS = SIGHT / GAP + 8; // well under the 256 uniforms that every phone accepts
const REACH = 9; // loops kept on each side of the center
const SEED = 18; // picks the sizes and angles of the loops
const LOOPS = 2 * REACH + 1;

/** Radius of a loop in px: about three loops in a 4:3 frame, more in a long one. */
const scale = (w: number, h: number) => Math.max(Math.min(h / 5.7, w / 6.4), Math.hypot(w, h) / 17);

/** Stable pseudo random numbers, so the painting is the same on every visit. */
const chance = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

const VERTEX = `#version 300 es
precision highp float;
uniform vec4 knots[${KNOTS}];
uniform vec4 view; // scale x, scale y, first and last column in sight
uniform sampler2D bristles;
out vec2 brush;
out vec4 light; // direction, shadow, bend
out vec3 paint; // how dry the brush runs, how much it holds, how far its rim wavers
const float W = ${HALF_WIDTH};
vec4 at(int i) {
  int k = i / ${GAP};
  float t = float(i - k * ${GAP}) / ${GAP}.;
  k -= int(view.z) / ${GAP} - 3;
  vec4 before = knots[k - 1], a = knots[k], b = knots[k + 1], after = knots[k + 2];
  vec4 from = (8. * (b - before) - after + knots[k - 2]) / 12., to = (8. * (after - a) - knots[k + 3] + before) / 12.;
  vec2 way = vec2(a.z + from.z / ${2 * GAP}., b.z + to.z / ${2 * GAP}.);
  from.xy = vec2(cos(way.x), sin(way.x)) * ${GAP * STEP};
  to.xy = vec2(cos(way.y), sin(way.y)) * ${GAP * STEP};
  return a + t * (from + t * (3. * (b - a) - 2. * from - to + t * (2. * (a - b) + from + to)));
}
void main() {
  int i = int(view.z) + gl_VertexID / ${ACROSS + 1};
  float v = float(gl_VertexID % ${ACROSS + 1}) / ${ACROSS}. * 2. - 1.;
  vec4 c = at(i);
  float bend = (at(i + 1).z - at(i - 1).z) / ${2 * STEP};
  vec2 p = c.xy + vec2(-sin(c.z), cos(c.z)) * v * W;
  float shadow = 0.;
  int first = int(view.z), last = int(view.w), start = first / ${GAP};
  for (int k = start; k * ${GAP} < last; k++) {
    vec4 near = knots[k - start + 3];
    vec2 away = near.xy - p;
    // Too far, or too low, to cast any shadow.
    if (dot(away, away) > (W + 3.2) * (W + 3.2) || near.w < c.w - .3) continue;
    for (int j = max(first, k * ${GAP} + (first - k * ${GAP} & 3)); j < min(last, (k + 1) * ${GAP}); j += 4) {
      vec4 o = at(j);
      float above = smoothstep(.3, .8, o.w - c.w) * smoothstep(1.2, 2.4, abs(float(j - i)) * ${STEP});
      float gap = max(0., distance(o.xy, p) - W);
      shadow = max(shadow, above * exp(-gap * 2.6));
    }
  }
  float s = float(i) * ${STEP}, side = sign(v) * .37;
  // These change only along the strand: read here, they cost nothing per pixel.
  paint.x = smoothstep(.35, .8, textureLod(bristles, vec2(.4 + v * .004, s / 29.), 0.).b);
  paint.y = textureLod(bristles, vec2(.77, s / 38.), 0.).r;
  paint.z = textureLod(bristles, vec2(side, s / 9.), 0.).r + .5 * textureLod(bristles, vec2(side + .2, s / 2.), 0.).g;
  brush = vec2(v, s);
  light = vec4(cos(c.z), sin(c.z), shadow, bend * v * W);
  gl_Position = vec4(p * view.xy, -c.w / 40., 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D bristles;
uniform vec3 tint; // oklab
uniform float strokes;
uniform bool edge;
in vec2 brush;
in vec4 light;
in vec3 paint;
out vec4 color;
vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
void main() {
  float v = brush.x, s = brush.y;
  float dry = paint.x, load = paint.y;
  // The rim wavers a little with the bristles, more where the brush runs dry, and stays in one piece.
  float rim = 1. - abs(v) - (.004 + .012 * dry) * paint.z;
  float cover = clamp(rim / fwidth(v) + .5, 0., 1.);
  if (!edge && cover < 1.) discard;
  vec4 fine = texture(bristles, vec2(v * .5 * strokes / 512., s / 17.), .4);
  vec4 broad = textureLod(bristles, vec2(v * .06 + .31, s / 17.), 0.);
  float streak = (fine.r - .5) * .34 + (fine.g - .5) * .24 + (broad.g - .5) * .30;
  float facing = dot(light.xy, vec2(.35, .94));
  float tone = .42 - .23 * facing + .15 * v - .20 * light.w + (broad.r - .5) * .4 + (load - .5) * .5;
  tone += streak * (.75 + .5 * light.z);
  tone -= light.z * (.4 + (fine.g - .5) * .6);
  // The thinnest marks fade out before they get narrower than a pixel.
  float crisp = clamp(1.7 - fwidth(v) * .5 * strokes, 0., 1.);
  tone += crisp * smoothstep(.80, .98, fine.b) * .22 * smoothstep(.12, .5, tone);
  // Dry marks: the paint thins and lets a lighter coat through.
  float bare = fine.a + .5 * fine.b + .25 * v * v + .25 * dry + .3 * tone;
  tone += crisp * .45 * smoothstep(1.5, 1.9, bare) * smoothstep(.1, .4, tone);
  tone = clamp(max(tone, .1 + .4 * streak), 0., 1.); // even the darkest passes keep their marks
  vec3 dark = vec3(.19, tint.yz * .5);
  vec3 pale = vec3(mix(tint.x, .95, .6), tint.y * .62, tint.z * .95 + .012);
  vec3 lab = tone < .5 ? mix(dark, tint, tone * 2.) : mix(tint, pale, tone * 2. - 1.);
  color = vec4(rgb(lab), 1.) * cover;
}`;

/** Paint left by the bristles: noise that is fine across the brush and very long along it. */
function bristles() {
  const [across, along] = [512, 256];
  const data = new Uint8Array(across * along * 4);
  const layers = [[512, 5], [128, 4], [256, 7], [256, 3]];
  layers.forEach(([cells, knots], channel) => {
    const paint = Array.from({ length: cells * knots }, (_, i) => Math.fround(chance(i * 1.37 + channel * 971)));
    const row = new Float64Array(cells + 1);
    for (let y = 0; y < along; y++) {
      const f = (y / along) * knots;
      const [from, to] = [Math.floor(f) * cells, ((Math.floor(f) + 1) % knots) * cells];
      const t = smooth(f % 1);
      for (let c = 0; c < cells; c++) row[c] = paint[from + c] + (paint[to + c] - paint[from + c]) * t;
      row[cells] = row[0];
      for (let x = 0; x < across; x++) {
        const g = (x / across) * cells;
        const c = Math.floor(g);
        data[(y * across + x) * 4 + channel] = 255 * (row[c] + (row[c + 1] - row[c]) * smooth(g - c));
      }
    }
  });
  return { data, across, along };
}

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

/**
 * The strand as a list of points: x, y, heading, height.
 * Loops turn left then right, and each crosses itself with the same sign, the way added turns are stored.
 */
function strand(out: Float32Array, tight: Float32Array, time: number, slope: number) {
  const lean = (i: number) => (i % 2 ? 0.2 : -0.2) + (chance(i + SEED) - 0.5) * 0.6 + 0.03 * Math.sin(time * 0.6 + i * 1.7);
  const loops = Array.from({ length: LOOPS }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const size = 0.95 + chance(i + SEED + 17) * 0.3 + 0.02 * Math.sin(time * 0.8 + i * 2.1);
    const turn = side * 2 * Math.PI + lean(i + 1) - lean(i);
    return { at: 0, side, turn, half: size * (Math.abs(turn) / 2 + Math.sin(Math.abs(turn) / 2)), reach: (Math.abs(turn) * size) / 1.8128 };
  });
  // Tighter means less strand left between one crossing and the next.
  const spacing = (i: number) => loops[i].half + loops[i + 1].half + (7.2 + 2.8 * chance(i + SEED + 47)) / tight[i];
  loops[REACH].at = (COLUMNS * STEP) / 2;
  for (let i = REACH + 1; i < loops.length; i++) loops[i].at = loops[i - 1].at + spacing(i - 1);
  for (let i = REACH - 1; i >= 0; i--) loops[i].at = loops[i + 1].at - spacing(i);
  let [x, y, heading, sx, sy, count] = [0, 0, 0, 0, 0, 0];
  for (let j = 0; j < COLUMNS; j++) {
    const s = j * STEP;
    let height = 0;
    let bend = 0;
    for (const { at, side, turn, reach } of loops) {
      const u = (s - at) / reach;
      if (u < -2) break; // this loop and the next ones are still ahead
      if (u < 2) bend += (turn / (reach * 1.8128)) * Math.exp(-(u ** 4));
      // The way out of a loop passes over its way in, or under it when the loop turns the other way.
      height += side * smooth(clamp(u * 1.4 + 0.5, 0, 1));
    }
    heading += bend * STEP;
    x += Math.cos(heading) * STEP;
    y += Math.sin(heading) * STEP;
    out[j * 4] = x;
    out[j * 4 + 1] = y;
    out[j * 4 + 2] = heading;
    out[j * 4 + 3] = height + s * 0.012;
    if (s > loops[REACH - 1].at - 3 && s < loops[REACH + 1].at + 3) {
      sx += x;
      sy += y;
      count++;
    }
  }
  // The strand is laid down from one end, then turned and moved so that its middle loop sits as planned.
  const planned = slope + (lean(REACH) + lean(REACH + 1)) / 2 + loops[REACH].side * Math.PI;
  const turned = planned - out[(COLUMNS / 2) * 4 + 2];
  const [cos, sin] = [Math.cos(turned), Math.sin(turned)];
  for (let j = 0; j < COLUMNS * 4; j += 4) {
    const [dx, dy] = [out[j] - sx / count, out[j + 1] - sy / count];
    out[j] = dx * cos - dy * sin;
    out[j + 1] = dx * sin + dy * cos;
    out[j + 2] += turned;
  }
  return loops.map((loop) => loop.at / STEP);
}

type Props = {
  tint?: string;
  /** Loops across a 4:3 frame. Wider frames show more of the strand. */
  twist?: number;
  /** Bristle marks across the brush. */
  strokes?: number;
  /** Pace of the slow drift at rest. 0 holds still. */
  speed?: number;
  label?: string;
  /** Content laid over the strand, such as a title. Its links and buttons still work, the rest lets the hand through. */
  children?: ReactNode;
};

export default function Coil({ tint = "#2f7040", twist = 3, strokes = 360, speed = 1, label = "Twist", children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ tint, strokes, speed, target: twist, hand: 0, wake: () => {}, grab: (_x: number, _y: number) => {} });
  const drag = useRef<{ x: number; from: number } | null>(null);

  useEffect(() => {
    Object.assign(live.current, { tint, strokes, speed });
    live.current.wake();
  }, [tint, strokes, speed]);

  function wind(value: number) {
    live.current.target = clamp(value, MIN, MAX);
    canvas.current?.setAttribute("aria-valuenow", live.current.target.toFixed(1));
    live.current.wake();
  }
  useEffect(() => wind(twist), [twist]);

  useEffect(() => {
    const node = canvas.current!;
    const gl = node.getContext("webgl2", { antialias: false })!;
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const points = new Float32Array(COLUMNS * 4);
    const tight = new Float32Array(LOOPS).fill(state.target);
    const pull = new Float32Array(LOOPS);
    const knots = new Float32Array(KNOTS * 4);
    let loops: number[] = [];
    let [frame, last, time, seen] = [0, 0, 0, true];
    let program: WebGLProgram | null = null;
    let uniform: Record<string, WebGLUniformLocation | null> = {};

    function setup() {
      if (gl.isContextLost()) return;
      program = gl.createProgram()!;
      uniform = {};
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      const { data, across, along } = bristles();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, across, along, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
      if (sharp) gl.texParameteri(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      // Neighboring quads share their corners, so each one is computed once.
      const corners: number[] = [];
      const quad = (column: number, k: number) => {
        const a = column * (ACROSS + 1) + k;
        const b = a + ACROSS + 1;
        corners.push(a, b, a + 1, a + 1, b, b + 1);
      };
      for (let c = 0; c < SIGHT; c++) for (let k = 0; k < ACROSS; k++) quad(c, k);
      for (let c = 0; c < SIGHT; c++) for (const k of [0, ACROSS - 1]) quad(c, k); // then the two rims alone
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** Using a program too early freezes the page until it is compiled. True once it can be used. */
    function ready() {
      if (uniform.view) return true;
      const compiling = gl.getExtension("KHR_parallel_shader_compile");
      if (compiling && !gl.getProgramParameter(program!, compiling.COMPLETION_STATUS_KHR)) return false;
      gl.useProgram(program);
      for (const name of ["knots", "view", "tint", "strokes", "edge"]) uniform[name] = gl.getUniformLocation(program!, name);
      return true;
    }

    function draw() {
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h || gl.isContextLost()) return;
      if (!ready()) return state.wake();
      const density = Math.min(2, Math.sqrt(8e6 / (w * h)));
      const [pw, ph] = [Math.round(w * density), Math.round(h * density)];
      if (node.width !== pw || node.height !== ph) [node.width, node.height] = [pw, ph];
      gl.viewport(0, 0, pw, ph);
      const radius = scale(w, h);
      loops = strand(points, tight, time, -Math.atan2(h, w) * 0.7);
      const [right, top] = [w / radius / 2 + 1, h / radius / 2 + 1];
      const inside = (i: number) => Math.abs(points[i * 4]) < right && Math.abs(points[i * 4 + 1]) < top;
      let [first, end] = [0, COLUMNS - 1];
      while (first < end && !inside(first)) first += 4;
      while (end > first && !inside(end - 1)) end--;
      end = Math.min(end, first + SIGHT);
      // Sent with the draw itself, so no texture or buffer is refilled while the graphics card reads it.
      for (let k = 0; k < KNOTS; k++) {
        const from = (Math.floor(first / GAP) - 3 + k) * GAP * 4;
        knots.set(points.subarray(from, from + 4), k * 4);
      }
      gl.uniform4fv(uniform.knots, knots);
      gl.uniform4f(uniform.view, (2 * radius) / w, (2 * radius) / h, first, end);
      gl.uniform3f(uniform.tint, ...oklab(state.tint));
      gl.uniform1f(uniform.strokes, state.strokes);
      gl.clearColor(0, 0, 0, 0);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // The highest stroke hides the others, then every edge blends over what lies beneath.
      for (const edge of [0, 1]) {
        gl.uniform1i(uniform.edge, edge);
        gl.depthMask(!edge);
        // Only the rims have a soft edge, and an index takes two bytes.
        gl.drawElements(gl.TRIANGLES, (end - first) * (edge ? 2 : ACROSS) * 6, gl.UNSIGNED_SHORT, edge * SIGHT * ACROSS * 6 * 2);
      }
    }

    /** Torsion enters under the hand, then spreads from loop to loop. True once everything has settled. */
    function relax(dt: number) {
      let rest = true;
      for (let i = 0; i < tight.length; i++) {
        const near = Math.exp(-((i - REACH - state.hand) ** 2) / 1.4);
        const sides = (tight[i - 1] ?? tight[i]) + (tight[i + 1] ?? tight[i]);
        const force = (state.target - tight[i]) * (9 + 60 * near) + (sides - 2 * tight[i]) * 40 - pull[i] * 9;
        pull[i] += force * dt;
      }
      for (let i = 0; i < tight.length; i++) {
        tight[i] = clamp(tight[i] + pull[i] * dt, MIN - 0.3, MAX + 0.3);
        if (Math.abs(pull[i]) > 0.002 || Math.abs(state.target - tight[i]) > 0.002) rest = false;
      }
      return rest;
    }

    function tick(now: number) {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let rest = calm.matches;
      if (rest) tight.fill(state.target);
      else {
        for (let k = 0; k < 4; k++) rest = relax(dt / 4);
        time += dt * state.speed;
      }
      draw();
      if (seen && !frame && !(rest && (calm.matches || !state.speed))) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    /** Finds the loop nearest to a point of the frame, in px. */
    state.grab = (x, y) => {
      const { clientWidth: w, clientHeight: h } = node;
      const radius = scale(w, h);
      let [at, nearest] = [0, Infinity];
      for (let i = 0; i < COLUMNS; i++) {
        const away = Math.hypot(points[i * 4] * radius + w / 2 - x, h / 2 - points[i * 4 + 1] * radius - y);
        if (away < nearest) [at, nearest] = [i, away];
      }
      const far = loops.map((loop) => Math.abs(loop - at));
      state.hand = far.indexOf(Math.min(...far)) - REACH;
    };

    setup();
    const size = new ResizeObserver(() => seen && draw());
    size.observe(node);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const { signal } = mounted;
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

  return (
    <div className="coil">
      <style>{`
.coil{position:relative;width:100%;height:100%;overflow:hidden}
.coil canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline:none;-webkit-tap-highlight-color:transparent}
.coil canvas:active{cursor:grabbing}
.coil canvas:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:-4px}
.coil>div{position:relative;height:100%;pointer-events:none}
.coil>div :is(a,button,input,select,textarea,label){pointer-events:auto}
`}</style>
      <canvas
        ref={canvas}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={twist}
        onPointerDown={(e) => {
          if (e.button) return;
          const box = e.currentTarget.getBoundingClientRect();
          const zoom = e.currentTarget.clientWidth / box.width;
          live.current.grab((e.clientX - box.left) * zoom, (e.clientY - box.top) * zoom);
          drag.current = { x: e.clientX, from: live.current.target };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const travel = (e.clientX - drag.current.x) / e.currentTarget.getBoundingClientRect().width;
          wind(drag.current.from + travel * TURNS_PER_WIDTH);
        }}
        onPointerCancel={() => drag.current && wind(drag.current.from)} // the page took the finger to scroll
        onLostPointerCapture={() => (drag.current = null)}
        onKeyDown={(e) => {
          const step = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 1, PageDown: -1, Home: -MAX, End: MAX }[e.key];
          if (!step) return;
          e.preventDefault();
          live.current.hand = 0;
          wind(live.current.target + step);
        }}
      />
      {children && <div>{children}</div>}
    </div>
  );
}
