import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

export const meta = {
  title: "Culture",
  gesture: "press",
  keys: { ArrowRight: "next figure", ArrowLeft: "previous figure" },
  tags: ["epithelium", "cell-migration", "number", "stats"],
  caption:
    "A key figure grown as a sheet of cells that divide to fill it, then crawl together when the number changes.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "light",
  duration: 11000,
};
export const scene = { width: 360, height: 210 };
export const demo = [
  ["wait", 1500],
  ["move", 0.86, 0.3, 500],
  ["move", 0.2, 0.52, 1700],
  ["wait", 500],
  ["down"],
  ["wait", 90],
  ["up"],
  ["move", 0.5, 0.96, 500],
  ["wait", 1900],
  ["move", 0.5, 0.5, 450],
  ["down"],
  ["wait", 90],
  ["up"],
  ["move", 0.5, 0.96, 500],
  ["wait", 2400],
];
export const params = {
  value: { value: 128, min: 10, max: 999, step: 1 },
  tint: { color: "#c23a58" },
  cells: { value: 220, min: 120, max: 400, step: 10 },
  speed: { value: 1, min: 0.4, max: 2, step: 0.1 },
};

const SHAPE = 0.42; // height of the figure for a width of 1
const MARGIN = 14; // px around the figure, room for the cells on their way
const FINE = 2; // samples of the mould for one px, and pixels of the canvas
const DEEP = 16; // px from the edge beyond which the mould is no longer measured
const NEAR = 18; // neighbors a cell is cut against
const CORNERS = 12; // of the ground drawn for a cell, at most
const ROW = (NEAR + 2) * 4 + CORNERS * 2; // numbers sent for a cell
const HAND = 25; // px, how far the pointer pushes
const FLOW = 50; // px per second, how fast the old outline becomes the new one
const CAUGHT = 12; // px the outline has to move before it may turn to yet another figure

type Spot = { x: number; y: number };
type Cell = Spot & {
  vx: number;
  vy: number;
  to: Spot;
  wait: number;
  /** How far it spreads when nothing stops it. */
  reach: number;
  /** 0 in the sheet, 1 once it has been squeezed out. */
  out: number;
  leaving: boolean;
  /** Its own radius while it crosses open ground, below 0 inside the figure. */
  body: number;
  seed: number;
};
type Birth = { to: Spot; parent: Cell | Birth; at: number; cell?: Cell };
type Root = { spot: Spot; parent: Cell | Birth; at: number };
type Mould = { depth: Float32Array; w: number; h: number; ink: number; plain: { x: number; y: number; "font-size": number }; columns: [number, number][] };

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Squared distance to the nearest zero, along one line of the grid (Felzenszwalb and Huttenlocher). */
function sweep(grid: Float64Array, start: number, stride: number, n: number, line: Float64Array, at: Int32Array, cut: Float64Array) {
  for (let q = 0; q < n; q++) line[q] = grid[start + q * stride];
  let k = 0;
  at[0] = 0;
  cut[0] = -Infinity;
  cut[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s: number;
    do {
      const r = at[k];
      s = (line[q] - line[r] + q * q - r * r) / (2 * (q - r));
    } while (s <= cut[k] && --k > -1);
    at[++k] = q;
    cut[k] = s;
    cut[k + 1] = Infinity;
  }
  for (let q = 0, j = 0; q < n; q++) {
    while (cut[j + 1] < q) j++;
    grid[start + q * stride] = line[at[j]] + (q - at[j]) ** 2;
  }
}

