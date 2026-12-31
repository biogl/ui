import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

export const meta = {
  title: "Dawn",
  gesture: "drag",
  keys: { ArrowRight: "one more", ArrowLeft: "one less", "1 to 5": "set the rating", Backspace: "clear it" },
  tags: ["morning-glory", "flower", "rating", "form"],
  caption:
    "Five pale veins form a star in these morning glories, which open and close here to show your rating.",
  author: { name: "Pierre Natiez", url: "https://x.com/tieepie", avatar: "https://unavatar.io/x/tieepie" },
  ground: "dark",
  duration: 5500,
};
export const scene = { width: 458, height: 300 };
export const demo = [
  ["move", 0.17, 0.56, 400],
  ["down"],
  ["wait", 320],
  ["move", 0.83, 0.56, 1050],
  ["wait", 650],
  ["move", 0.5, 0.56, 620],
  ["up"],
  ["wait", 480],
  ["move", 0.67, 0.56, 400],
  ["click", 0.67, 0.56],
  ["move", 0.83, 0.9, 260],
  ["wait", 800],
];
export const params = {
  defaultValue: { value: 4, min: 0, max: 5, step: 1 },
  ink: { color: "#2a3590" },
  size: { value: 76, min: 52, max: 96, step: 2 },
  twist: { value: 2.6, min: 1.6, max: 3.2, step: 0.1 },
};
const COUNT = 5;
const INK = "#2a3590";
const OPEN = [0.34, 1]; // keep part of the folded rim visible at small sizes
const RINGS = 40; // the shaders below are written for these three numbers
const ROUND = 200;
const WIDE = ROUND + 1;
const STEP = 1 / 120;
const LEAN = [-0.14, 0.095, -0.05, 0.16, -0.02]; // no two flowers stand quite the same way

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const whole = (rating: number) => clamp(Math.round(rating) || 0, 0, COUNT);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const rings = (row: (s: number) => number[]) =>
  new Float32Array(Array.from({ length: RINGS + 1 }, (_, i) => row(i / RINGS)).flat());

/** The shape of the cloth, ring by ring from the stem (s = 0) to the rim (s = 1). First its slope: as a bud, wide open, at the stem, and how much it curls back. */
const BEND = rings((s) => [
  0.03 + 0.6 * ramp(0.2, 0.36, s) * (1 - ramp(0.44, 0.6, s)) - 0.45 * ramp(0.48, 0.72, s),
  mix(0.11, 1.5, ramp(0.34, 0.78, s)) + 0.28 * ramp(0.8, 1, s),
  1.45 * (1 - ramp(0, 0.06, s)),
  3.6 * ramp(0.62, 1.02, s),
]);
/** Then its folds: how deep they are, how much the rim waves, how far it winds, and how far a fold leans over. */
const FOLD = rings((s) => [
  0.62 * ramp(0.2, 0.5, s),
  ramp(0.6, 1, s),
  ramp(0.2, 1, s) ** 1.2,
  0.77 * ramp(0.3, 1, s),
]);

