import { useEffect, useRef, type CSSProperties } from "react";

export const meta = {
  title: "Preen",
  gesture: "hover",
  tags: ["feather", "ornament", "divider"],
  caption: "Tiny hooks hold a feather together, and a bird nibbles it from base to tip to fasten them again.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "light",
  duration: 8200,
};
export const scene = { width: 560, height: 330 };
export const demo = [
  ["move", 0.93, 0.32, 500],
  ["wait", 200],
  ["move", 0.72, 0.4, 700],
  ["move", 0.34, 0.66, 1500],
  ["move", 0.4, 0.92, 400],
  ["wait", 1000],
  ["move", 0.2, 0.72, 500],
  ["move", 0.62, 0.5, 1500],
  ["move", 0.99, 0.3, 1200],
  ["wait", 1200],
];
export const params = {
  tint: { color: "#3d669e" },
  angle: { value: -19, min: -60, max: 60, step: 1 },
  barbs: { value: 900, min: 600, max: 1500, step: 50 },
  stiffness: { value: 1, min: 0.4, max: 2.5, step: 0.1 },
};

// On a real feather the hooks sit on finer branches, the barbules. Here one hook stands for all those between two barbs.
// Lengths are in feathers: the shaft measures 1.
const BEND = 0.34; // how much the shaft turns from end to end, in radians
const FIRST = 0.07; // where the first barbs grow
const DOWN = 0.25; // where the loose down has given way to the vane
const REACH = 0.05; // how wide a hand is felt
const MARGIN = 17; // px left around the feather
const SEGMENTS = 22; // per barb
const STEP = 1 / 240;