/** The figure as a mould: for each sample, the distance to the edge of the digits, negative inside. */
function castMould(text: string, face: (size: number) => string, width: number): Mould {
  const w = Math.round((width + 2 * MARGIN) * FINE);
  const h = Math.round((width * SHAPE + 2 * MARGIN) * FINE);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.font = face(100);
  const box = pen.measureText(text);
  const inkWidth = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const zero = pen.measureText("0").actualBoundingBoxAscent;
  // In some fonts the 6 and the 8 stand well above the 0.
  const tall = box.actualBoundingBoxAscent > zero * 1.05 ? box.actualBoundingBoxAscent : zero;
  // A comma or a script that hangs below the line needs room there. The slight overshoot of a round digit does not.
  const drop = box.actualBoundingBoxDescent > tall * 0.05 ? box.actualBoundingBoxDescent : 0;
  const size = 100 * FINE * Math.min(width / inkWidth, (width * SHAPE) / (tall + drop));
  pen.font = face(size);
  const left = (w - (inkWidth * size) / 100) / 2 + (box.actualBoundingBoxLeft * size) / 100;
  const foot = drop ? h - MARGIN * FINE - (drop * size) / 100 : h;
  const baseline = Math.min(foot, (h + (tall * size) / 100) / 2);
  pen.fillText(text, left, baseline);
  const ends = [...text].map((_, i, all) => (left + pen.measureText(all.slice(0, i + 1).join("")).width) / FINE);
  const columns = ends.map((end, i): [number, number] => [i ? ends[i - 1] : left / FINE, end]);

  const pixels = pen.getImageData(0, 0, w, h).data;
  const outside = new Float64Array(w * h).fill(1e12);
  const inside = new Float64Array(w * h);
  let ink = 0;
  for (let i = 0; i < w * h; i++) {
    const a = pixels[i * 4 + 3] / 255;
    ink += a;
    if (!a) continue;
    outside[i] = a === 1 ? 0 : Math.max(0, 0.5 - a) ** 2;
    inside[i] = a === 1 ? 1e12 : Math.max(0, a - 0.5) ** 2;
  }
  const n = Math.max(w, h) + 1;
  const [line, at, cut] = [new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  for (const grid of [outside, inside]) {
    for (let x = 0; x < w; x++) sweep(grid, x, w, h, line, at, cut);
    for (let y = 0; y < h; y++) sweep(grid, y * w, 1, w, line, at, cut);
  }
  const depth = new Float32Array(w * h);
  for (let i = 0; i < depth.length; i++) depth[i] = clamp((Math.sqrt(outside[i]) - Math.sqrt(inside[i])) / FINE, -DEEP, DEEP);
  return { depth, w, h, ink: ink / FINE ** 2, plain: { x: left / FINE - MARGIN, y: baseline / FINE - MARGIN, "font-size": size / FINE }, columns };
}
const depthAt = ({ depth, w, h }: Mould, x: number, y: number) =>
  depth[clamp(Math.round(y * FINE), 0, h - 1) * w + clamp(Math.round(x * FINE), 0, w - 1)];

/** Spreads the wanted number of cells evenly in the mould, starting from those that already live there. */
function settle(mould: Mould, count: number, gap: number, living: Spot[], random: () => number) {
  const ground: Spot[] = [];
  const step = Math.max(2, Math.round(gap * FINE * 0.32));
  const [across, down] = [Math.floor(mould.w / step), Math.floor(mould.h / step)];
  const index = new Int32Array(across * down).fill(-1); // where each square of the mould is in the ground
  for (let i = 0; i < index.length; i++) {
    const [x, y] = [(i % across) * step + (step >> 1), Math.floor(i / across) * step + (step >> 1)];
    if (mould.depth[y * mould.w + x] < 0) index[i] = ground.push({ x: x / FINE, y: y / FINE }) - 1;
  }
  count = Math.min(count, ground.length >> 2); // a tiny figure has no room for more
  const spots: Spot[] = [];
  const free = (p: Spot, room: number) => {
    for (const s of spots) if ((s.x - p.x) ** 2 + (s.y - p.y) ** 2 <= room * room) return false;
    return true;
  };
  for (const p of living)
    if (spots.length < count && depthAt(mould, p.x, p.y) < 0 && free(p, gap * 0.6)) spots.push({ x: p.x, y: p.y });
  for (let room = gap * 0.85, tries = 0; spots.length < count && ground.length; tries++) {
    const p = ground[Math.floor(random() * ground.length)];
    if (free(p, room)) spots.push({ x: p.x, y: p.y });
    if (tries % 200 === 199) room *= 0.85;
  }
  // Each spot goes to the middle of the ground that is nearest to it, six times (Lloyd).
  const reach = 2 * gap;
  for (let round = 0; round < 6; round++) {
    const least = new Float64Array(ground.length).fill(reach * reach);
    const owner = new Int32Array(ground.length).fill(-1);
    spots.forEach(({ x, y }, i) => {
      const [left, right, top, bottom] = [x - reach, x + reach, y - reach, y + reach].map((v) => Math.round((v * FINE) / step));
      for (let row = Math.max(0, top); row <= Math.min(down - 1, bottom); row++)
        for (let column = Math.max(0, left); column <= Math.min(across - 1, right); column++) {
          const g = index[row * across + column];
          if (g < 0) continue;
          const d = (x - ground[g].x) ** 2 + (y - ground[g].y) ** 2;
          if (d < least[g]) (least[g] = d), (owner[g] = i);
        }
    });
    const sums = spots.map(() => [0, 0, 0]);
    ground.forEach(({ x, y }, g) => {
      const sum = sums[owner[g]];
      if (sum) (sum[0] += x), (sum[1] += y), sum[2]++;
    });
    spots.forEach((s, i) => {
      const [x, y, n] = sums[i];
      if (n) (s.x = x / n), (s.y = y / n);
    });
  }
  return spots;
}

const VERTEX = `#version 300 es
precision highp sampler2D;
uniform sampler2D near; // one row per cell: itself in two texels, its neighbors, then the corners of its ground
uniform vec2 box;
out vec2 p;
flat out vec4 c;
flat out vec2 t;
flat out int row;
void main() {
  row = gl_InstanceID;
  vec4 cell = texelFetch(near, ivec2(0, row), 0); // x, y, reach, how much it has been squeezed out
  vec2 trait = texelFetch(near, ivec2(1, row), 0).xy; // seed, body
  vec4 corners = texelFetch(near, ivec2(${NEAR + 2} + gl_VertexID / 2, row), 0);
  p = gl_VertexID % 2 == 0 ? corners.xy : corners.zw;
  c = cell; t = trait;
  gl_Position = vec4(((cell.xy + p) / box * 2. - 1.) * vec2(1, -1), 0, 1);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D near;
uniform sampler2D mould; // distance to the edge of the old figure, and of the new one
uniform vec2 box;
uniform float gap, flow;
const float density = ${FINE}.;
uniform vec3 pale, tint, deep;
in vec2 p;
flat in vec4 c;
flat in vec2 t;
flat in int row;
out vec4 color;
float hash(vec2 q) { q = fract(q * vec2(.1031, .1030)); q += dot(q, q.yx + 33.33); return fract((q.x + q.y) * q.x); }
float noise(vec2 q) {
  vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1)), f.x), f.y);
}
float both(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
void main() {
  float far = length(p);
  float weight = -c.w * gap * gap * 1.4;
  float sheet = far - t.y;
  gl_FragDepth = clamp((dot(p, p) - weight) / (gap * gap * 12.), 0., 1.);
  float wall = gap;
  for (int k = 0; k < ${NEAR}; k++) {
    vec4 n = texelFetch(near, ivec2(k + 2, row), 0);
    float l = max(length(n.xy), .001);
    float side = (l * l - 2. * dot(p, n.xy) + weight + n.z * gap * gap * 1.4) / (2. * l);
    if (side * density < -1.) discard; // this ground belongs to a neighbor
    sheet = both(sheet, distance(p, n.xy) - n.w, gap * .9); // cells that travel together keep one outline
    side += gap * (1. - smoothstep(.12, .5, l / gap)) * step(c.w + n.z, 0.); // two daughters share one skin until they part
    wall = both(wall, side, gap * .13);
  }
  vec2 edge = texture(mould, (c.xy + p) / box).rg;
  float outline = edge.r + clamp(edge.g - edge.r, -flow, flow);
  float shell = both(-both(c.z - far, -outline, 3.), sheet, gap * .5);
  float cover = clamp(.5 - shell * density, 0., 1.);
  if (cover == 0.) discard;
  float a = t.x * 6.283;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * (p + gap * .09 * vec2(cos(a * 7.), sin(a * 5.)));
  float grain = noise((p + t.x * 91.) * 1.9) * .6 + noise((p - t.x * 57.) * .8) * .4 - .5;
  float nucleus = 1. - smoothstep(.55, 1.15, length(q / vec2(.27, .2) / gap) + grain * .5);
  float tone = fract(t.x * 17.3) - .5;
  float stain = noise((c.xy + 40.) * .022) - .5;
  float line = 1. - smoothstep(.3, .3 + 1.1 / density, wall);
  float rim = exp(-max(wall, 0.) / (gap * .13));
  float v = .4 + tone * .66 + stain * 1.25 + grain * .42 - rim * .3;
  vec3 body = mix(tint, deep, clamp(v, 0., 1.));
  body = mix(body, pale, clamp(-v * .9, 0., .55));
  body = mix(body, deep * .8, nucleus * .42);
  vec3 skin = mix(body, pale, line * .82);
  color = vec4(skin, 1) * cover;
}`;

type Settings = { cells: number; speed: number };

/** The graphics card: the figure and the cells go in as two textures, the sheet comes out. */
function press(gl: WebGL2RenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  /** A texture on a unit of its own, where it stays. */
  const texture = (unit: number, filter: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    for (const way of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, way, filter);
  };
  texture(0, gl.LINEAR); // the mould
  texture(1, gl.NEAREST); // the cells
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const places: Record<string, WebGLUniformLocation | null> = {};
  const at = (name: string) => (places[name] ??= gl.getUniformLocation(program, name));
  let compiled = !parallel;
  return {
    /** Asks whether the shaders are ready instead of waiting for them, which would freeze the page. */
    ready: () => (compiled ||= gl.getProgramParameter(program, parallel!.COMPLETION_STATUS_KHR)),
    cast(pairs: Float32Array, w: number, h: number) {
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.FLOAT, pairs);
    },
    draw(rows: Float32Array, box: number[], gap: number, flow: number, dyes: Record<string, number[]>) {
      gl.useProgram(program);
      gl.enable(gl.DEPTH_TEST);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const count = rows.length / ROW;
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, ROW / 4, count, 0, gl.RGBA, gl.FLOAT, rows);
      gl.uniform1i(at("near"), 1);
      gl.uniform2fv(at("box"), box);
      gl.uniform1f(at("gap"), gap);
      gl.uniform1f(at("flow"), flow);
      for (const [name, dye] of Object.entries(dyes)) gl.uniform3fv(at(name), dye);
      gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, CORNERS, count);
    },
  };
}

