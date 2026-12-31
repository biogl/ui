import { type MouseEvent, useEffect, useRef, useState } from "react";

export const meta = {
  title: "Morph",
  gesture: "press",
  tags: ["peppered-moth", "camouflage", "bark", "theme", "dark-mode"],
  caption: "An adult peppered moth stays pale or black for life, and birds eat more of those that stand out on the bark.",
  author: { name: "Pierre Natiez", url: "https://x.com/tieepie", avatar: "https://unavatar.io/x/tieepie" },
  ground: "dark", duration: 9000,
};
export const scene = { width: 360, height: 324 }; // with room for the whole shadow
export const demo = [
  ["move", 0.44, 0.54, 700], ["wait", 300], ["down"], ["wait", 90], ["up"], ["wait", 3500],
  ["move", 0.56, 0.46, 600], ["down"], ["wait", 90], ["up"], ["wait", 3100], ["move", 0.93, 0.96, 500], ["wait", 400],
];
export const params = {
  size: { value: 272, min: 48, max: 304, step: 4 },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
};

// Lengths are in units of the drawing: the slab is 200 wide.
const SLAB = { width: 200, height: 148, round: 40, side: 7 }; // `side` is the thickness seen from above
const MOTH = { x: 101, y: 66, wing: 76, tilt: -0.2 }; // middle of the thorax, length of a front wing
const AIR = 4; // room around the slab for its edge
const ROOM = { width: SLAB.width + 2 * AIR, height: SLAB.height + SLAB.side + 2 * AIR };
const START = { x: SLAB.width * 0.3, y: SLAB.height * 0.62 }; // where the soot starts when nobody pressed

// Seconds: the soot crosses the bark, the moth stands out for a moment, its scales turn over.
const SOOT = 1;
const WAIT = 0.35;
const FLIP = 1.3;
const TOTAL = SOOT + WAIT + FLIP;

const SCREEN = `#version 300 es
out vec2 at;
void main() {
  at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.;
  gl_Position = vec4(at * 2. - 1., 0, 1);
}`;