/** The middle of the flower on the picture, and the scale that keeps it whole. Same shape as in VERTEX, on one line out of three. */
function frame(f: Flower, twist: number, ct: number, st: number, cl: number, sl: number) {
  let [left, right, low, high] = [9, -9, 9, -9];
  for (let j = 0; j < ROUND; j += 3) {
    const around = (j / ROUND) * Math.PI * 2;
    const k = Math.floor((j / ROUND) * COUNT);
    const u = ((j / ROUND) * COUNT) % 1; // 0 on a rib, 1 on the next
    const open = Math.max(0, mix(f.ribs[k], f.ribs[(k + 1) % COUNT], ramp(0, 1, u)));
    const shut = Math.max(0, 1 - open);
    const valley = Math.sin(Math.PI * u) ** 1.3;
    const wave =
      0.04 * Math.sin(around * 5 + 1.2) +
      0.02 * Math.sin(around * 8 + 0.7) +
      0.016 * Math.sin(around * 17 + 2 + Math.sin(around * 2));
    const petal = 0.03 * Math.cos(around * 5);
    const wide = open ** 0.9;
    const tall = mix(1.12, 1, open);
    let r = 0.004;
    let h = 0;
    for (let i = 0; i <= RINGS; i++) {
      const o = i * 4;
      if (i) {
        const slope = mix(BEND[o], BEND[o + 1], wide) + BEND[o + 2] - f.curl * BEND[o + 3];
        r += Math.sin(slope) / RINGS;
        h += (Math.cos(slope) / RINGS) * tall;
      }
      const flat = open * FOLD[o + 1];
      const turn = around + shut * twist * FOLD[o + 2] + shut * open * valley * FOLD[o + 3];
      const reach = Math.max(r, 0.012) * (1 - shut * valley * FOLD[o]) * (1 + flat * petal);
      const x = reach * Math.cos(turn);
      const y = reach * Math.sin(turn) * ct + (h + flat * wave) * st;
      const near = 1.1 - ((h + flat * wave) * ct - reach * Math.sin(turn) * st) * 0.16;
      const across = (x * cl + y * sl) / near;
      const up = (y * cl - x * sl) / near;
      left = Math.min(left, across);
      right = Math.max(right, across);
      low = Math.min(low, up);
      high = Math.max(high, up);
    }
  }
  return [(left + right) / 2, (low + high) / 2, 1.86 / Math.max(right - left, high - low)];
}