function grow(host: HTMLElement, settings: { current: Settings }) {
  const canvas = host.querySelector("canvas")!;
  const gl = canvas.getContext("webgl2", { antialias: false });
  let card = gl && press(gl);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let random = dice(11);
  const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  let cells: Cell[] = [];
  let births: Birth[] = [];
  let mould: Mould | null = null;
  let pairs = new Float32Array(0); // for each sample of the mould, the old distance and the new one
  let flow = 2 * DEEP; // px the outline has moved from the old figure to the new one
  let near: { cell: Cell; d: number }[][] = [];
  let hand = { x: 0, y: 0, force: 0 };
  let dyes: Record<string, number[]> = {};
  let text = "";
  let width = 0;
  let gap = 10;
  let clock = 0;
  let hold = 0; // s before the old outline starts to give way
  let raf = 0;
  let last = 0;
  let seen = false;
  let gone = false;
  let castAt = 0; // the width the mould was cast for
  let still = false; // the cells take their places without moving
  let stale = false; // the text, the font or the width has changed since then
  let fresh = false; // the cells have yet to find their places in the mould
  let sent = false; // the graphics card has the present mould

  /** The font as the page resolves it, since a canvas cannot read a CSS variable. */
  const face = (size: number) => {
    const { fontWeight, fontFamily } = getComputedStyle(host.querySelector("svg")!);
    return `${fontWeight} ${size}px ${fontFamily}`;
  };
  const newborn = (from: Spot, to: Spot, reach: number): Cell => ({ x: from.x, y: from.y, vx: 0, vy: 0, to, wait: 0, reach, out: 0, leaving: false, body: -gap * 0.4, seed: random() });

  /** Every empty spot is filled by a division of the nearest cell, once that one is there. */
  function plan(spots: Spot[], roots: Root[]) {
    const best = spots.map((to): Birth => ({ to, parent: roots[0]?.parent, at: Infinity }));
    const waiting = new Set(best);
    const spread = (spot: Spot, parent: Cell | Birth, since: number) => {
      for (const b of waiting) {
        const when = since + 0.085 * Math.min(3, Math.hypot(b.to.x - spot.x, b.to.y - spot.y) / gap) ** 2.5 * (0.7 + 0.6 * ((b.to.x * 7.13 + b.to.y * 3.7) % 1));
        if (when < b.at) (b.at = when), (b.parent = parent);
      }
    };
    for (const r of roots) spread(r.spot, r.parent, r.at);
    while (waiting.size) {
      let next: Birth | null = null;
      for (const b of waiting) if (!next || b.at < next.at) next = b;
      waiting.delete(next!);
      births.push(next!);
      spread(next!.to, next!, next!.at);
    }
  }
  /** Two founders per digit, as far apart as the digit allows. */
  function sow(spots: Spot[]) {
    const roots: Root[] = [];
    const digits = mould!.columns.map(([a, b]) => spots.filter((s) => s.x >= a && s.x < b)).filter((d) => d.length);
    for (const digit of digits.length ? digits : [spots]) {
      const first = digit[Math.floor(random() * digit.length)];
      const away = (s: Spot) => Math.hypot(s.x - first.x, s.y - first.y);
      const second = digit.reduce((m, s) => (away(s) > away(m) ? s : m));
      for (const spot of new Set([first, second])) {
        const cell = newborn(spot, spot, gap * 0.5);
        cells.push(cell);
        roots.push({ spot, parent: cell, at: clock + random() * 0.1 });
      }
    }
    const taken = new Set(roots.map((r) => r.spot));
    plan(spots.filter((s) => !taken.has(s)), roots);
  }
  /** Shares the new spots out so that the whole sheet moves as little as it can. */
  function migrate(spots: Spot[]) {
    const crowd = cells.filter((c) => !c.leaving);
    const cost = (c: Spot, s: Spot) => (c.x - s.x) ** 2 + (c.y - s.y) ** 2;
    const goal = new Map<Cell, Spot>();
    const taken = new Set<Spot>();
    for (const range of [5 * gap, Infinity]) {
      const pairs: { c: Cell; s: Spot; d: number }[] = [];
      const left = spots.filter((s) => !taken.has(s));
      for (const c of crowd) {
        if (goal.has(c)) continue;
        for (const s of left) {
          const d = cost(c, s);
          if (d < range * range) pairs.push({ c, s, d });
        }
      }
      for (const { c, s } of pairs.sort((a, b) => a.d - b.d)) {
        if (goal.has(c) || taken.has(s)) continue;
        goal.set(c, s);
        taken.add(s);
      }
    }
    // Two cells whose paths would be shorter the other way round trade places.
    const moving = [...goal.keys()];
    const to = [...goal.values()];
    for (let round = 0; round < 6; round++)
      for (let i = 0; i < moving.length; i++)
        for (let j = 0; j < i; j++) {
          const p = to[i];
          const q = to[j];
          if (cost(moving[i], q) + cost(moving[j], p) < cost(moving[i], p) + cost(moving[j], q) - 0.01) (to[i] = q), (to[j] = p);
        }
    const longest = Math.max(1, ...moving.map((c, i) => Math.sqrt(cost(c, to[i]))));
    moving.forEach((c, i) => {
      c.to = to[i];
      c.wait = (0.14 * Math.sqrt(cost(c, c.to))) / longest + 0.1 * c.seed;
    });
    for (const c of crowd) {
      if (goal.has(c)) continue;
      c.leaving = true;
      c.to = spots.reduce((m, s) => (cost(c, s) < cost(c, m) ? s : m));
    }
    plan(spots.filter((s) => !taken.has(s)), moving.map((c) => ({ spot: c.to, parent: c, at: clock + 0.25 })));
  }
  /** Asks for a new mould, once the font is there. A font that fails gives way to the next one in the list. */
  function set(next: string) {
    text = next;
    const ask = () => {
      stale = fresh = true;
      wake();
    };
    document.fonts.load(face(40), text).then(ask, ask);
  }
  function cast() {
    const old = pairs;
    // Another width, or less motion wanted: the new figure is there at once.
    still = calm.matches || (castAt !== width && cells.length > 0);
    const jump = still || !cells.length;
    [stale, castAt] = [false, width];
    mould = castMould(text, face, width);
    for (const [name, v] of Object.entries(mould.plain)) host.querySelector("text")!.setAttribute(name, `${v}`);
    pairs = new Float32Array(2 * mould.depth.length);
    for (let i = 0; i < pairs.length; i += 2) {
      pairs[i + 1] = mould.depth[i / 2];
      pairs[i] = jump ? pairs[i + 1] : old[i] + clamp(old[i + 1] - old[i], -flow, flow);
    }
    flow = jump ? 2 * DEEP : 0;
    hold = jump ? 0 : 0.12;
    sent = false;
  }
  /** Finds the cells their new places. Kept apart from the casting, so that neither holds a frame back. */
  function seat(mould: Mould) {
    const { cells: count } = settings.current;
    if (still) (cells = []), (random = dice(11));
    // A long figure is smaller: its cells shrink too, so that a stroke still holds a few of them.
    const full = width * width * SHAPE * 0.5;
    const each = (full / Math.max(1, count)) * Math.min(1, mould.ink / full) ** 0.6;
    gap = Math.sqrt(each / 0.866);
    const spots = settle(mould, Math.max(1, Math.round(mould.ink / each)), gap, cells, random);
    [fresh, births] = [false, []];
    if (still || !spots.length) {
      cells = spots.map((s) => newborn(s, s, gap * 1.7));
      for (let k = 0; k < 30; k++) live(0.034); // the last jostling, out of sight
    } else if (!cells.length) sow(spots);
    else migrate(spots);
  }
  /** The closest neighbors of each cell. One that is being squeezed out counts as further away. */
  function meet() {
    near = cells.map((c) => {
      const list: { cell: Cell; d: number }[] = [];
      for (const o of cells) {
        const d = (o.x - c.x) ** 2 + (o.y - c.y) ** 2 + o.out * gap * gap * 1.4;
        if (o === c || d > gap * gap * 14 || (list.length === NEAR && d >= list[NEAR - 1].d)) continue;
        let k = Math.min(list.length, NEAR - 1);
        for (; k > 0 && list[k - 1].d > d; k--) list[k] = list[k - 1];
        list[k] = { cell: o, d };
      }
      return list;
    });
  }
  /** One step of the sheet. Says whether anything still moves. */
  function live(dt: number) {
    clock += dt;
    hand.force = hand.force < 0.01 ? 0 : hand.force * Math.exp(-2.6 * dt);
    let busy = births.length > 0 || hand.force > 0;
    births = births.filter((b) => {
      if (b.at > clock) return true;
      const parent = "at" in b.parent ? b.parent.cell! : b.parent;
      const l = Math.hypot(b.to.x - parent.x, b.to.y - parent.y) || 1;
      b.cell = newborn({ x: parent.x + (b.to.x - parent.x) / l, y: parent.y + (b.to.y - parent.y) / l }, b.to, gap * 0.6);
      cells.push(b.cell);
      return false;
    });
    cells = cells.filter((c) => c.out < 1);
    meet();
    const ease = 1 - Math.exp(-14 * dt);
    cells.forEach((c, i) => {
      let [dx, dy] = [c.to.x - c.x, c.to.y - c.y];
      let pushed = 0;
      if (hand.force) {
        const l = Math.hypot(c.to.x - hand.x, c.to.y - hand.y) || 1;
        pushed = clamp(1 - l / HAND) * hand.force;
        dx += ((c.to.x - hand.x) / l) * pushed * HAND * 0.5;
        dy += ((c.to.y - hand.y) / l) * pushed * HAND * 0.5;
      }
      const d = Math.hypot(dx, dy) || 1e-6;
      const pace = c.wait > 0 || c.out ? 0 : Math.min(7 * d, 50 + 1.5 * d) / d;
      c.wait -= dt;
      let [ax, ay] = [dx * pace, dy * pace];
      for (const { cell: o, d } of near[i]) {
        const l = Math.sqrt(d) || 0.1;
        const tight = gap * 0.8 - l;
        if (tight <= 0) break;
        const push = (tight / l) * 5 * (1 - o.out);
        ax += (c.x - o.x) * push;
        ay += (c.y - o.y) * push;
      }
      c.vx += (ax - c.vx) * ease;
      c.vy += (ay - c.vy) * ease;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      if (c.leaving && (c.out || Math.hypot(c.to.x - c.x, c.to.y - c.y) < gap * 1.2)) c.out += dt * 3;
      const spread = gap * (pushed > 0.05 || d > gap ? 0.72 : 1.7);
      const crossing = !c.leaving || c.out === 0 ? smooth(0.4, 1.2, Math.hypot(c.to.x - c.x, c.to.y - c.y) / gap) : 0;
      c.body += (gap * (crossing * 1.05 - 0.4) - c.body) * (1 - Math.exp(-18 * dt));
      c.reach += (spread - c.reach) * (1 - Math.exp(-(spread > c.reach ? 4 : 12) * dt));
      busy ||= c.leaving || c.body > 0 || c.wait > 0 || Math.hypot(c.vx, c.vy) > 0.6 || Math.abs(spread - c.reach) > 0.05;
    });
    if (!fresh || stale) hold -= dt;
    if (hold <= 0) flow = Math.min(2 * DEEP, flow + FLOW * dt);
    return busy || fresh || hold > 0 || flow < 2 * DEEP;
  }
  function dye() {
    const { color, outlineColor, borderTopColor } = getComputedStyle(canvas);
    for (const [name, value] of Object.entries({ pale: color, tint: outlineColor, deep: borderTopColor })) {
      probe.fillStyle = value;
      probe.fillRect(0, 0, 1, 1);
      dyes[name] = [...probe.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v / 255);
    }
    wake();
  }
  /** The ground a cell can hold: a square cut halfway to each neighbor, plus a pixel. Shading the square alone costs twice as much. */
  function plot(c: Cell, others: { cell: Cell }[]) {
    const r = Math.max(c.reach, c.body) + 2;
    let ground: Spot[] = [{ x: -r, y: -r }, { x: r, y: -r }, { x: r, y: r }, { x: -r, y: r }];
    for (const { cell: o } of others) {
      const [x, y] = [o.x - c.x, o.y - c.y];
      const most = (x * x + y * y + (o.out - c.out) * gap * gap * 1.4) / 2 + Math.hypot(x, y);
      const kept = ground.flatMap((p, i) => {
        const q = ground[(i + 1) % ground.length];
        const [a, b] = [most - p.x * x - p.y * y, most - q.x * x - q.y * y];
        const cut = { x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) };
        return a >= 0 ? (b >= 0 ? [p] : [p, cut]) : b >= 0 ? [cut] : [];
      });
      if (kept.length <= CORNERS) ground = kept;
    }
    return Array.from({ length: CORNERS }, (_, i) => ground[Math.min(i, ground.length - 1)] ?? { x: 0, y: 0 });
  }
  function draw() {
    if (!mould || !card) return;
    if (canvas.width !== mould.w) [canvas.width, canvas.height] = [mould.w, mould.h];
    if (!sent) card.cast(pairs, mould.w, mould.h);
    sent = true;
    const rows = new Float32Array(cells.length * ROW).fill(1e4);
    cells.forEach((c, i) => {
      rows.set([c.x, c.y, c.reach, c.out, c.seed, c.body], i * ROW);
      near[i].forEach(({ cell: o }, k) => rows.set([o.x - c.x, o.y - c.y, o.out, o.body], i * ROW + (k + 2) * 4));
      rows.set(plot(c, near[i]).flatMap((p) => [p.x, p.y]), i * ROW + (NEAR + 2) * 4);
    });
    card.draw(rows, [mould.w / FINE, mould.h / FINE], gap, flow, dyes);
  }
  function frame(now: number) {
    raf = 0;
    const dt = clamp((now - last) / 1000, 0.001, 0.034) * settings.current.speed;
    last = now;
    // While the outline is still far from a figure, the next one waits: only the latest is ever cast.
    if (stale && (flow > CAUGHT || castAt !== width || !card)) cast();
    else if (mould && fresh && !stale) seat(mould);
    if (!mould || !card) return;
    if (!card.ready()) return wake();
    const busy = live(dt);
    draw();
    if (busy) wake();
  }
  function wake() {
    if (raf || !seen || !width || gone) return;
    if (performance.now() - last > 100) last = performance.now() - 16;
    raf = requestAnimationFrame(frame);
  }
  const sight = new IntersectionObserver((entries) => {
    seen = entries.at(-1)!.isIntersecting;
    wake();
  });
  const resize = new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (!next || next === width) return;
    width = next;
    set(text);
  });
  resize.observe(host);
  sight.observe(host);
  const mounted = new AbortController();
  const on = (type: string, run: (e: Event) => void) => canvas.addEventListener(type, run, { signal: mounted.signal });
  on("transitionend", dye); // light and dark
  on("webglcontextlost", (e) => {
    e.preventDefault();
    card = null;
    host.toggleAttribute("data-flat", true);
  });
  on("webglcontextrestored", () => {
    card = press(gl!);
    sent = false;
    host.toggleAttribute("data-flat", false);
    wake();
  });
  host.toggleAttribute("data-flat", !card);
  dye();
  return {
    set,
    /** The push grows with the way the pointer makes, and fades as soon as it rests. */
    touch({ x, y }: Spot) {
      const way = Math.hypot(x - hand.x, y - hand.y);
      hand = { x, y, force: calm.matches ? 0 : Math.min(1, hand.force + way / 40) };
      wake();
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(raf);
      sight.disconnect();
      resize.disconnect();
      mounted.abort();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => canvas.isConnected || gl?.getExtension("WEBGL_lose_context")?.loseContext());
    },
  };
}

