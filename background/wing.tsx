import { useEffect, useRef, type ReactNode } from "react";

export const meta = {
  title: "Wing",
  gesture: "hover",
  tags: ["butterfly", "structural-color", "background", "hero"],
  caption: "Ridges on the wing scales of a male purple emperor butterfly make a purple seen only at some angles.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "light",
  duration: 8200,
};
export const scene = { width: 640, height: 480 };
export const demo = [
  ["move", 0.04, 0.3, 400],
  ["move", 0.7, 0.24, 2900],
  ["wait", 300],
  ["move", 0.44, 0.56, 1500],
  ["move", 0.08, 0.72, 1500],
  ["move", 0.38, 0.45, 1200],
  ["wait", 400],
];
export const params = {
  base: { color: "#3d2e35" },
  flash: { color: "#6527a6" },
  scale: { value: 1, min: 0.7, max: 2, step: 0.05 },
  spread: { value: 1, min: 0.4, max: 1.6, step: 0.05 },
};

// One scale of the wing, in px.
const WIDTH = 8.5;
const LENGTH = 22;
const ROW = 10.5; // from one row to the next
const HOME = [0.38, 0.45]; // where the light waits when no hand carries it, as a share of the frame
const SHELF = 256; // scales per line in the small textures that describe them
const FIELDS = 12; // numbers per scale, 4 to a pixel: x, y, heading, seed / width, length, tone, shadow / its slope
const SETTLE = 1.05; // seconds the slowest scale needs to finish turning

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smooth = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Stable pseudo random numbers, so the wing is the same on every visit. */
const chance = (a: number, b = 0) => {
  let n = Math.imul(a | 0, 1597334673) ^ Math.imul(b | 0, 3812015801);
  n = Math.imul(n ^ (n >>> 15), 2246822519);
  n = Math.imul(n ^ (n >>> 13), 3266489917);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
function noise(x: number, y: number, layer: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  const at = (a: number, b: number) => chance(i + a + layer * 131, j + b) * 2 - 1;
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}

/**
 * Lays the scales. The wing hangs from a point outside the frame, up on the left, and its veins fan out from there.
 * It goes row by row from the margin inward, each row over the foot of the row before it, and yields after each one,
 * so that a slow machine can spread the work over a few frames.
 */
function* lay(w: number, h: number, scale: number) {
  const m = Math.min(w, h);
  const root = [-0.35 * m, -0.45 * m];
  const reach = Math.hypot(0.74 * w - root[0], 0.62 * h - root[1]);
  const fan = (0.62 * m) / (0.68 * reach); // angle between two veins
  const middle = Math.atan2(0.5 * h - root[1], 0.42 * w - root[0]);
  const veins = Array.from({ length: 13 }, (_, k) => middle + (k - 6.42 + (chance(k, 5) - 0.5) * 0.3) * fan);
  const unit = scale * clamp(m / 420, 0.7, 1); // a little finer in a small frame
  const [wide, long, row] = [WIDTH * unit, LENGTH * unit, ROW * unit];
  const cells = veins.slice(1).map((to, k) => ({ k, from: veins[k], to })).filter(({ from, to }) => to > -0.2 && from < 1.9);
  const [ground, blades, tubes]: number[][] = [[], [], []];

  /** Position and heading of a scale, or nothing when it falls outside the frame. */
  function spot(r: number, angle: number) {
    const bend = angle + 0.16 * (r / reach) ** 2 - 0.1;
    const x = root[0] + r * Math.cos(bend);
    const y = root[1] + r * Math.sin(bend);
    if (x < -long || y < -long || x > w + long || y > h + long) return;
    return [x, y, bend + (0.32 * r * r) / reach ** 2];
  }

  for (let i = 0; i * row < reach; i++) {
    const fringe = i < 1;
    const line: { depth: number; under: number[]; blade: number[] }[] = [];
    for (const { k, from, to } of cells) {
      const hollow = clamp(0.5 + (6 - k) * 0.3, 0.2, 0.8); // where the membrane lies flat, kept inside the frame
      const count = Math.max(2, Math.round(((reach - i * row) * (to - from)) / (wide * (fringe ? 0.22 : 0.76))));
      for (let j = 0; j < count; j++) {
        const dice = (n: number) => chance(i * 1024 + j, k * 16 + n);
        const t = (j + 0.5 + (dice(0) - 0.5) * 0.3) / count;
        const angle = from + (to - from) * t;
        const belly = Math.sin(Math.PI * t);
        const depth = i * row + (dice(1) - 0.5) * row * 0.2 + (j % 2) * row * 0.16;
        const inner = smooth(0, 0.45 * m, depth);
        const r = reach * (1 - 0.008 * belly * belly) - depth - belly * inner * 0.09 * m;
        const at = spot(r, angle);
        if (!at) continue;
        const [x, y, heading] = at;
        const [px, py] = [(r * Math.cos(angle)) / m, (r * Math.sin(angle)) / m];
        const turn = (t - 0.5) * 0.5 * inner + noise(px * 5, py * 5, 1) * 0.14 + (dice(2) - 0.5) * (fringe ? 0.2 : 0.09);
        // Here the membrane sags between its veins, so its slope flips from one side of a vein to the other.
        const across = (hollow - t) * 1.6 + noise(px * 4.2, py * 4.2, 2) * 0.6;
        const along = noise(px * 4.2, py * 4.2, 3) * 0.62;
        const sx = along * Math.cos(angle) - across * Math.sin(angle);
        const sy = along * Math.sin(angle) + across * Math.cos(angle);
        const vein = Math.exp(-Math.min(t, 1 - t) * count * 0.55);
        const tone = 1 + (sx + sy) * -0.25 + (dice(4) - 0.5) * 0.46 - vein * 0.35 + (fringe ? 0.85 : 0);
        line.push({
          depth,
          // Broad dark scales are drawn underneath, to close the gaps between the narrow ones.
          under: !fringe && j % 3 === 0 ? [x, y, heading, dice(5), wide * 3, long, 0.5, 0, 9, 9, 0, 0] : [],
          blade: [
            x, y, heading + turn, dice(5),
            wide * (0.92 + 0.18 * dice(6)) * (fringe ? 0.42 : 1), long * (0.8 + 0.35 * dice(7)) * (fringe ? 0.66 : 1),
            tone, smooth(0.6, 2, depth / row),
            (fringe ? 9 : 0) + sx + (dice(8) - 0.5) * 0.24, sy + (dice(9) - 0.5) * 0.24, 0, 0,
          ],
        });
      }
    }
    line.sort((a, b) => a.depth - b.depth);
    for (const { under, blade } of line) {
      ground.push(...under);
      blades.push(...blade);
    }
    yield;
  }
  // The veins: thin tubes, dressed in long narrow scales.
  for (let i = 3; i * row * 0.3 < reach; i++) {
    const depth = i * row * 0.3;
    const side = ((i * 0.618) % 1) * 2 - 1;
    const r = reach - depth;
    const girth = unit * (1 + 3 * (depth / reach));
    for (const { k, from } of cells) {
      const at = spot(r, from + (side * girth) / r);
      if (!at) continue;
      const [x, y, heading] = at;
      tubes.push(x, y, heading + side * 0.05, chance(i, k * 16 + 900), wide * 0.6, long * 1.5, 1.15 - side * 0.3, 0.15, 9, 9, 0, 0);
    }
  }
  const count = (ground.length + blades.length + tubes.length) / FIELDS;
  const shelves = Math.ceil(count / SHELF);
  const scales = new Float32Array(shelves * SHELF * FIELDS);
  scales.set(ground);
  scales.set(blades, ground.length);
  scales.set(tubes, ground.length + blades.length);
  return { scales, count, shelves };
}

const VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D scales;
uniform vec2 size;
out vec2 at;
flat out vec4 kind; // width, length, seed, shadow
flat out vec2 look; // tone, number
void main() {
  ivec2 p = ivec2(gl_InstanceID % ${SHELF} * 3, gl_InstanceID / ${SHELF});
  vec4 place = texelFetch(scales, p, 0), body = texelFetch(scales, p + ivec2(1, 0), 0);
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  at = vec2((corner.x - .5) * (body.x + 6.), mix(-1., body.y + 5., corner.y));
  vec2 along = vec2(cos(place.z), sin(place.z));
  vec2 point = place.xy + along * (at.y - body.y) + vec2(-along.y, along.x) * at.x;
  kind = vec4(body.xy, place.w, body.w);
  look = vec2(body.z, float(gl_InstanceID + 1));
  gl_Position = vec4(point / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 base, flash; // oklab
uniform float density;
in vec2 at;
flat in vec4 kind;
flat in vec2 look;
layout(location=0) out vec4 rest;
layout(location=1) out vec4 lit;
layout(location=2) out vec4 number;
vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
/** Distance inside a scale, in px: nearly straight sides and three small teeth at the tip. */
float inside(vec2 p) {
  float v = p.y / kind.y;
  float half_ = kind.x * .5 * (.8 + .2 * smoothstep(0., .7, v));
  float u = p.x / half_;
  float tooth = abs(fract(u * 1.5 + .5) - .5) * 2.;
  float drop = kind.x * (.42 * tooth * (.85 + .3 * fract(kind.z * 7.3 + floor(u * 1.5 + .5) * .37)) + .22 * u * u);
  return min(half_ - abs(p.x), (kind.y - drop - p.y) * .55);
}
void main() {
  float d = inside(at);
  float cover = clamp(d * density + .5, 0., 1.);
  float under = kind.w * .66 * exp(-max(0., -inside(at - vec2(.4, 1.))) * 1.3) * step(0., at.y);
  if (max(cover, under) < .004) discard;
  float u = at.x / kind.x * 2., v = at.y / kind.y;
  // Ridges run the length of the scale. They fade where a pixel can no longer hold them.
  float fine = clamp(kind.x * density / 11. - .7, 0., 1.);
  float ridge = sin(u * 12.5 + kind.z * 6.) * fine;
  float round_ = 1. - .12 * u * u - .10 * u;
  float light = look.x * round_ * (.82 + .2 * v) * (1. + .13 * ridge);
  light += .3 * smoothstep(1.2, .2, d) * smoothstep(.6, .9, v);
  float gleam = (.78 + .22 * v) * round_ * (1. + .13 * ridge) * (.78 + .44 * kind.z);
  under *= 1. - cover;
  vec4 shade = vec4(rgb(vec3(.10, base.yz * .4)) * under, cover + under);
  rest = shade + vec4(rgb(base * vec3(light, 1, 1)) * cover, 0);
  lit = shade + vec4(rgb(flash * vec3(gleam, vec2(.3 + .7 * gleam))) * cover, 0);
  number = cover < .5 ? vec4(0) : vec4(mod(floor(look.y / vec3(1, 256, 65536)), 256.) / 255., 1);
}`;

const SCREEN = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1, 0, 1); }`;

/**
 * One pixel per scale: how lit it is, on 16 bits.
 * Here a scale lights up when its slope suits the angle between the light and the eye.
 * The hand carries the light, the eye looks straight down.
 */
const TURN = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D scales, before;
uniform vec3 lamp; // x, y, and its height above the wing, in px
uniform float reach, time; // seconds since the last frame, or -1 to settle at once
out vec4 color;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 place = texelFetch(scales, ivec2(p.x * 3, p.y), 0);
  vec2 slope = texelFetch(scales, ivec2(p.x * 3 + 2, p.y), 0).xy;
  float goal = 1. - smoothstep(reach * .86, reach, distance((lamp.xy - place.xy) / lamp.z, slope) + .03);
  float glow = dot(texelFetch(before, p, 0).rg, vec2(65280, 255)) / 65535.;
  float gap = goal - glow;
  float pace = (gap > 0. ? 11. : 8.) * (.4 + 1.3 * place.w);
  glow = time < 0. || abs(gap) < .04 ? goal : glow + gap * (1. - exp(-time * pace));
  float n = floor(glow * 65535. + .5);
  color = vec4(floor(n / 256.), mod(n, 256.), 0, 255) / 255.;
}`;

/** Picks, for each pixel, the painting at rest or the lit one, from the light of the scale it belongs to. */
const LIGHT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D rest, lit, numbers, glow;
out vec4 color;
float light(vec4 number) {
  ivec3 c = ivec3(number.rgb * 255. + .5);
  int n = c.r + c.g * 256 + c.b * 65536 - 1;
  // Each scale turns at its own moment, and quickly.
  return n < 0 ? 0. : smoothstep(.3, .7, dot(texelFetch(glow, ivec2(n % ${SHELF}, n / ${SHELF}), 0).rg, vec2(65280, 255)) / 65535.);
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 here = texelFetch(numbers, p, 0);
  vec4 a = texelFetch(numbers, p + ivec2(1, 0), 0), b = texelFetch(numbers, p - ivec2(1, 0), 0);
  vec4 c = texelFetch(numbers, p + ivec2(0, 1), 0), d = texelFetch(numbers, p - ivec2(0, 1), 0);
  float lights = light(here);
  // Only the rim of a scale has to look at its neighbors.
  if (a != here || b != here || c != here || d != here) lights = lights * .5 + (light(a) + light(b) + light(c) + light(d)) * .125;
  color = mix(texelFetch(rest, p, 0), texelFetch(lit, p, 0), lights);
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
  ] as const;
}

type Props = {
  /** Color of the wing at rest. */
  base?: string;
  /** Color the scales take when the light meets them at the right angle. */
  flash?: string;
  /** Size of the scales. */
  scale?: number;
  /** How far from the right angle a scale still lights up. */
  spread?: number;
  /** Shown over the wing, for a title or a call to action. */
  children?: ReactNode;
};

export default function Wing({ base = "#3d2e35", flash = "#6527a6", scale = 1, spread = 1, children }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ base, flash, scale, spread, stale: true, wake: () => {} });

  useEffect(() => {
    const node = canvas.current!;
    const root = node.parentElement!;
    const gl = node.getContext("webgl2", { antialias: false, depth: false })!;
    if (!gl) return;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let [width, height, size, count, shelves, density] = [0, 0, 0, 0, 0, 1]; // of the wing on screen
    let next: { w: number; h: number; scale: number; rows: ReturnType<typeof lay> } | null = null; // the one being laid
    let [frame, last, seen, ready] = [0, 0, false, false];
    let fresh = false; // just laid: the scales settle at once, and the size is checked once more
    let hand: { x: number; y: number } | null = null;
    let tapped = false; // the light visits the place of a tap, then goes home
    const lamp = { x: 0, y: 0, still: 0 }; // and for how long it has not moved
    let programs: WebGLProgram[] = []; // paints the scales, turns them, lights the picture
    let [painting, turning]: (WebGLFramebuffer | null)[] = [null, null];
    let textures: WebGLTexture[] = []; // each stays on its own unit: at rest, lit, numbers, scales, light, light before
    let now = 4;
    const uniform = (program: number, name: string) => gl.getUniformLocation(programs[program], name);

    function setup() {
      if (gl.isContextLost()) return;
      ready = false;
      width = 0;
      programs = [[VERTEX, FRAGMENT], [SCREEN, TURN], [SCREEN, LIGHT]].map((sources) => {
        const program = gl.createProgram()!;
        sources.forEach((source, i) => {
          const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
          gl.shaderSource(shader, source);
          gl.compileShader(shader);
          gl.attachShader(program, shader);
        });
        gl.linkProgram(program);
        return program;
      });
      textures = Array.from({ length: 6 }, (_, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        const texture = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        return texture;
      });
      turning = gl.createFramebuffer();
      painting = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, painting);
      const targets = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2];
      targets.forEach((target, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, target, gl.TEXTURE_2D, textures[i], 0));
      gl.drawBuffers(targets);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }

    /** True once the shaders are compiled. Asking for them sooner would freeze the page. */
    function linked() {
      const compiling = gl.getExtension("KHR_parallel_shader_compile");
      if (compiling && !programs.every((one) => gl.getProgramParameter(one, compiling.COMPLETION_STATUS_KHR))) return false;
      for (const i of [0, 1, 2]) {
        gl.useProgram(programs[i]);
        gl.uniform1i(uniform(i, "scales"), 3);
      }
      ["rest", "lit", "numbers"].forEach((name, i) => gl.uniform1i(uniform(2, name), i));
      return true;
    }

    /** Lays the wing again when the frame or the scales change size, for 12 ms at most. True once it fits. */
    function fit() {
      const { clientWidth: w, clientHeight: h } = node;
      if (!next) {
        if (w === width && h === height && size === state.scale) return true;
        next = { w, h, scale: state.scale, rows: lay(w, h, state.scale) };
      }
      const until = performance.now() + 12;
      let step = next.rows.next();
      while (!step.done && performance.now() < until) step = next.rows.next();
      if (!step.done) return false;
      ({ w: width, h: height, scale: size } = next);
      ({ count, shelves } = step.value);
      next = null;
      density = Math.min(2, Math.sqrt(8e6 / (width * height)));
      const [pw, ph] = [Math.round(width * density), Math.round(height * density)];
      [node.width, node.height] = [pw, ph];
      const shape = (unit: number, format: number, w: number, h: number) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, format === gl.RG8 ? gl.RG : gl.RGBA, gl.UNSIGNED_BYTE, null);
      };
      shape(0, gl.RGBA8, pw, ph);
      shape(1, gl.RGBA8, pw, ph);
      shape(2, count < 65536 ? gl.RG8 : gl.RGBA8, pw, ph);
      shape(4, gl.RG8, SHELF, shelves);
      shape(5, gl.RG8, SHELF, shelves);
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, SHELF * 3, shelves, 0, gl.RGBA, gl.FLOAT, step.value.scales);
      state.stale = fresh = true;
      return true;
    }

    /** The scales overlap many times over: they are painted once, at rest and lit, never while the hand moves. */
    function paint() {
      state.stale = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, painting);
      gl.viewport(0, 0, node.width, node.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.useProgram(programs[0]);
      gl.uniform2f(uniform(0, "size"), width, height);
      gl.uniform1f(uniform(0, "density"), density);
      gl.uniform3fv(uniform(0, "base"), oklab(state.base));
      gl.uniform3fv(uniform(0, "flash"), oklab(state.flash));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
    }

    /** Moves the light and turns the scales, all on the graphics card. True once nothing changes any more. */
    function shine(dt: number) {
      const still = calm.matches || fresh;
      const goal = hand ?? { x: HOME[0] * width, y: HOME[1] * height };
      const follow = still ? 1 : 1 - Math.exp(-dt * 11);
      lamp.x += (goal.x - lamp.x) * follow;
      lamp.y += (goal.y - lamp.y) * follow;
      const there = Math.abs(goal.x - lamp.x) + Math.abs(goal.y - lamp.y) < 0.2;
      if (there) Object.assign(lamp, goal);
      lamp.still = there ? lamp.still + dt : 0;
      gl.useProgram(programs[1]);
      gl.uniform1i(uniform(1, "before"), now);
      gl.uniform3f(uniform(1, "lamp"), lamp.x, lamp.y, 0.42 * Math.min(width, height, 600));
      gl.uniform1f(uniform(1, "reach"), 0.62 * state.spread);
      gl.uniform1f(uniform(1, "time"), still ? -1 : dt);
      now = 9 - now;
      gl.bindFramebuffer(gl.FRAMEBUFFER, turning);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[now], 0);
      gl.viewport(0, 0, SHELF, shelves);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (lamp.still <= SETTLE) return still && !fresh;
      if (!tapped) return true;
      hand = null;
      tapped = false;
      lamp.still = 0;
      return false;
    }

    function tick(time: number) {
      frame = 0;
      if (gl.isContextLost() || !node.clientWidth || !node.clientHeight) return;
      const fits = fit();
      ready ||= linked();
      if (!fits || !ready) return state.wake();
      if (state.stale) paint();
      const rest = shine(Math.min(0.05, Math.max(0, time - last) / 1000));
      fresh = false;
      last = time;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, node.width, node.height);
      gl.useProgram(programs[2]);
      gl.uniform1i(uniform(2, "glow"), now);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (seen && !rest) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      lamp.still = 0;
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const point = (e: PointerEvent) => {
      const box = node.getBoundingClientRect();
      const zoom = node.clientWidth / box.width;
      hand = { x: (e.clientX - box.left) * zoom, y: (e.clientY - box.top) * zoom };
      tapped = false;
      state.wake();
    };
    // A finger that scrolls the page changes nothing: it has to move sideways first, or tap.
    let landed: number | null = null; // where a finger came down, until it does either
    const down = (e: PointerEvent) => {
      if (e.pointerType === "touch") landed = e.clientX;
      else point(e);
    };
    const move = (e: PointerEvent) => {
      if (landed !== null && Math.abs(e.clientX - landed) < 8) return;
      landed = null;
      point(e);
    };
    const up = (e: PointerEvent) => landed !== null && point(e);
    const leave = (e: PointerEvent) => {
      tapped = landed !== null && e.type === "pointerleave" && !calm.matches;
      if (!tapped) hand = null;
      landed = null;
      state.wake();
    };

    setup();
    // Drawn at once when the machine is quick enough, so the old picture never shows stretched.
    const frames = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = lamp.still = 0;
      if (seen && ready) tick(performance.now());
      else state.wake();
    });
    frames.observe(node);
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
    root.addEventListener("pointerleave", leave, { signal });
    root.addEventListener("pointercancel", leave, { signal });
    calm.addEventListener("change", () => state.wake(), { signal });
    node.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      node.style.visibility = "hidden"; // some browsers would show it white, under the title
    }, { signal });
    node.addEventListener("webglcontextrestored", () => {
      node.style.visibility = "";
      setup();
      state.wake();
    }, { signal });
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      frames.disconnect();
      sight.disconnect();
      mounted.abort();
      textures.forEach((texture) => gl.deleteTexture(texture));
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  useEffect(() => {
    Object.assign(live.current, { base, flash, stale: true });
    live.current.wake();
  }, [base, flash]);

  useEffect(() => {
    Object.assign(live.current, { scale, spread });
    live.current.wake();
  }, [scale, spread]);

  return (
    <div className="wing">
      <style>{`
.wing{position:relative;width:100%;height:100%;overflow:hidden;touch-action:pan-y}
.wing canvas{position:absolute;inset:0;width:100%;height:100%}
.wing>div{position:relative;height:100%}
`}</style>
      <canvas ref={canvas} aria-hidden="true" />
      {children && <div>{children}</div>}
    </div>
  );
}