const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
const mat2 SPIN = mat2(.8, .6, -.6, .8);
float cloud(vec2 p) {
  return noise(p) * .52 + noise(SPIN * p * 2.03 + 7.) * .28 + noise(SPIN * SPIN * p * 4.1 + 3.) * .2;
}`;

/** Birch bark: its height on two channels, then lichen, then dark pigment. */
const BARK = `#version 300 es
precision highp float;
in vec2 at;
out vec4 bark;
uniform vec2 room;
${NOISE}
void main() {
  vec2 p = vec2(at.x, 1. - at.y) * room;
  vec2 w = p + 7. * vec2(noise(p * .035), noise(p * .04 + 9.));

  // Paper layers: each one stops on a torn edge, longer across the trunk than along it.
  float field = cloud(w * vec2(.013, .042) + 3.) * 6.5 + noise(p * vec2(.09, .5)) * .16;
  float layer = floor(field), torn = field - layer;
  float curl = smoothstep(.0, .05, torn) * smoothstep(.24, .06, torn) * smoothstep(.45, .65, noise(p * .05 + layer * 9.));
  float height = (layer + smoothstep(.0, .08, torn)) * .42 + curl * .5;
  height += noise(p * vec2(.05, 1.1)) * .30 + noise(p * vec2(.12, 2.3) + 40.) * .18 + cloud(p * .5) * .2;
  float ink = .10 * hash(vec2(layer, 3.)) + .30 * curl;

  // Lenticels: short dark slits across.
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 size = vec2(30, 10.5), cell = floor(p / size) + vec2(i, j);
    float seed = hash(cell + 2.3);
    if (seed > .5) continue;
    vec2 d = p - (cell + .2 + .6 * vec2(hash(cell + 5.1), hash(cell + 8.7))) * size;
    float reach = 2. + 11. * hash(cell + 1.7) * hash(cell + 4.4), thick = .45 + .9 * hash(cell + 6.);
    d.y += .5 * sin(d.x * .5 + seed * 40.);
    d.x = max(abs(d.x) - reach, 0.);
    float slit = length(d) - thick * (.7 + .6 * noise(p * vec2(.6, .2)));
    ink = max(ink, .95 * smoothstep(.5, -.3, slit));
    height += .22 * smoothstep(1.8, .4, slit) - .5 * smoothstep(.5, -.4, slit);
  }

  // Old bark breaks into dark rough patches.
  float rough = smoothstep(.68, .80, cloud(w * vec2(.024, .045) + 21.) + .17 * noise(p * vec2(.2, .7)));
  height += rough * (cloud(p * vec2(.22, .5)) * 3. - 1.4);
  ink = max(ink, rough * (.35 + .75 * noise(p * vec2(.35, .9))));
  float fleck = noise(mat2(.99, .14, -.14, .99) * p * vec2(.42, .8) + 41.3);
  ink = max(ink, .8 * smoothstep(.76, .86, fleck) * smoothstep(.35, .7, noise(p * .06 + 30.)));

  // Lichens: thin crusts that spread, meet and break up. Below .5 they are ochre, above it green.
  float lichen = .5;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 cell = floor(p / 31.) + vec2(i, j);
    float seed = hash(cell + 63.7);
    if (seed > .72) continue;
    vec2 d = w - (cell + .1 + .8 * vec2(hash(cell + 11.), hash(cell + 17.))) * 31.;
    float big = 3. + 17. * seed * seed / .52;
    float lobe = big - length(d) - big * .55 * (cloud(p * .16 + seed * 50.) - .3) - 2.2 * (noise(p * .7) - .5);
    float on = smoothstep(-.3, .7, lobe) * (.55 + .45 * smoothstep(.3, .5, noise(p * .34 + 60.)));
    float grain = noise(p * 1.5) * .6 + noise(SPIN * p * 3.1 + 5.) * .4;
    height = mix(height, height * .8 + .35 + grain * .75, on);
    float crust = .5 * (.45 + .5 * grain);
    lichen = mix(lichen, hash(cell + 77.) < .22 ? .5 - crust : .5 + crust, on * .92);
    ink *= 1. - on * .85;
  }

  height = clamp(height / 9. + .08, 0., .999) * 255.;
  bark = vec4(floor(height) / 255., fract(height), lichen, ink);
}`;

/** The low morning light on that bark, once clean and once under soot. The slab is cut out here too. */
const LIGHT = `#version 300 es
precision highp float;
in vec2 at;
layout(location = 0) out vec4 pale;
layout(location = 1) out vec4 soot;
uniform vec2 room, spot;
uniform float scale;
uniform sampler2D bark;
${NOISE}
const vec2 SIZE = vec2(${SLAB.width}, ${SLAB.height});
const float ROUND = ${SLAB.round}., SIDE = ${SLAB.side}.;
float high(vec2 p) {
  vec4 t = texture(bark, vec2(p.x, room.y - p.y) / room);
  return (t.x * 255. + t.y) / 255. * 9.;
}
/** Distance to the edge of the slab, negative inside. */
float cut(vec2 p) {
  vec2 d = abs(p - spot - SIZE * .5) - SIZE * .5 + ROUND;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - ROUND;
}
void main() {
  vec2 p = vec2(at.x, 1. - at.y) * room;
  float e = max(.45, 1. / scale);
  float face = cut(p), under = min(face, cut(p - vec2(0, SIDE)));
  vec4 t = texture(bark, at);
  float height = high(p);
  vec2 slope = vec2(high(p + vec2(e, 0)) - high(p - vec2(e, 0)), high(p + vec2(0, e)) - high(p - vec2(0, e))) / (2. * e);

  // Rounded rim.
  vec2 way = vec2(cut(p + vec2(.5, 0)) - cut(p - vec2(.5, 0)), cut(p + vec2(0, .5)) - cut(p - vec2(0, .5)));
  way = normalize(way + 1e-5);
  float rim = smoothstep(-3.6, 0., face);
  slope -= way * rim * rim * 1.8;
  slope *= .8 / (1. + length(slope) * .45);
  vec3 normal = normalize(vec3(-slope, 1.)), sun = normalize(vec3(-.62, -.52, .52));

  // Long shadows behind every curl.
  float shade = 1.;
  for (int k = 1; k <= 6; k++) {
    float far = float(k) * .8;
    shade = min(shade, 1. - .62 * smoothstep(.0, .5, high(p + vec2(-.77, -.64) * far) - height - far * .34));
  }
  float lit = max(dot(normal, sun), 0.) / sun.z * shade;

  float ink = t.w, lichen = (t.z - .5) * 2., stain = cloud(p * vec2(.03, .12) + 5.);
  vec3 c = mix(vec3(.93, .905, .86), vec3(.86, .77, .69), smoothstep(.45, .8, stain));
  c = mix(c, vec3(.80, .81, .82), smoothstep(.55, .2, stain) * .6);
  c = mix(c, mix(vec3(.80, .60, .44), vec3(.15, .12, .11), smoothstep(.2, .6, ink)), smoothstep(.12, .5, ink));
  c = mix(c, vec3(.70, .735, .655) * (.55 + .65 * lichen), smoothstep(.1, .4, lichen));
  c = mix(c, vec3(.84, .77, .60) * (.55 + .65 * -lichen), smoothstep(.1, .4, -lichen));
  vec3 day = c * (vec3(1.05, 1., .92) * lit * .68 + vec3(.21, .235, .28));

  float dust = noise(p * 2.1) * .6 + noise(p * 4.3) * .4;
  vec3 s = mix(vec3(.098, .100, .108), vec3(.038, .039, .045), ink) * (.8 + .4 * dust);
  s = mix(s, vec3(.13, .137, .142), smoothstep(.1, .5, abs(lichen)) * .6);
  float sheen = pow(max(dot(normal, normalize(sun + vec3(0, 0, 1))), 0.), 14.);
  vec3 night = s * (vec3(1.04, 1.03, 1.04) * lit * 1.25 + vec3(.32, .34, .39)) * (.62 + .76 * noise(p * 3.3));
  night += vec3(.055, .078, .125) * sheen * shade * (.2 + dust);

  if (face > 0.) { // the cut side: cork in thin sheets
    float sheet = noise(vec2(p.x * .05, (p.y + way.x * 3.) * 1.7)) * .6 + noise(vec2(p.x * .3, p.y * 3.)) * .4;
    float down = clamp(face / (SIDE * max(way.y, .15)), 0., 1.);
    day = mix(vec3(.66, .50, .37), vec3(.36, .23, .16), sheet) * mix(.92, .42, down);
    night = mix(vec3(.10, .10, .11), vec3(.035), sheet) * mix(1.1, .5, down);
  }
  float cover = clamp(.5 - under * scale, 0., 1.);
  float front = cloud(p * .06) * .65 + noise(p * .35) * .2 + hash(floor(p * scale)) * .15;
  pale = vec4(clamp(day, 0., 1.), cover);
  soot = vec4(clamp(night, 0., 1.), front); // front: how late the soot gets to this place
}`;

/** One frame of the slab: soot has reached the pixels close enough to the finger. */
const WAVE = `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;
uniform vec2 room, spot, finger;
uniform float reach, dark, fade; // dark: 1 when the soot is leaving; fade: plain cross fade, for reduced motion
uniform sampler2D pale, soot, shadow;
void main() {
  vec4 a = texture(pale, at), b = texture(soot, at);
  vec2 p = vec2(at.x, 1. - at.y) * room;
  float s = smoothstep(-5., 5., reach - distance(p, finger) - b.a * 46.);
  s = mix(mix(s, 1. - s, dark), 1. - dark, fade);
  vec3 c = mix(a.rgb, b.rgb, s);
  c *= 1. - texture(shadow, (p - spot) / 200.).a * mix(.42, .6, s);
  color = vec4(c, 1.) * a.a;
}`;

/** Scales, fringe, fur and antennae are all the same small blade, laid flat and able to turn over. */
const BLADE = `#version 300 es
precision highp float;
layout(location = 0) in vec4 place; // x, y, angle, order of turning
layout(location = 1) in vec4 form; // length, width, 1 for a hair, seed
layout(location = 2) in vec4 tint; // tone when pale, tone when dark, warmth, shade
uniform vec2 room, spot;
uniform float turn, dark, fade, scale;
out vec2 uv;
flat out vec4 look; // tone, 1 when black, warmth, shade
flat out vec3 kind; // 1 for a hair, seed, lift
out float px;
void main() {
  float f = clamp((turn * 1.3 - place.w) / .3, 0., 1.);
  float open = abs(cos(f * 3.14159)), lift = sin(f * 3.14159);
  bool turned = (f > .5) != (dark > .5);
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1);
  vec2 along = vec2(cos(place.z), sin(place.z)), across = vec2(-along.y, along.x);
  float pad = .8 / scale;
  float wide = max(form.y, form.z > .5 ? pad : form.y), long_ = form.x * max(open, .16);
  uv = vec2((corner.x * 2. - 1.) * (1. + pad / wide * 2.), mix(-pad / long_, 1. + pad / long_, corner.y));
  vec2 p = place.xy + spot + across * uv.x * wide * .5 + along * uv.y * long_ + vec2(-.25, -.5) * lift * form.x * (1. - form.z);
  float black = mix(turned ? 1. : 0., 1. - dark, fade);
  look = vec4(mix(tint.x, tint.y, black), black, tint.z, tint.w * (1. + dot(along, vec2(-.62, -.52)) * .07));
  kind = vec3(form.z, form.w, lift);
  px = wide * scale;
  gl_Position = vec4(vec2(p.x, room.y - p.y) / room * 2. - 1., 0, 1);
}`;

const VELVET = `#version 300 es
precision highp float;
in vec2 uv;
flat in vec4 look;
flat in vec3 kind;
in float px;
out vec4 color;
void main() {
  float x = abs(uv.x), y = uv.y, tip, cover;
  if (kind.x > .5) { // a hair
    cover = clamp((1. - y * .8 - x) * px * .5 + .5, 0., 1.) * clamp((1. - y) * 8., 0., 1.);
    tip = .75 + .4 * y;
  } else {
    float end = 1. - .30 * x * x * x - .07 * (.5 + .5 * cos(uv.x * 9.4 + kind.y * 6.));
    float belly = .72 + .28 * smoothstep(0., .5, y);
    cover = clamp((belly - x) * px * .5 + .5, 0., 1.) * clamp((end - y) * px * 1.4 + .5, 0., 1.);
    float ridge = 1. + .05 * sin(uv.x * 12.) * smoothstep(4., 8., px);
    tip = mix(.66, 1.07, smoothstep(.38, .8, y)) * (1. - .10 * uv.x) * ridge + .10 * smoothstep(.16, .04, end - y);
  }
  float t = clamp(look.x + (kind.y - .5) * .12, 0., 1.);
  vec3 brown = vec3(.085, .075, .07), grey = vec3(.52, .49, .45), white = vec3(.90, .89, .86);
  vec3 pale = t < .5 ? mix(brown, grey, t * 2.) : mix(grey, white, t * 2. - 1.);
  vec3 dark = mix(vec3(.026, .027, .032), vec3(.27, .285, .32), t);
  vec3 c = mix(pale, dark, look.y) * mix(vec3(1), vec3(1.01, .985, .94), look.z);
  c = c * tip * look.w * (1. + kind.z * .5) + kind.z * mix(vec3(.10, .10, .09), vec3(.09, .11, .145), look.y);
  color = vec4(c, 1.) * cover;
}`;

function chance(n: number) {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
/** From 0 at `a` to 1 at `b`, with soft ends. */
function ramp(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}
/** Smooth noise from 0 to 1. */
function drift(x: number, y: number) {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [ramp(0, 1, x - i), ramp(0, 1, y - j)];
  const corner = (a: number, b: number) => chance(a * 1.37 + b * 57.31);
  return (corner(i, j) * (1 - u) + corner(i + 1, j) * u) * (1 - v) + (corner(i, j + 1) * (1 - u) + corner(i + 1, j + 1) * u) * v;
}

type Point = [number, number];
// Right wings, in wing lengths from the middle of the thorax, y down.
const FRONT: Point[] = [[0.04, -0.13], [0.22, -0.19], [0.5, -0.18], [0.82, -0.09], [1.03, 0.07], [1.02, 0.17], [0.94, 0.33], [0.82, 0.47], [0.67, 0.57], [0.45, 0.46], [0.22, 0.28], [0.04, 0.12]];
const HIND: Point[] = [[0.03, 0.05], [0.3, 0.2], [0.55, 0.42], [0.64, 0.58], [0.58, 0.69], [0.46, 0.76], [0.32, 0.78], [0.17, 0.7], [0.06, 0.56], [0.02, 0.3]];
const ROOT = 0.05; // the rows of scales are arcs around this point, on the x axis

/** A closed smooth line through the points. */
function smooth(points: Point[]) {
  return points.flatMap((b, i) => {
    const [a, c, d] = [points.at(i - 1)!, points[(i + 1) % points.length], points[(i + 2) % points.length]];
    return Array.from({ length: 6 }, (_, k) => {
      const t = k / 6;
      const along = (n: 0 | 1) =>
        0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      return [along(0), along(1)] as Point;
    });
  });
}
const front = smooth(FRONT);
const hind = smooth(HIND);

/** Distances from the root of the wing at which a ray crosses its outline. */
function crossings(line: Point[], angle: number) {
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const found: number[] = [];
  const side = (p: Point) => (p[0] - ROOT) * dy - p[1] * dx;
  let from = line[line.length - 1];
  let a = side(from);
  for (const to of line) {
    const b = side(to);
    if (a > 0 !== b > 0) {
      const t = a / (a - b);
      found.push((from[0] + (to[0] - from[0]) * t - ROOT) * dx + (from[1] + (to[1] - from[1]) * t) * dy);
    }
    from = to;
    a = b;
  }
  return found;
}
/** How far along the ray the margin of the wing lies. The rounding is part of the drawing: it decides where each blade falls. */
function margin(found: number[]) {
  const step = 1.25 / 2 ** 14;
  return ROOT + Math.floor((Math.max(...found) - ROOT) / step) * step;
}

type Blade = { x: number; y: number; angle: number; order: number; length: number; width: number; hair?: boolean; pale: number; dark: number; warm: number; shade: number };

/** The whole moth as blades, twelve numbers each, from the lowest to the highest. It stops after each row, so that the page can breathe. */
function* moth(grain: number) {
  const rows: number[] = [];
  const [cos, sin] = [Math.cos(MOTH.tilt), Math.sin(MOTH.tilt)];
  let seed = 1;
  function add(side: number, b: Blade) {
    const [x, y] = [b.x * MOTH.wing * side, b.y * MOTH.wing];
    const angle = side > 0 ? b.angle : Math.PI - b.angle;
    rows.push(MOTH.x + x * cos - y * sin, MOTH.y + x * sin + y * cos, angle + MOTH.tilt, b.order);
    rows.push(b.length, b.width, b.hair ? 1 : 0, chance(seed++), b.pale, b.dark, b.warm, b.shade);
  }

  function* wing(line: Point[], side: number) {
    const above = line === front;
    const step = grain / MOTH.wing;
    const [first, end] = above ? [-0.75, 1.15] : [0.35, 1.7];
    for (let r = 1.12; r > 0.03; r -= step * 0.62) {
      const turn = (step * 0.78) / r;
      for (let a = first + chance(r * 91 + side) * turn; a < end; a += turn) {
        const n = seed + 0.5;
        const out = r * (1 + 0.02 * Math.sin(a * 9 + side));
        const found = crossings(line, a);
        if (found.filter((at) => at > out).length % 2 === 0) continue; // outside the wing
        const [x, y] = [ROOT + out * Math.cos(a), out * Math.sin(a)];
        const edge = margin(found);
        const far = out / edge;

        // Pattern: dark waved lines across the wing, peppering, pale or dark veins.
        const wave = 0.03 * Math.sin(a * 17 + side) + 0.022 * Math.sin(a * 31) + 0.03 * (drift(x * 9 + side * 5, y * 9) - 0.5);
        const stripe = (at: number, width: number) =>
          ramp(width * 1.7, width * 0.4, Math.abs(far + wave - at)) * ramp(0.2, 0.55, drift(a * 7 + at * 40 + side * 3, at * 9));
        const lines = Math.max(stripe(0.27, 0.02), stripe(0.5, 0.013), stripe(0.69, 0.022), stripe(0.9, 0.012));
        const pepper = ramp(0.66, 0.8, drift(x * 46 + side * 31, y * 46 + 7)) * 0.9;
        const dust = ramp(0.8, 0.92, chance(n)) * 0.7;
        const cloud = drift(x * 6 + side * 11, y * 6 + 3);
        const vein = Math.abs((((a * (above ? 5.2 : 6)) % 1) + 1) % 1 - 0.5) < 0.055 ? 1 : 0;

        const order = clamp(0.06 + 0.9 * far * (0.7 + 0.3 * edge) + 0.1 * (chance(n + 5) - 0.5)); // from the root to the margin
        const aim = a + 0.12 * (chance(n + 9) - 0.5);
        const shade = above ? 1 : 0.62 + 0.38 * ramp(0, 0.16, r - margin(crossings(front, a))); // under the front wing
        const roll = 1 + 0.1 * Math.sin(a * 6 * Math.PI) * far + (side < 0 ? 0.05 : -0.05);
        if (far > 0.955) for (let k = 0; k < 2; k++) {
          add(side, {
            x, y, order, shade, hair: true, angle: aim + (chance(n + k) - 0.5) * 0.3,
            length: grain * (1.5 + 0.7 * chance(n + k + 2)), width: grain * 0.3,
            pale: drift(a * 22, 1) > 0.5 ? 0.85 : 0.2, dark: 0.45, warm: 0.3,
          });
        }
        add(side, {
          x, y, order, angle: aim, length: grain * 1.4, width: grain * (0.86 + 0.2 * chance(n + 7)), warm: cloud, shade: shade * roll,
          pale: clamp(0.98 - 0.14 * cloud - 0.8 * Math.max(lines, pepper, dust * 0.8) - 0.1 * vein),
          dark: clamp(0.42 + 0.2 * cloud - 0.26 * Math.max(lines, pepper * 0.7) + 0.16 * vein + (chance(n + 3) - 0.5) * 0.2),
        });
      }
      yield;
    }
  }
  for (const line of [hind, front]) for (const side of [-1, 1]) yield* wing(line, side);

  // Antennae: fine combs folded back over the front edge.
  for (const side of [-1, 1]) for (let k = 0; k < 46; k++) {
    const t = k / 45;
    const [x, y] = [0.03 + 0.3 * t, -0.2 - 0.13 * Math.sin(t * 2.5) + 0.05 * t];
    const angle = Math.atan2(-0.325 * Math.cos(t * 2.5) + 0.05, 0.3);
    const hair = { x, y, order: 0.05, hair: true, warm: 0.4 };
    add(side, { ...hair, angle, length: 1.3, width: 0.55, pale: 0.3, dark: 0.5, shade: 1 });
    if (k % 2) for (const s of [-1, 1]) {
      const length = 2.2 * Math.sin(Math.PI * Math.min(0.96, t + 0.1));
      add(side, { ...hair, angle: angle + s * 0.95, length, width: 0.3, pale: 0.35, dark: 0.55, shade: 0.9 });
    }
  }

  // The skin, then the fur over it, from the end of the abdomen up to the shoulders.
  for (let k = 0; k < 10; k++) {
    add(1, { x: 0, y: 0.3 - 0.05 * k, angle: Math.PI / 2, order: 0.05, length: 11, width: k < 4 ? 5 : 8, pale: 0.5, dark: 0.4, warm: 0.6, shade: 0.8 });
  }
  for (let k = 0; k < 1100; k++) {
    const y = 0.52 - 0.74 * (k / 1099);
    const abdomen = 0.062 * Math.sqrt(clamp((0.56 - y) / 0.3));
    const thorax = 0.062 + 0.045 * Math.sin(Math.PI * clamp((0.14 - y) / 0.36)) ** 0.8 * (y < -0.12 ? ramp(-0.24, -0.12, y) : 1);
    const girth = y > 0.12 ? abdomen : thorax;
    const x = (chance(k + 0.77) * 2 - 1) * girth;
    const across = Math.abs(x) / Math.max(girth, 0.01);
    const ring = y > 0.14 ? 0.18 * Math.sin(y * 110) : 0;
    const spots = drift(x * 40, y * 30) > 0.62 ? 0.45 : 0;
    add(x < 0 ? -1 : 1, {
      x: Math.abs(x), y, angle: Math.PI / 2 - across * 0.5 + (chance(k + 0.3) - 0.5) * 0.5, order: 0.1 * chance(k),
      length: y > 0.14 ? 3.2 : 4.6, width: 0.75, hair: true, warm: 0.6,
      pale: 0.8 - ring - spots, dark: 0.62 - ring * 0.6, shade: (1.06 - 0.45 * across ** 2) * (x < 0 ? 1.06 : 0.86),
    });
  }
  return new Float32Array(rows);
}

type Work = { grain: number; steps: ReturnType<typeof moth>; blades?: Float32Array };
let latest: Work | undefined;
/** Switches of the same size share one moth, laid a few milliseconds at a time by whichever needs it. */
function share(grain: number) {
  if (latest?.grain !== grain) latest = { grain, steps: moth(grain) };
  return latest;
}

/** Soft shadow of the moth on the bark. */
function silhouette() {
  const sheet = document.createElement("canvas");
  const pen = sheet.getContext("2d")!;
  sheet.width = sheet.height = 256;
  const scale = 256 / SLAB.width;
  // The wings are drawn off the sheet, so that only their shadow lands on it.
  pen.shadowColor = "#000";
  pen.shadowBlur = 5;
  pen.shadowOffsetX = 1002.2;
  pen.shadowOffsetY = 3;
  pen.translate(-1000, 0);
  pen.scale(scale, scale);
  pen.translate(MOTH.x, MOTH.y);
  pen.rotate(MOTH.tilt);
  for (const side of [-1, 1]) for (const line of [front, hind]) {
    pen.beginPath();
    for (const [x, y] of line) pen.lineTo(x * MOTH.wing * side, y * MOTH.wing);
    pen.fill();
  }
  return sheet;
}

function build(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return program;
}

type Wish = { dark: boolean; speed: number; finger: { x: number; y: number; when: number } };

/** Paints the switch and follows `wish`. `show` tells when there is a picture, and when the graphics card takes it away. */
function start(gl: WebGL2RenderingContext, wish: Wish, show: (painted: boolean) => void) {
  const canvas = gl.canvas as HTMLCanvasElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let parallel: { COMPLETION_STATUS_KHR: number } | null;
  let programs: Record<"bark" | "light" | "wave" | "blade", WebGLProgram>;
  let maps: WebGLTexture[] = []; // each stays on its own unit: bark, pale, soot, shadow
  let blades: WebGLVertexArrayObject | null = null;
  let [work, laid]: (Work | undefined)[] = []; // the moth wanted, the moth on the graphics card
  let [task, painted, seen] = [0, false, true];
  // `time` runs from the state in `from` to the other one, and back again if the switch is pressed on the way.
  let [frame, last, time, pace, fade, from] = [0, 0, 0, 0, 0, wish.dark];
  let origin = START;

  function setup() {
    if (gl.isContextLost()) return;
    parallel = gl.getExtension("KHR_parallel_shader_compile");
    programs = { bark: build(gl, SCREEN, BARK), light: build(gl, SCREEN, LIGHT), wave: build(gl, SCREEN, WAVE), blade: build(gl, BLADE, VELVET) };
    maps = [gl.NEAREST, gl.LINEAR, gl.LINEAR, gl.LINEAR].map((filter, i) => {
      const map = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return map;
    });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, silhouette());
    blades = gl.createVertexArray();
    gl.bindVertexArray(blades);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    for (const i of [0, 1, 2]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16);
    }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    laid = undefined;
    canvas.width = 0;
    fit();
  }

  /** Repaints for the size of the canvas. Until the moth of that size is laid, the last one stands in. */
  function fit() {
    if (!canvas.clientWidth || !programs) return;
    const grain = Math.max(1.4, 760 / width());
    if (work?.grain !== grain) work = share(grain);
    if (work !== laid && !task) task = requestAnimationFrame(prepare);
    if (painted) draw();
  }
  function width() {
    return clamp(canvas.clientWidth * 2, 320, 2048);
  }

  /** Lays the moth in slices, and waits for the shaders without holding the page. */
  function prepare() {
    task = 0;
    if (!work || gl.isContextLost()) return;
    const until = performance.now() + 8;
    while (!work.blades && performance.now() < until) work.blades = work.steps.next().value || undefined;
    const compiling = Object.values(programs).some((program) => parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
    if (!work.blades || compiling) {
      task = requestAnimationFrame(prepare);
      return;
    }
    if (Object.values(programs).some((program) => !gl.getProgramParameter(program, gl.LINK_STATUS))) return;
    upload(work.blades);
    laid = work;
    draw();
  }

  /** Four corners each, in one plain list: without a graphics card, instances are drawn one by one. */
  function upload(list: Float32Array) {
    const count = list.length / 12;
    const corners = new Float32Array(count * 48);
    const index = new Uint32Array(count * 6);
    for (let k = 0; k < count; k++) {
      const blade = list.subarray(k * 12, k * 12 + 12);
      for (let c = 0; c < 4; c++) corners.set(blade, (k * 4 + c) * 12);
      index.set([k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3], k * 6);
    }
    gl.bindVertexArray(blades);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  }

  function use(name: keyof typeof programs) {
    const program = programs[name];
    const at = (uniform: string) => gl.getUniformLocation(program, uniform);
    gl.useProgram(program);
    gl.uniform2f(at("room"), ROOM.width, ROOM.height);
    gl.uniform2f(at("spot"), AIR, AIR);
    gl.uniform1f(at("scale"), canvas.width / ROOM.width);
    ["bark", "pale", "soot", "shadow"].forEach((map, unit) => gl.uniform1i(at(map), unit));
    return at;
  }

  /** The bark never moves: it is painted once for each size, clean and under soot. */
  function paint(w: number, h: number) {
    [canvas.width, canvas.height] = [w, h];
    for (const unit of [0, 1, 2]) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
    const target = gl.createFramebuffer();
    const attach = (slot: number, map: WebGLTexture) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + slot, gl.TEXTURE_2D, map, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    attach(0, maps[0]);
    use("bark");
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    attach(0, maps[1]);
    attach(1, maps[2]);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    use("light");
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(target);
    gl.enable(gl.BLEND);
  }

  function draw() {
    if (!laid || !canvas.clientWidth || gl.isContextLost()) return;
    if (!painted) [from, time, pace, fade] = [wish.dark, 0, 0, 0]; // the first picture is already in the right state
    const w = Math.round(width());
    const h = Math.round((w * ROOM.height) / ROOM.width);
    if (canvas.width !== w || canvas.height !== h) paint(w, h);
    gl.clear(gl.COLOR_BUFFER_BIT);
    let at = use("wave");
    gl.bindVertexArray(null);
    gl.uniform2f(at("finger"), origin.x + AIR, origin.y + AIR);
    gl.uniform1f(at("reach"), clamp(time / SOOT) ** 1.25 * 310 - 6);
    gl.uniform1f(at("dark"), +from);
    gl.uniform1f(at("fade"), fade);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    at = use("blade");
    gl.bindVertexArray(blades);
    gl.uniform1f(at("turn"), clamp((time - SOOT - WAIT) / FLIP));
    gl.uniform1f(at("dark"), +from);
    gl.uniform1f(at("fade"), fade);
    gl.drawElements(gl.TRIANGLES, laid.blades!.length / 2, gl.UNSIGNED_INT, 0);
    if (!painted) show((painted = true));
  }

  function tick(now: number) {
    const dt = Math.min(0.05, (now - last) / 1000) * Math.max(0.1, wish.speed);
    const way = wish.dark === from ? -1 : 1;
    [frame, last] = [0, now];
    if (calm.matches) [time, pace, fade] = [0, 0, time ? +(way > 0) : clamp(fade + (way * dt) / 0.2)];
    else {
      pace += (way - pace) * Math.min(1, dt * 14);
      time = clamp(time + pace * dt, 0, TOTAL);
      fade = 0;
    }
    const at = calm.matches ? fade : time / TOTAL;
    const done = way > 0 ? at >= 1 : at <= 0;
    if (done) [from, time, pace, fade] = [wish.dark, 0, 0, 0];
    draw();
    if (!done) wake();
  }
  function wake() {
    if (frame || !seen || !painted) return;
    const now = performance.now();
    if (!time && !fade) origin = now - wish.finger.when < 1500 ? wish.finger : START; // a parent may answer late, but not that late
    if (now - last > 60) last = now - 16;
    frame = requestAnimationFrame(tick);
  }

  function lose(event: Event) {
    event.preventDefault();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(task);
    [frame, task] = [0, 0];
    show((painted = false));
  }
  const size = new ResizeObserver(fit);
  const sight = new IntersectionObserver((entries) => {
    const now = entries[entries.length - 1].isIntersecting;
    // Changed while out of sight: it is found in its new state.
    if (now && !seen && !time && !fade && wish.dark !== from) {
      from = wish.dark;
      draw();
    }
    seen = now;
    if (time || fade || wish.dark !== from) wake();
  });
  canvas.addEventListener("webglcontextlost", lose);
  canvas.addEventListener("webglcontextrestored", setup);
  setup();
  size.observe(canvas.parentElement!); // painting the canvas changes its own box for a moment
  sight.observe(canvas);
  return {
    wake,
    stop() {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(task);
      size.disconnect();
      sight.disconnect();
      canvas.removeEventListener("webglcontextlost", lose);
      canvas.removeEventListener("webglcontextrestored", setup);
      // React may mount the same canvas again: only a canvas that left the page gives its context back.
      setTimeout(() => canvas.isConnected || gl.getExtension("WEBGL_lose_context")?.loseContext());
    },
  };
}

type Props = {
  /** True is dark: sooty bark, black moth. Leave it out and the switch keeps its own state. */
  checked?: boolean;
  defaultChecked?: boolean;
  /** Tells you the new state. The page is yours to change, for instance with
   * `document.documentElement.style.colorScheme = dark ? "dark" : "light"`. */
  onChange?: (checked: boolean) => void;
  label?: string;
  /** Width in px, from 48. */
  size?: number;
  speed?: number;
  disabled?: boolean;
};

export default function Morph({ checked, defaultChecked = false, onChange, label = "Dark mode", size = 272, speed = 1, disabled }: Props) {
  const [own, setOwn] = useState(defaultChecked);
  const [painted, setPainted] = useState(false);
  const dark = checked ?? own;
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof start>>(undefined);
  const wish = useRef<Wish>({ dark, speed, finger: { ...START, when: -Infinity } });
  const asked = useRef<boolean>(undefined); // a second press may come before React has drawn the first

  useEffect(() => {
    const gl = canvas.current!.getContext("webgl2", { antialias: false });
    if (!gl) return;
    engine.current = start(gl, wish.current, setPainted);
    return () => {
      engine.current?.stop();
      setPainted(false);
    };
  }, []);
  useEffect(() => {
    Object.assign(wish.current, { dark, speed });
    engine.current?.wake();
  }, [dark, speed]);

  function press(event: MouseEvent<HTMLButtonElement>) {
    const next = !(asked.current ?? dark);
    const box = event.currentTarget.getBoundingClientRect();
    const byHand = event.detail > 0; // from the keyboard, the soot starts in the middle
    const x = byHand ? ((event.clientX - box.left) / box.width) * SLAB.width : SLAB.width / 2;
    const y = byHand ? ((event.clientY - box.top) / box.width) * SLAB.width : SLAB.height / 2;
    wish.current.finger = { x, y, when: performance.now() };
    if (byHand && event.isTrusted) event.currentTarget.focus({ preventScroll: true }); // Safari does not do it
    asked.current = next;
    queueMicrotask(() => (asked.current = undefined));
    setOwn(next);
    onChange?.(next);
  }

  return (
    <div className="morph">
      <style>{CSS}</style>
      <button
        type="button"
        role="switch"
        className="morph-switch"
        aria-checked={dark}
        aria-label={label}
        disabled={disabled}
        style={{ width: size }}
        onClick={press}
        onKeyDown={(event) => event.repeat && event.key === "Enter" && event.preventDefault()}
      >
        <canvas ref={canvas} aria-hidden="true" className="morph-canvas" style={{ visibility: painted ? "inherit" : "hidden" }} />
        {!painted && <Plain dark={dark} />}
      </button>
    </div>
  );
}

/** Stands in until the canvas is painted, and for good where WebGL2 is missing. */
function Plain({ dark }: { dark: boolean }) {
  const { width, height, round, side } = SLAB;
  const wings = [HIND, FRONT].map((line) => `M${line.map(([x, y]) => `${x * MOTH.wing} ${y * MOTH.wing}`).join("L")}Z`).join("");
  const [bark, edge, moth] = dark ? ["#242529", "#0d0d0e", "#33353b"] : ["#b9b2a5", "#6b4f3a", "#c9c5bc"];
  return (
    <svg className="morph-plain" viewBox={`0 0 ${width} ${height + side}`} aria-hidden="true">
      <rect width={width} height={height} rx={round} y={side} fill={edge} />
      <rect width={width} height={height} rx={round} fill={bark} />
      <g transform={`translate(${MOTH.x} ${MOTH.y}) rotate(${(MOTH.tilt * 180) / Math.PI})`} fill={moth}>
        <path d={wings} />
        <path d={wings} transform="scale(-1 1)" />
        <ellipse cy={12} rx={6} ry={27} />
      </g>
    </svg>
  );
}

const CSS = `
.morph{display:grid;grid-template:100%/100%;place-items:center;width:100%;height:100%}
.morph .morph-switch{appearance:none;box-sizing:border-box;position:relative;margin:0;padding:0;border:0;min-width:0;min-height:0;max-width:calc(100% - 24px);height:auto;aspect-ratio:${SLAB.width}/${SLAB.height + SLAB.side};border-radius:${(SLAB.round / SLAB.width) * 100}% / ${(SLAB.round / (SLAB.height + SLAB.side)) * 100}%;container-type:inline-size;isolation:isolate;background:none;box-shadow:none;cursor:pointer;touch-action:manipulation;transition:none;-webkit-tap-highlight-color:transparent}
.morph .morph-switch::before,.morph .morph-switch::after{content:"";position:absolute;z-index:-1;inset:3cqw 1.5cqw 2cqw;border-radius:20cqw;background:#000;transition:none}
.morph .morph-switch::before{filter:drop-shadow(0 8cqw 5cqw light-dark(#0003,#0009))}
.morph .morph-switch::after{filter:drop-shadow(0 3.5cqw 1.25cqw light-dark(#0005,#000a))}
.morph .morph-switch:disabled{opacity:.5;cursor:default}
.morph .morph-switch:focus{outline:none}
.morph .morph-switch:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:4px}
.morph .morph-canvas,.morph .morph-plain{position:absolute;display:block;margin:0;border:0;max-width:none;height:auto;pointer-events:none;transition:transform .16s cubic-bezier(.22,1,.36,1)}
.morph .morph-canvas{left:${(-AIR / SLAB.width) * 100}%;top:${(-AIR / SLAB.width) * 100}cqw;width:${(ROOM.width / SLAB.width) * 100}%}
.morph .morph-plain{inset:0;width:100%}
.morph .morph-switch:enabled:active>*{transform:translateY(2px);transition-duration:.06s}
`;