const HOLD = 16000; // pull between two hooked barbs
const ZIP = 420; // barbs fastened per second, at most
const LAG = 0.09; // seconds between the hand and the first hook

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function random(seed: number) {
  let s = seed * 7919;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Where an arc leads after `t` of its length, when its heading goes from `from` to `from + turn`. */
function along(from: number, turn: number, t: number) {
  const k = Math.abs(turn) < 1e-4 ? 1e-4 : turn;
  return [(Math.sin(from + k * t) - Math.sin(from)) / k, (Math.cos(from) - Math.cos(from + k * t)) / k];
}

type Barb = { x: number; y: number; heading: number; side: number; lean: number; curl: number; length: number; at: number; loose: number };

/** Half width of the vane, `x` along the shaft: a slow swell, then a rounded end a little past the shaft. */
function outline(x: number, wide: boolean) {
  const crest = wide ? 0.7 : 0.56;
  const swell = mix(0.5, 1, smooth(-0.05, crest, x));
  const end = Math.max(0, (x - crest) / (1.035 - crest));
  return (wide ? 0.142 : 0.062) * swell * Math.max(0, 1 - end ** 2.3) ** 0.62;
}

/** A flight feather: a narrow vane above the shaft, a wide one below, down at the base. */
function grow(count: number) {
  const chance = random(5);
  const barbs: Barb[] = [];
  const half = Math.round(count / 2);
  for (const side of [-1, 1]) {
    for (let i = 0; i < half; i++) {
      const u = i / (half - 1);
      const at = mix(FIRST, 0.992, u);
      const loose = 1 - smooth(FIRST + 0.05, DOWN, at + (chance() - 0.5) * 0.05);
      const tip = smooth(0.45, 1, at);
      const wide = side > 0;
      const lean = mix(wide ? 0.95 : 0.74, 0.03, tip ** 1.4);
      const curl = mix(wide ? -0.5 : -0.4, 0, tip);
      // The longest barb that still ends inside the outline.
      const [far, away] = along(lean, curl, 1);
      let length = 0;
      for (let step = 0.2; step > 0.0004; step /= 2) {
        if (away * (length + step) < outline(at + far * (length + step), wide)) length += step;
      }
      const [x, y] = along(-BEND / 2, BEND, at);
      barbs.push({
        x,
        y,
        heading: -BEND / 2 + BEND * at,
        side,
        lean: lean + loose * (0.2 + (chance() - 0.5) * 0.7),
        curl: curl + loose * (chance() - 0.4) * 0.9,
        length: length * (1 + (chance() - 0.5) * mix(0.014, 0.45, loose)) * mix(1, 0.85, loose),
        at,
        loose,
      });
    }
  }
  return barbs;
}

/** A point of a barb swung by `swing`, from its root (t = 0) to its end (t = 1). */
function point(b: Barb, swing: number, t: number) {
  const [x, y] = along(b.heading + b.side * (b.lean + swing * 0.35), b.side * (b.curl + swing * 0.65), t);
  return [b.x + x * b.length, b.y + y * b.length];
}

const VERTEX = `#version 300 es
layout(location = 0) in vec4 root;  // x, y, heading, side (0 for the shaft)
layout(location = 1) in vec4 shape; // lean, curl, length, place on the shaft
layout(location = 2) in vec2 trait; // loose, chance
layout(location = 3) in float swing;
uniform vec4 view;  // center of the feather, scale in px, angle
uniform vec2 size;  // px
uniform float gap;  // px between two barbs
out vec3 place;     // t, across in px, half width in px
out vec3 rest;      // where this point lies when the vane is closed: along the shaft, away from it, then its light
flat out vec3 kind; // loose, chance, side

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float noise(float x) { float i = floor(x), f = x - i; return mix(hash(i), hash(i + 1.), f * f * (3. - 2. * f)); }
vec2 arc(float a, float k, float t) {
  k = abs(k) < 1e-4 ? 1e-4 : k;
  return vec2(sin(a + k * t) - sin(a), cos(a) - cos(a + k * t)) / k;
}
void main() {
  float t = float(gl_VertexID / 2) / ${SEGMENTS}.;
  float edge = float(gl_VertexID % 2) * 2. - 1.;
  float side = root.w, at = shape.w, loose = trait.x, chance = trait.y;
  bool shaft = side == 0.;
  float from = root.z + side * (shape.x + swing * .35);
  float turn = (shaft ? 1. : side) * (shape.y + swing * .65);
  float heading = from + turn * t;
  vec2 normal = vec2(-sin(heading), cos(heading));
  float wave = loose * t * .014 * sin(t * (7. + 9. * chance) + chance * 40.);
  vec2 p = root.xy + arc(from, turn, t) * shape.z + normal * wave;

  float wide = shaft
    ? mix(.0052, .0009, pow(t, .8)) * smoothstep(-.03, .09, t) * view.z
    : mix(gap * 1.05, .42, loose) * mix(1., .5, t * t);
  float across = edge * (max(wide, .5) + .5);
  p = p * view.z + normal * across;
  float c = cos(view.w), s = sin(view.w);
  p = mat2(c, s, -s, c) * (p - view.xy * view.z);
  gl_Position = vec4(p / size * vec2(2, -2), 0, 1);

  // Light slides along the barbs, so a swung barb shines differently.
  float shine = pow(abs(cos(heading + view.w - .35)), 6.);
  float streak = noise(at * 210. + side * 31.) * .6 + noise(at * 70. + side * 17.) * .4 - .5;
  float light = .1 * shine - .05 - .12 * exp(-t * 8.) + .06 * sin(t * 2.6) + streak * .13 + (chance - .5) * .07;
  vec2 q = arc(shape.x, shape.y, t) * shape.z;
  place = vec3(t, across, wide);
  rest = vec3(at + q.x, q.y, light);
  kind = vec3(trait, side);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 place, rest;
flat in vec3 kind;
uniform vec3 pale, tint, ink, down, bone; // oklab
out vec4 color;

vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
void main() {
  float t = place.x, across = place.y, wide = place.z;
  float edge = max(wide, .5) + .5;
  float cover = clamp(edge - abs(across), 0., 1.) * min(1., wide / .5);
  float round_ = across / edge;
  vec3 lab;
  if (kind.z == 0.) {
    lab = mix(bone, ink * vec3(1.25, 1, 1), smoothstep(.3, .95, t));
    lab.x += -.13 * round_ + .05 * (1. - round_ * round_);
  } else {
    float loose = kind.x, chance = kind.y;
    // Bars run across the whole vane at rest; each barb carries only its own piece of them.
    float f = fract(14. * pow(rest.x, 1.2) + rest.y * 2.5 + (chance - .5) * .09);
    float barred = smoothstep(.12, .5, rest.x);
    float dark = smoothstep(.5, .7, f) * (1. - smoothstep(.92, 1., f));
    lab = mix(pale, tint, max(smoothstep(-.02, .5, f), .8 * (1. - barred)));
    lab = mix(lab, ink, dark * mix(.35, 1., barred));
    lab.x += rest.z - .10 * round_;
    lab = mix(lab, down + vec3((chance - .5) * .1, 0, 0), smoothstep(.15, .75, loose));
    cover *= mix(1. - .7 * smoothstep(.97, 1., t), .85 - .5 * t, loose);
  }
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
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Every tone but the shaft follows from the tint. On a dark page the bars stay a little lighter than the page. */
function tones(hex: string, dark: boolean) {
  const [l, a, b] = oklab(hex);
  return {
    pale: [mix(l, 0.96, 0.78), a * 0.42, b * 0.34],
    tint: [l, a, b],
    ink: dark ? [0.31, a * 0.35, b * 0.4] : [0.2, a * 0.2, b * 0.22],
    down: dark ? [0.72, a * 0.18, b * 0.16] : [0.66, a * 0.2, b * 0.2],
    bone: [dark ? 0.8 : 0.84, 0.002, 0.016],
  };
}

/** The barbs, the hooks between them and the hand that undoes or fastens them. */
function plumage(barbs: Barb[]) {
  const n = barbs.length;
  const chance = random(11);
  const swing = new Float32Array(n + 1); // the shaft comes last and never swings
  const speed = new Float32Array(n);
  const aim = new Float32Array(n);
  const ruffle = new Float32Array(n);
  const closing = new Float64Array(n).fill(Infinity);
  const hooked = new Uint8Array(n); // hooked[i]: barb i holds barb i + 1
  const grip = new Float32Array(n); // how much ruffling that hook takes
  const lean = new Float32Array(n).map(() => chance() * 2 - 1);
  const joined = (i: number) => i >= 0 && i < n - 1 && barbs[i].side === barbs[i + 1].side;
  // A few hooks are weak, never too close to each other: they decide where the vane splits.
  for (let i = 0, weak = 9; i < n; i++) {
    hooked[i] = +(joined(i) && barbs[i].loose < 0.5);
    grip[i] = i === weak ? mix(0.12, 0.55, chance()) : 2;
    if (i === weak) weak += Math.round((n / 900) * mix(7, 30, chance() ** 1.5));
  }

  function brush(x: number, y: number, travel: number, now: number) {
    for (let i = 0; i < n; i++) {
      const b = barbs[i];
      if (Math.abs(b.x - x) > 0.35) continue;
      let near = Infinity;
      for (const t of [0.2, 0.5, 0.8, 1]) {
        const [px, py] = point(b, swing[i], t);
        near = Math.min(near, Math.hypot(px - x, py - y));
      }
      const touch = Math.exp(-((near / REACH) ** 2));
      if (touch < 0.02) continue;
      speed[i] -= travel * touch * 70;
      if (travel < 0) {
        ruffle[i] = Math.min(1, ruffle[i] - travel * touch * 9);
        if (touch > 0.3) closing[i] = Infinity;
      } else if (touch > 0.3 && ruffle[i] && closing[i] === Infinity) {
        const before = joined(i - 1) ? closing[i - 1] : Infinity;
        closing[i] = Math.max(now + LAG, before === Infinity ? 0 : before + 1 / ZIP);
      }
    }
  }

  /** Where each barb wants to rest: with its lock, and a lock ends where a hook has let go. */
  function settle() {
    for (let i = 0; i < n; i++) {
      if (!joined(i) || barbs[i].loose >= 0.5) continue;
      const strain = (ruffle[i] + ruffle[i + 1]) / 2;
      if (hooked[i] && strain > grip[i]) hooked[i] = 0;
      else if (!hooked[i] && strain < 0.04 && Math.abs(swing[i] - swing[i + 1]) < 0.03) {
        hooked[i] = 1;
        lean[i + 1] = chance() * 2 - 1; // it will not open the same way twice
      }
    }
    for (let from = 0, to = 0; from < n; from = to + 1) {
      let sum = ruffle[from];
      for (to = from; hooked[to]; ) sum += ruffle[++to];
      const mean = sum / (to - from + 1);
      const middle = (from + to) / 2;
      for (let i = from; i <= to; i++) {
        const gather = ((i - middle) * 0.9) / (n / 2) / barbs[i].length;
        aim[i] = mean * (0.2 + 0.3 * lean[from] + clamp(gather * 0.5, -0.2, 0.2));
      }
    }
  }

  /** One small step of time. Returns whether anything still moves. */
  function step(stiffness: number, now: number, calm: boolean) {
    const pull = 170 * stiffness;
    const drag = 1.1 * Math.sqrt(pull);
    let moving = false;
    for (let i = 0; i < n; i++) {
      if (now > closing[i]) {
        ruffle[i] -= STEP * 9;
        if (ruffle[i] <= 0) [ruffle[i], closing[i]] = [0, Infinity];
      }
      if (closing[i] < Infinity) moving = true;
      if (calm) {
        moving ||= Math.abs(aim[i] - swing[i]) > 0.001;
        swing[i] += (aim[i] - swing[i]) * 0.12;
        speed[i] = 0;
        continue;
      }
      let force = (aim[i] - swing[i]) * pull - speed[i] * drag;
      if (joined(i)) force += (swing[i + 1] - swing[i] - aim[i + 1] + aim[i]) * (hooked[i] ? HOLD : 0) + (speed[i + 1] - speed[i]) * 12;
      if (joined(i - 1)) force += (swing[i - 1] - swing[i] - aim[i - 1] + aim[i]) * (hooked[i - 1] ? HOLD : 0) + (speed[i - 1] - speed[i]) * 12;
      speed[i] += force * STEP;
      if (Math.abs(speed[i]) > 0.004 || Math.abs(aim[i] - swing[i]) > 0.001) moving = true;
    }
    if (!calm) for (let i = 0; i < n; i++) swing[i] = clamp(swing[i] + speed[i] * STEP, -0.35, 1);
    return moving;
  }
  return { barbs, swing, brush, settle, step };
}

type Props = {
  /** Color of the vane, #rrggbb. Every other tone but the shaft follows from it. */
  tint?: string;
  /** Tilt of the feather, in degrees. */
  angle?: number;
  /** How many barbs, both sides together. */
  barbs?: number;
  /** How briskly the barbs spring. */
  stiffness?: number;
  /** What a screen reader says. Leave it empty for a pure ornament. */
  label?: string;
  className?: string;
  style?: CSSProperties;
};

export default function Preen({ tint = "#3d669e", angle = -19, barbs = 900, stiffness = 1, label = "", className, style }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ tint, angle, barbs, stiffness, wake: () => {} });

  useEffect(() => {
    const node = canvas.current!;
    const gl = node.getContext("webgl2", { antialias: false, depth: false })!;
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let feather: ReturnType<typeof plumage>;
    let extent: number[][] = []; // points the frame has to hold, some with their barbs open
    let count = 0; // of barbs, as asked for
    const view = { w: 0, h: 0, angle: 0, x: 0, y: 0, scale: 1, turn: 0 };
    let program: WebGLProgram;
    let buffers: WebGLBuffer[] = []; // the barbs, their swing, the triangles of one barb
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    let [frame, last, clock, spare] = [0, 0, 0, 0];
    let [seen, ready, busy] = [false, false, true];
    let hand: number[] | null = null;
    let landed: number | null = null; // where a finger came down, until it moves sideways

    function setup() {
      if (gl.isContextLost()) return;
      ready = false;
      count = 0;
      program = gl.createProgram()!;
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
        const shader = gl.createShader(type)!;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      buffers = [gl.createBuffer()!, gl.createBuffer()!, gl.createBuffer()!];
      // Indexed triangles: instanced strips stall now and then on Apple graphics.
      const corners = Array.from({ length: SEGMENTS }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => 2 * i + k)).flat();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[2]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(corners), gl.STATIC_DRAW);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** True once the shaders are compiled. Asking for them sooner would freeze the page. */
    function linked() {
      const compiling = gl.getExtension("KHR_parallel_shader_compile");
      if (compiling && !gl.getProgramParameter(program, compiling.COMPLETION_STATUS_KHR)) return false;
      gl.useProgram(program);
      return true;
    }

    function plant() {
      count = state.barbs;
      const barbs = grow(count);
      const chance = random(3);
      feather = plumage(barbs);
      extent = barbs.flatMap((b) => [0, 0.45].flatMap((s) => [point(b, s, 0.6), point(b, s, 1)])).concat([[0, 0]]);
      view.w = 0;
      // The shaft is one more barb, drawn last, over the roots of the others.
      const fixed = new Float32Array([
        ...barbs.flatMap((b) => [b.x, b.y, b.heading, b.side, b.lean, b.curl, b.length, b.at, b.loose, chance()]),
        ...[0, 0, -BEND / 2, 0, 0, BEND, 1, 0, 0, 0],
      ]);
      const attribute = (slot: number, length: number, stride: number, start: number) => {
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot, length, gl.FLOAT, false, stride * 4, start * 4);
        gl.vertexAttribDivisor(slot, 1);
      };
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
      gl.bufferData(gl.ARRAY_BUFFER, fixed, gl.STATIC_DRAW);
      attribute(0, 4, 10, 0);
      attribute(1, 4, 10, 4);
      attribute(2, 2, 10, 8);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[1]); // stays bound for the updates
      gl.bufferData(gl.ARRAY_BUFFER, feather.swing, gl.DYNAMIC_DRAW);
      attribute(3, 1, 1, 0);
    }

    /** The largest feather that fits the frame at this angle, with room for its barbs to open. */
    function fit(w: number, h: number) {
      if (view.w === w && view.h === h && view.angle === state.angle) return;
      const turn = (state.angle * Math.PI) / 180;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const xs = extent.map(([x, y]) => x * c - y * s);
      const ys = extent.map(([x, y]) => x * s + y * c);
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const scale = Math.max(0, Math.min((w - 2 * MARGIN) / (right - left), (h - 2 * MARGIN) / (bottom - top)));
      const [x, y] = [(left + right) / 2, (top + bottom) / 2];
      Object.assign(view, { w, h, angle: state.angle, x: x * c + y * s, y: y * c - x * s, scale, turn });
    }

    function draw(w: number, h: number) {
      const density = Math.min(2, Math.sqrt(8e6 / (w * h)));
      const [pw, ph] = [Math.round(w * density), Math.round(h * density)];
      if (node.width !== pw || node.height !== ph) [node.width, node.height] = [pw, ph];
      gl.viewport(0, 0, pw, ph);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, feather.swing);
      gl.uniform4f(uniform("view"), view.x, view.y, view.scale * density, view.turn);
      gl.uniform2f(uniform("size"), pw, ph);
      gl.uniform1f(uniform("gap"), (view.scale * density * (1 - FIRST)) / (feather.barbs.length / 2));
      const dark = getComputedStyle(node).color === "rgb(255, 255, 255)";
      for (const [name, lab] of Object.entries(tones(state.tint, dark))) gl.uniform3fv(uniform(name), lab);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElementsInstanced(gl.TRIANGLES, SEGMENTS * 6, gl.UNSIGNED_SHORT, 0, feather.swing.length);
    }

    function tick(now: number) {
      frame = 0;
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h || gl.isContextLost()) return;
      if (!(ready ||= linked())) return state.wake();
      if (count !== state.barbs) plant();
      fit(w, h);
      spare += Math.min(0.05, Math.max(0, now - last) / 1000);
      last = now;
      feather.settle();
      for (; spare >= STEP; spare -= STEP) {
        clock += STEP;
        busy = feather.step(state.stiffness, clock, calm.matches);
      }
      draw(w, h);
      if (seen && busy) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      busy = true;
      if (frame || !seen) return;
      last = performance.now() - 17;
      frame = requestAnimationFrame(tick);
    };

    function stroke(e: PointerEvent) {
      // A finger that scrolls the page ruffles nothing: it has to move sideways first.
      if (!ready || (landed !== null && Math.abs(e.clientX - landed) < 8)) return;
      landed = null;
      const box = node.getBoundingClientRect();
      const [c, s] = [Math.cos(view.turn), Math.sin(view.turn)];
      const x = (((e.clientX - box.left) / box.width - 0.5) * view.w) / view.scale;
      const y = (((e.clientY - box.top) / box.height - 0.5) * view.h) / view.scale;
      const next = [x * c + y * s + view.x, y * c - x * s + view.y];
      if (hand) {
        const [dx, dy] = [next[0] - hand[0], next[1] - hand[1]];
        const parts = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (REACH / 2)));
        const heading = BEND * (clamp(next[0]) - 0.5);
        const travel = (dx * Math.cos(heading) + dy * Math.sin(heading)) / parts;
        for (let k = 1; k <= parts; k++) feather.brush(hand[0] + (dx * k) / parts, hand[1] + (dy * k) / parts, travel, clock);
        state.wake();
      }
      hand = next;
    }
    const down = (e: PointerEvent) => (landed = e.pointerType === "touch" ? e.clientX : null);
    const leave = () => (hand = landed = null);

    setup();
    // Drawn at once, so the old picture never shows stretched.
    const size = new ResizeObserver(() => {
      if (!seen || !ready) return;
      cancelAnimationFrame(frame);
      tick(performance.now());
    });
    size.observe(node);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    const mounted = new AbortController();
    const { signal } = mounted;
    node.addEventListener("pointerdown", down, { signal });
    node.addEventListener("pointermove", stroke, { signal });
    node.addEventListener("pointerleave", leave, { signal });
    node.addEventListener("pointercancel", leave, { signal });
    node.addEventListener("transitionend", () => state.wake(), { signal }); // the page turned light or dark
    node.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      node.style.visibility = "hidden"; // some browsers would show it white
    }, { signal });
    node.addEventListener("webglcontextrestored", () => {
      node.style.visibility = "";
      setup();
      state.wake();
    }, { signal });
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      size.disconnect();
      sight.disconnect();
      mounted.abort();
      gl.deleteProgram(program);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  useEffect(() => {
    Object.assign(live.current, { tint, angle, barbs, stiffness });
    live.current.wake();
  }, [tint, angle, barbs, stiffness]);

  return (
    <div className={className} style={{ width: "100%", height: "100%", ...style }}>
      <style>{`.preen{display:block;width:100%;height:100%;touch-action:pan-y;color:light-dark(#000,#fff);transition:color 1ms!important}`}</style>
      <canvas ref={canvas} className="preen" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })} />
    </div>
  );
}