type Props = {
  value?: number;
  /** Other values of the same figure. A click or the arrow keys move through them. Leave it empty for a plain figure. */
  others?: number[];
  format?: (value: number) => string;
  suffix?: string;
  /** What the figure counts, in small under it. */
  label?: string;
  tint?: string;
  /** About how many cells fill three digits. */
  cells?: number;
  speed?: number;
  /** Widest the figure gets, in px. */
  width?: number;
  font?: string;
  weight?: number;
  onChange?: (value: number) => void;
};

export default function Culture({
  value = 128,
  others = [356],
  format = (v) => v.toLocaleString("en-US"),
  suffix = "",
  label = "Patients enrolled",
  tint = "#c23a58",
  cells = 220,
  speed = 1,
  width = 300,
  font = 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif',
  weight = 700,
  onChange,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const sheet = useRef<ReturnType<typeof grow>>(null);
  const settings = useRef({ cells, speed });
  settings.current = { cells, speed };
  const [start, setStart] = useState(value);
  const [step, setStep] = useState(0);
  const [news, setNews] = useState("");
  const values = [start, ...others];
  const shown = values[step % values.length];
  const text = format(shown) + suffix;
  const told = `${text} ${label}`.trim();
  const heard = useRef(told);
  // The parent may send back what onChange gave it: only a value that is not on show starts over.
  useEffect(() => {
    if (value === shown) return;
    setStart(value);
    setStep(0);
  }, [value]);

  // A figure that keeps changing is read aloud only once it rests.
  useEffect(() => {
    if (told === heard.current) return;
    const rest = setTimeout(() => setNews((heard.current = told)), 700);
    return () => clearTimeout(rest);
  }, [told]);

  useEffect(() => {
    const made = (sheet.current = grow(host.current!, settings));
    return () => made.dispose();
  }, []);
  useEffect(() => sheet.current?.set(text), [text, cells, font, weight]);

  const move = (by: number) => {
    const next = (step + by + values.length) % values.length;
    setStep(next);
    onChange?.(values[next]);
  };
  return (
    <div className="clt-stage" style={{ "--tint": tint, "--width": `${width}px` } as CSSProperties}>
      <style>{`
.clt-stage{display:grid;place-content:center;justify-items:center;width:100%;height:100%;grid-template-columns:minmax(0,var(--width));gap:12px;font:400 13px/18px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:light-dark(#17181a,#fff)}
.clt-sheet{position:relative;width:100%;aspect-ratio:1/${SHAPE};touch-action:pan-y}
.clt-sheet canvas{position:absolute;left:-${MARGIN}px;top:-${MARGIN}px;width:calc(100% + ${2 * MARGIN}px);height:calc(100% + ${2 * MARGIN}px);pointer-events:none;color:color-mix(in oklab,var(--tint) 22%,#fbe9e2);outline-color:var(--tint);border-color:light-dark(color-mix(in oklab,var(--tint) 34%,#2a0512),color-mix(in oklab,var(--tint) 50%,#2a0512));transition:color 1ms,outline-color 1ms,border-color 1ms!important}
.clt-sheet svg{display:none;position:absolute;width:100%;height:100%;overflow:visible;fill:var(--tint)}
.clt-sheet[data-flat] svg{display:block}
.clt-sheet[data-flat] canvas{visibility:hidden}
.clt-sheet span{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.clt-sheet button{appearance:none;position:absolute;inset:-6px;padding:0;border:0;border-radius:12px;background:none;cursor:pointer;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.clt-sheet button:focus{outline:none}
.clt-sheet button:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
.clt-stage p{margin:0;text-align:center;color:color-mix(in srgb,currentColor 58%,transparent)}
`}</style>
      <div
        ref={host}
        className="clt-sheet"
        onPointerMove={(e: PointerEvent<HTMLDivElement>) => {
          const box = e.currentTarget.getBoundingClientRect();
          const scale = e.currentTarget.offsetWidth / box.width;
          sheet.current?.touch({ x: (e.clientX - box.left) * scale + MARGIN, y: (e.clientY - box.top) * scale + MARGIN });
        }}
      >
        <canvas role="img" aria-label={told} />
        {/* Seen only without WebGL2, or while its context is lost. */}
        <svg aria-hidden="true" style={{ fontFamily: font, fontWeight: weight }}>
          <text>{text}</text>
        </svg>
        <span aria-live="polite">{news}</span>
        {values.length > 1 && (
          <button
            type="button"
            aria-label="Next figure"
            onClick={(e) => {
              if (e.detail) e.currentTarget.focus({ preventScroll: true }); // Safari does not, and the arrows need it
              move(1);
            }}
            onKeyDown={(e: KeyboardEvent) => {
              const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
              if (!by) return;
              e.preventDefault();
              move(by);
            }}
          />
        )}
      </div>
      {label && <p aria-hidden="true">{label}</p>}
    </div>
  );
}