// Each line of the cloth has a fixed length: it bends outward to open, and curls back over the throat to close.
const VERTEX = `#version 300 es
uniform vec4 bend[41], fold[41];
uniform float ribs[5];
uniform float curl, twist;
uniform mat3 turn;
uniform vec4 layoutBox;
uniform vec3 view; // the middle of the picture, and its scale
out vec3 facing;
out vec2 cloth; // from stem to rim, then around in ribs
out float open;
float opened(int j) {
  int k = j / 40;
  return max(0., mix(ribs[k % 5], ribs[(k + 1) % 5], smoothstep(0., 1., float(j % 40) / 40.)));
}
vec3 spot(vec2 at, int i, int j, float open) {
  float around = float(j) * 6.283185307 / 200., shut = max(0., 1. - open);
  float valley = pow(sin(3.141592654 * float(j % 40) / 40.), 1.3), spread = open * fold[i].y;
  float wave = .04*sin(around*5. + 1.2) + .02*sin(around*8. + .7) + .016*sin(around*17. + 2. + sin(around*2.));
  float wound = around + shut * twist * fold[i].z + shut * open * valley * fold[i].w;
  float reach = max(at.x, .012) * (1. - shut * valley * fold[i].x) * (1. + spread * .03 * cos(around*5.));
  return vec3(reach * cos(wound), reach * sin(wound), at.y + spread * wave);
}
void main() {
  int i = gl_VertexID / 201, j = gl_VertexID % 201, next = (j + 1) % 200, last = (j + 199) % 200;
  float here = opened(j), ahead = opened(next), behind = opened(last);
  // Walk up the line from the stem. "at" is the distance to the axis and the height, "drift" how both change if it opens a little more.
  float wide = pow(here, .9), widen = .9 * wide / max(here, 1e-3), tall = mix(1.12, 1., here);
  vec2 at = vec2(.004, 0), below = at, above = at, drift = vec2(0);
  for (int n = 1; n <= min(i + 1, 40); n++) {
    float slope = mix(bend[n].x, bend[n].y, wide) + bend[n].z - curl * bend[n].w;
    vec2 way = vec2(sin(slope), cos(slope));
    above += way * vec2(1, tall) / 40.;
    if (n < i) below = above;
    if (n > i) break;
    at = above;
    drift += (vec2(way.y, -way.x * tall) * (bend[n].y - bend[n].x) * widen - vec2(0, .12 * way.y)) / 40.;
  }
  vec3 along = spot(above, min(i + 1, 40), j, here) - spot(below, max(i - 1, 0), j, here);
  vec3 around = spot(at + drift * (ahead - here), i, next, ahead) - spot(at + drift * (behind - here), i, last, behind);
  vec3 p = turn * spot(at, i, j, here);
  facing = turn * normalize(cross(along, around));
  cloth = vec2(float(i) / 40., float(j) / 40.);
  open = mix(ribs[j / 40 % 5], ribs[(j / 40 + 1) % 5], fract(cloth.y));
  float near = 1.1 - p.z * .16;
  gl_Position = vec4((p.xy - view.xy * near) * view.z * layoutBox.zw + layoutBox.xy * near, .2 - p.z * .25, near);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec3 facing;
in vec2 cloth;
in float open;
uniform vec3 ink, dusk; // oklab
uniform float glow; // 1 for a point given, 0 for the others
uniform sampler2D weave;
out vec4 color;
vec3 rgb(vec3 c) {
  vec3 m = vec3(c.x + .3963377774*c.y + .2158037573*c.z, c.x - .1055613458*c.y - .0638541728*c.z, c.x - .0894841775*c.y - 1.291485548*c.z);
  m = m*m*m;
  vec3 l = clamp(vec3(4.0767416621*m.x - 3.3077115913*m.y + .2309699292*m.z, -1.2684380046*m.x + 2.6097574011*m.y - .3413193965*m.z, -.0041960863*m.x - .7034186147*m.y + 1.707614701*m.z), 0., 1.);
  return mix(l * 12.92, 1.055 * pow(l, vec3(1./2.4)) - .055, step(.0031308, l));
}
void main() {
  float s = cloth.x, f = cloth.y;
  float across = abs(fract(f + .5) - .5); // 0 on a rib, .5 between two
  vec3 n = normalize(facing);
  bool inside = !gl_FrontFacing; // the side that shows the throat
  if (n.z < 0.) n = -n;
  float fan = smoothstep(.3, .6, s), shut = clamp(1. - open, 0., 1.);
  vec3 thread = texture(weave, vec2(f / 5., s)).rgb; // see WEAVE
  float bump = (thread.y - .5) * 1.5 * 1.25 * fan;
  n = normalize(n + normalize(cross(vec3(0, 0, 1), n) + vec3(1e-4, 0, 0)) * bump);

  // The rib: a long ray inside, a plain band outside.
  float ragged = (thread.z - .5) * .15;
  float wide = .46 * pow(max(0., 1. - s), 1.05) * smoothstep(.2, .45, s) + .01;
  float rib = inside
    ? (1.-smoothstep(wide*.35, wide, across + ragged * smoothstep(0., .1, across))) * (1.-smoothstep(.96, 1., s))
    : (1.-smoothstep(.06, .17, across + ragged * .6)) * (1.-smoothstep(.93, 1., s));
  float shown = inside ? mix(.14, .94, glow) : mix(.55, .85, glow) * mix(.75, 1., shut);

  vec3 lab = mix(dusk, ink, inside ? smoothstep(.5, .93, s) : smoothstep(.22, .62, s));
  lab = mix(lab, mix(vec3(.72, .06, -.09), vec3(.9, .012, -.035), max(glow, inside ? 0. : .5)), rib * shown * smoothstep(.2, .4, s));
  lab.x += (thread.x * 1.02 - .5) * .12 * fan;
  lab = mix(lab, vec3(.975, 0, .022), (1.-smoothstep(.3, .64, s)) * (inside ? 1. : .42));
  float soft = fwidth(s) + .003, sepal = (1.-smoothstep(-soft, soft, s - .19 + .18 * across));
  lab = mix(lab, vec3(.44, .03, -.06), inside ? 0. : sepal);

  lab.x *= mix(.5, 1.12, .5 + .5 * dot(n, vec3(-.453, .654, .604)));
  if (!inside) lab.x *= 1. - .5 * shut * pow(sin(3.14159 * fract(f)), 1.3) * smoothstep(.2, .45, s);
  lab.yz *= smoothstep(-.12, .36, lab.x); // the deepest blues go to black, not to neon
  lab.x += .1 * pow(1. - n.z, 3.) + smoothstep(.975, .995, s) * .16;
  lab.yz *= mix(.36,1.,glow);
  lab.x = mix(.28+.55*lab.x,lab.x,glow);
  color = vec4(rgb(lab), 1);
}`;

// The grain of the cloth never changes: it is painted once, unrolled on 2400 by 96 points, and read back like a photo.
const WEAVE = `#version 300 es
precision highp float;
out vec4 color;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
// Pleats that fan out from the throat.
float pleat(float f, float s) { return .6*noise(vec2(f*22., s*3.)) + .3*noise(vec2(f*55., s*5. + 7.)) + .12*noise(vec2(f*120., s*9.)); }
void main() {
  float f = gl_FragCoord.x / 2400. * 5., s = gl_FragCoord.y / 96.;
  float ragged = (noise(vec2(f*70., s*6.)) - .5) * .09 * (1.-smoothstep(.5, 1., s)) + (noise(vec2(f*24., s*4.)) - .5) * .05;
  color = vec4(pleat(f, s) / 1.02, .5 + (pleat(f + .006, s) - pleat(f - .006, s)) / 1.5, .5 + ragged / .15, 1);
}`;

function oklab(hex: string) {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : INK.slice(1), 16);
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

const SCREEN = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.);
}`;
// Average the full footprint of each screen pixel, including the translucent rim.
const RESOLVE = `#version 300 es
precision highp float;
uniform highp sampler2D source;
uniform int samples;
out vec4 color;
void main() {
  ivec2 origin = ivec2(gl_FragCoord.xy) * samples;
  color = vec4(0);
  for (int j = 0; j < samples; j++)
    for (int i = 0; i < samples; i++) color += texelFetch(source, origin + ivec2(i, j), 0);
  color /= float(samples * samples);
}`;

function painter(gl: WebGL2RenderingContext) {
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const program = (vertex: string, fragment: string) => {
    const made = gl.createProgram()!;
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(made);
    return made;
  };
  const programs = [program(VERTEX, FRAGMENT), program(SCREEN, RESOLVE), program(SCREEN, WEAVE)];
  const [petals, resolve, loom] = programs;
  const layer = gl.createFramebuffer();
  const depth = gl.createRenderbuffer();
  const [picture, threads] = [gl.createTexture(), gl.createTexture()];
  let at: Record<string, WebGLUniformLocation | null> | undefined;
  let [w, h] = [0, 0];

  const attach = (texture: WebGLTexture, filter: number, width: number, height: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, layer);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
  };

  /** What never changes: the triangles, the shape of the cloth and its grain. */
  function prepare() {
    const order: number[] = [];
    // Eight lines at a time, so that the graphics card reuses the points it has just computed.
    for (let k = 0; k < RINGS * ROUND; k++) {
      const n = (Math.floor(k / 8) % RINGS) * WIDE + Math.floor(k / 8 / RINGS) * 8 + (k % 8);
      order.push(n, n + 1, n + WIDE, n + WIDE, n + 1, n + WIDE + 1);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
    gl.useProgram(loom);
    attach(threads, gl.LINEAR, 2400, 96);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.useProgram(resolve);
    const samples = gl.getUniformLocation(resolve, "samples");
    gl.useProgram(petals);
    const names = ["ribs", "curl", "twist", "turn", "layoutBox", "view", "glow", "ink", "dusk", "weave"];
    at = Object.fromEntries(names.map((name) => [name, gl.getUniformLocation(petals, name)]));
    at.samples = samples;
    gl.uniform4fv(gl.getUniformLocation(petals, "bend"), BEND);
    gl.uniform4fv(gl.getUniformLocation(petals, "fold"), FOLD);
  }

  return {
    /** Asking a program anything before it is compiled would freeze the page. */
    waiting: () =>
      !!parallel && programs.some((p) => !gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR)),
    works: () => programs.every((p) => gl.getProgramParameter(p, gl.LINK_STATUS)),
    paint(flowers: Flower[], ink: string, twist: number, samples: number) {
      if (!at) prepare();
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      if (w !== width * samples || h !== height * samples) {
        [w, h] = [width * samples, height * samples];
        attach(picture, gl.NEAREST, w, h);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer);
      gl.bindTexture(gl.TEXTURE_2D, threads);
      gl.viewport(0, 0, w, h);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(petals);
      const [l, a, b] = oklab(ink);
      const deep = clamp(l, 0.3, 0.52); // the ribs must stay paler than the cloth
      gl.uniform3f(at!.ink, deep, a, b);
      gl.uniform3f(at!.dusk, deep + 0.12, a * 0.853 - b * 0.523, a * 0.523 + b * 0.853); // a little further round the color wheel
      gl.uniform1f(at!.twist, twist);
      // The hit regions stay fixed. Only the space for the five flowers is shared.
      const total = flowers.reduce((sum, f) => sum + 1 + f.lift * 0.56, 0);
      let edge = 0;
      flowers.forEach((f, i) => {
        const span = (1 + f.lift * 0.56) / total;
        // The bud stands up; as it opens, the flower turns its face to the reader.
        const mean = f.ribs.reduce((x, y) => x + y) / COUNT;
        const tip = mix(1.24, 0.49, mean) - f.lift * 0.14;
        const lean = mix(0.2, 0.35, mean) - f.lift * 0.28 + LEAN[i];
        const [ct, st, cl, sl] = [Math.cos(tip), Math.sin(tip), Math.cos(lean), Math.sin(lean)];
        const [x, y, fit] = frame(f, twist, ct, st, cl, sl);
        gl.uniformMatrix3fv(at!.turn, false, [cl, -sl, 0, sl * ct, cl * ct, -st, sl * st, cl * st, ct]);
        gl.uniform3f(at!.view, x, y, Math.min(mix(2, 1.72, mean), fit));
        gl.uniform4f(at!.layoutBox, (edge + span / 2) * 2 - 1, f.lift * 0.084, span, (span * w) / h);
        gl.uniform1fv(at!.ribs, f.ribs);
        gl.uniform1f(at!.curl, f.curl);
        gl.uniform1f(at!.glow, f.lit);
        gl.drawElements(gl.TRIANGLES, RINGS * ROUND * 6, gl.UNSIGNED_SHORT, 0);
        edge += span;
      });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(resolve);
      gl.uniform1i(at!.samples, samples);
      gl.viewport(0, 0, width, height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

/** One flower: how open each rib is, its color, the curl of its rim, how high it stands, and where all that is going. */
type Flower = {
  ribs: number[];
  speed: number[];
  lit: number;
  curl: number;
  lift: number;
  rise: number;
  goal: number;
  wait: number;
  still: boolean;
};
const settled = (goal: number, lift = 0, rise = 0): Flower => ({
  ribs: Array(COUNT).fill(OPEN[goal]),
  speed: Array(COUNT).fill(0),
  lit: goal,
  curl: 0,
  lift,
  rise,
  goal,
  wait: 0,
  still: true,
});

/** One small step of time. One rib leads and the joined corolla follows. Says if there is more to come. */
function grow(f: Flower, leader: number) {
  const { ribs, speed, goal } = f;
  f.lit += (goal - f.lit) * STEP * 18;
  let busy = false;
  let closing = 0;
  for (let k = 0; k < COUNT; k++) {
    const gap = OPEN[goal] - ribs[k];
    const away = Math.min((k - leader + COUNT) % COUNT, (leader - k + COUNT) % COUNT);
    const pull = (gap > 0 ? 305 : 290) * (1 - 0.265 * away);
    speed[k] += (gap * pull - speed[k] * 1.54 * Math.sqrt(pull)) * STEP;
    ribs[k] += speed[k] * STEP;
    closing -= speed[k] / COUNT;
    busy ||= Math.abs(gap) + Math.abs(speed[k]) + Math.abs(goal - f.lit) > 0.002;
  }
  // Closing is not opening played backward: the rim rolls in over the throat first.
  f.curl += (clamp(closing * 0.095, 0, 0.39) - f.curl) * STEP * 15;
  return busy || f.curl > 0.002;
}

type Props = {
  /** The rating, 0 for none. Leave it out to let the flowers keep their own. */
  value?: number;
  defaultValue?: number;
  onChange?: (rating: number) => void;
  /** What is being rated. */
  label?: string;
  /** Name of the field in a form. */
  name?: string;
  required?: boolean;
  disabled?: boolean;
  /** Color of the cloth, #rrggbb. */
  ink?: string;
  /** Width of one touch target, in px. */
  size?: number;
  /** How tightly the bud is wound, in radians. */
  twist?: number;
};

export default function Dawn({
  value,
  defaultValue = 0,
  onChange,
  label = "Rate this article",
  name,
  required,
  disabled,
  ink = INK,
  size = 76,
  twist = 2.6,
}: Props) {
  const [first, setFirst] = useState(defaultValue);
  const [own, setOwn] = useState(defaultValue);
  if (!Object.is(first, defaultValue)) {
    setFirst(defaultValue);
    setOwn(defaultValue);
  }
  const [preview, setPreview] = useState<number | null>(null);
  const rating = whole(value ?? own);
  const field = useRef<HTMLFieldSetElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const brush = useRef<ReturnType<typeof painter>>(null);
  const group = useId();

  const shown = disabled ? rating : (preview ?? rating);
  const hover = disabled ? 0 : (preview ?? 0);
  const live = useRef({ hover, rating: shown, ink, twist, refresh: () => {} });
  const hand = useRef({ id: -1, x: 0, moved: false, before: 0 });
  const asked = useRef<number | null>(null); // two clicks can come before React renders the first
  const latest = () => asked.current ?? rating;
  const rate = (next: number) => {
    if (next === latest()) return;
    asked.current = next;
    queueMicrotask(() => (asked.current = null));
    setOwn(next);
    onChange?.(next);
  };
  const off = () => field.current!.matches(":disabled"); // by us, or by a fieldset around us

  useEffect(() => {
    Object.assign(live.current, { hover, rating: shown, ink, twist });
    live.current.refresh();
  }, [shown, hover, ink, twist, size]);

  useEffect(() => {
    const form = field.current!.form;
    // The browser clears the native fields after this event, so ours waits for it.
    const reset = (e: Event) =>
      setTimeout(() => {
        if (e.defaultPrevented) return;
        setOwn(defaultValue);
        field.current?.querySelectorAll("input").forEach((input) => {
          input.checked = +input.value === whole(value ?? defaultValue);
        });
      });
    // Radios need a name to work as a group. Without one of yours, nothing is sent.
    const send = (e: FormDataEvent) => e.formData.delete(group);
    form?.addEventListener("reset", reset);
    form?.addEventListener("formdata", send);
    return () => {
      form?.removeEventListener("reset", reset);
      form?.removeEventListener("formdata", send);
    };
  }, [defaultValue, value, group]);

  useEffect(() => {
    const node = canvas.current!;
    const state = live.current;
    const gl = node.getContext("webgl2", { antialias: false, depth: false });
    if (!gl) return;
    brush.current ??= painter(gl);
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const flowers = Array.from({ length: COUNT }, (_, i) => settled(+(i < state.rating)));
    let [queued, last, spare, seen] = [0, 0, 0, false];

    /** One small step of time for all. Says if there is more to come. */
    const step = () => {
      let busy = false;
      flowers.forEach((f, i) => {
        const up = +(state.hover === i + 1);
        f.rise += ((up - f.lift) * 310 - f.rise * 32) * STEP;
        f.lift += f.rise * STEP;
        if (Math.abs(up - f.lift) + Math.abs(f.rise) < 0.001) [f.lift, f.rise] = [up, 0];
        else busy = true;
        if (f.wait > 0) f.wait -= STEP;
        else if (f.still) return;
        else if (!grow(f, i)) {
          flowers[i] = settled(f.goal, f.lift, f.rise);
          return;
        }
        busy = true;
      });
      return busy;
    };
    const draw = () => {
      const density = clamp(Math.ceil(devicePixelRatio), 1, 3);
      const [width, height] = [node.clientWidth * density, node.clientHeight * density];
      if (!width || !height) return;
      if (node.width !== width || node.height !== height) [node.width, node.height] = [width, height];
      brush.current!.paint(flowers, state.ink, state.twist, 6 / density);
      node.dataset.ready = "";
    };
    const tick = (now: number) => {
      queued = 0;
      if (gl.isContextLost()) return void delete node.dataset.ready;
      let busy = true;
      if (!brush.current!.waiting()) {
        if (!brush.current!.works()) return;
        spare += clamp((now - last) / 1000, 0, 0.05);
        for (; spare >= STEP; spare -= STEP) busy = step();
        draw();
      }
      last = now;
      if (busy) queued = requestAnimationFrame(tick);
    };
    const refresh = () => {
      flowers.forEach((f, i) => {
        const goal = +(i < state.rating);
        if (calm.matches || !seen) flowers[i] = settled(goal, +(state.hover === i + 1));
        else if (f.goal !== goal) {
          f.wait = 0.034 * Math.max(0, goal ? state.rating - 1 - i : i - state.rating);
          f.goal = goal;
          f.still = false;
        }
      });
      if (!seen || queued) return;
      last = performance.now();
      queued = requestAnimationFrame(tick);
    };
    state.refresh = refresh;
    const lost = (e: Event) => {
      e.preventDefault();
      delete node.dataset.ready;
    };
    const restored = () => {
      brush.current = painter(gl);
      refresh();
    };
    calm.addEventListener("change", refresh);
    addEventListener("resize", refresh); // zooming changes the density, not the size
    node.addEventListener("webglcontextlost", lost);
    node.addEventListener("webglcontextrestored", restored);
    const resize = new ResizeObserver(refresh);
    resize.observe(node);
    const sight = new IntersectionObserver((entries) => {
      seen = entries.at(-1)!.isIntersecting;
      if (!seen) {
        cancelAnimationFrame(queued);
        queued = 0;
      }
      refresh();
    });
    sight.observe(node);
    return () => {
      cancelAnimationFrame(queued);
      state.refresh = () => {};
      calm.removeEventListener("change", refresh);
      removeEventListener("resize", refresh);
      node.removeEventListener("webglcontextlost", lost);
      node.removeEventListener("webglcontextrestored", restored);
      resize.disconnect();
      sight.disconnect();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  function read(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return clamp(Math.floor(((e.clientX - rect.left) * COUNT) / rect.width) + 1, 1, COUNT);
  }
  function focus(n: number) {
    field.current!.querySelectorAll("input")[Math.max(n, 1) - 1].focus({ preventScroll: true });
  }
  function press(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary || off()) return;
    hand.current = { id: e.pointerId, x: e.clientX, moved: false, before: rating };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {} // a pointer made by a script cannot be captured
    setPreview(read(e));
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || off()) return;
    const h = hand.current;
    if (h.id === e.pointerId) h.moved ||= Math.abs(e.clientX - h.x) > 5;
    else if (e.pointerType !== "mouse") return;
    setPreview(read(e));
  }
  function release(e: PointerEvent<HTMLDivElement>) {
    const h = hand.current;
    if (e.pointerId !== h.id) return;
    cancel();
    if (off()) return;
    const n = read(e);
    focus(n);
    field.current!.dataset.pointer = "";
    rate(!h.moved && n === rating && n === h.before ? 0 : n);
  }
  function cancel() {
    hand.current.id = -1;
    setPreview(null);
  }
  function type(e: KeyboardEvent) {
    delete field.current!.dataset.pointer;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    setPreview(null);
    const more = Math.min(latest() + 1, COUNT);
    const less = Math.max(latest() - 1, 1);
    const keys: Record<string, number> = {
      ArrowRight: more,
      ArrowDown: more,
      ArrowLeft: less,
      ArrowUp: less,
      Home: 1,
      End: COUNT,
      Backspace: 0,
      Delete: 0,
    };
    // By place too: on a French keyboard, the key marked 1 types "&".
    const digit = /^[0-5]$/.exec(e.key)?.[0] ?? /^Digit([0-5])$/.exec(e.code)?.[1];
    const next = digit ? +digit : keys[e.key];
    if (next === undefined) return;
    e.preventDefault();
    rate(next);
    focus(next);
  }
  return (
    <div className="dawn">
      <style>{CSS}</style>
      <fieldset
        ref={field}
        disabled={disabled}
        onKeyDown={type}
        onClick={(e) => {
          // A <label> around us would send this click to the first radio, and rate 1.
          if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
        }}
        onBlur={(e) => {
          const inside = (to: Element | null) => e.currentTarget.contains(to);
          // When the whole window loses the focus, the field keeps it.
          if (!inside(e.relatedTarget) && !inside(document.activeElement))
            delete e.currentTarget.dataset.pointer;
        }}
        style={{ "--span": clamp(size, 52, 96) * COUNT + "px", "--ink": ink } as CSSProperties}
      >
        <legend>{label}</legend>
        <div className="dawn-title" aria-hidden="true">
          <span>{label}</span>
          <span>
            <b>{shown || "–"}</b> / 5
          </span>
        </div>
        <div
          className="dawn-row"
          onPointerDown={press}
          onPointerMove={move}
          onPointerUp={release}
          onPointerLeave={() => {
            if (hand.current.id < 0) setPreview(null);
          }}
          onPointerCancel={cancel}
          onLostPointerCapture={cancel}
        >
          <canvas aria-hidden="true" ref={canvas} />
          {Array.from({ length: COUNT }, (_, i) => (
            <span key={i} data-open={i < shown || undefined}>
              <input
                type="radio"
                name={name ?? group}
                value={i + 1}
                checked={rating === i + 1}
                required={required}
                aria-label={`${i + 1} out of 5`}
                onChange={() => rate(i + 1)}
              />
              <svg aria-hidden="true" viewBox="0 0 40 40">
                <path
                  fill="currentColor"
                  d="M20 2Q25 12 38 15Q29 23 31 35Q20 29 9 35Q11 23 2 15Q15 12 20 2Z"
                />
              </svg>
            </span>
          ))}
        </div>
      </fieldset>
    </div>
  );
}
// The stars stand in when WebGL2 cannot. They wait half a second, the time the flowers need to come.
const CSS = `
.dawn{contain:layout;display:grid;grid-template-columns:minmax(0,1fr);place-items:center;width:100%;height:100%}
.dawn :is(fieldset,legend,input,canvas){margin:0;border:0;padding:0;min-width:0;max-width:none;background:none}
.dawn fieldset{width:var(--span);max-width:96%;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.01em;color:light-dark(#17181a,#fff);-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.dawn fieldset:disabled{opacity:.45}
.dawn legend{position:absolute;width:1px;height:1px;overflow:hidden;opacity:0}
.dawn-title{display:flex;align-items:baseline;justify-content:space-between;margin:0 4px 22px;gap:12px}
.dawn-title span:first-child{min-width:0;overflow-wrap:anywhere}
.dawn-title span:last-child{direction:ltr;white-space:nowrap;font-size:13px;font-weight:400;font-variant-numeric:tabular-nums;color:light-dark(#666,#aaa)}
.dawn-title b{font-size:16px;font-weight:500;color:light-dark(#17181a,#fff)}
.dawn-row{position:relative;margin:0;display:flex;direction:ltr;aspect-ratio:5;touch-action:pan-y;-webkit-tap-highlight-color:transparent;cursor:pointer}
.dawn fieldset:disabled .dawn-row{cursor:default}
.dawn-row>span{margin:0;display:grid;place-items:center;position:relative;width:20%;cursor:inherit;color:light-dark(#ddd,#484848);forced-color-adjust:none}
.dawn input{position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none}
.dawn canvas{position:absolute;left:0;top:-25%;width:100%;height:150%;pointer-events:none}
.dawn canvas:not([data-ready]),.dawn canvas[data-ready]~span svg{visibility:hidden}
.dawn svg{width:80%;height:80%;animation:dawn-late .5s}
@keyframes dawn-late{from,to{opacity:0}}
.dawn [data-open]{color:var(--ink)}
.dawn fieldset:not([data-pointer]) .dawn-row>span:has(:focus-visible){outline:2px solid light-dark(#2231dd,#8c9bff);border-radius:50%;outline-offset:-2px}
.dawn-row:active>span{outline:none}
`;
