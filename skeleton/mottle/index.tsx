import wing from "./wing.webp";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, MouseEvent, PointerEvent } from "react";

export const meta = {
  title: "Mottle",
  gesture: "press",
  tags: ["turing-pattern", "reaction-diffusion", "loading", "image"],
  caption:
    "Spots and stripes grow by reaction and diffusion, a model Turing proposed for patterns in living things.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  credits: [
    {
      file: "wing.webp",
      source: "Generated image of an imaginary moth wing",
      license: "MIT",
    },
  ],
  ground: "dark",
  duration: 9600,
};
export const scene = { width: 360, height: 256 };
export const demo = [
  ["move", 0.28, 0.36, 500],
  ["move", 0.66, 0.6, 1300],
  ["move", 0.86, 0.97, 500],
  ["wait", 1900],
  ["move", 0.3, 0.56, 600],
  ["down"],
  ["wait", 160],
  ["up"],
  ["wait", 700],
  ["move", 0.62, 0.44, 1100],
  ["move", 0.8, 0.97, 500],
  ["wait", 1900],
];
export const params = {
  ink: { color: "#857c86" },
  scale: { value: 26, min: 18, max: 44, step: 1 },
  speed: { value: 1, min: 0.4, max: 2, step: 0.1 },
  radius: { value: 18, min: 0, max: 40, step: 1 },
};

// Gray-Scott rates. KILL_SPOTS leaves dots, KILL_STRIPES joins them into stripes.
const FEED = 0.037;
const KILL_STRIPES = 0.06;
const KILL_SPOTS = 0.0645;
const GRAIN = 0.5; // how much faster things diffuse along the lie of the coat than across it
const PITCH = 15; // cells from one stripe to the next with these rates
const SPACING = 13; // cells between two seeds
const ROUNDING = 16; // passes of smoothing on the skin between the stripes
const EDGE = 0.2; // the amount of pigment where a stripe begins
const FAR = 99; // a distance not known yet
const MAX_CELLS = 40000;
const STEPS_PER_SECOND = 520;
const HEAD_START = 300; // steps already done when the first frame is drawn
const STILL = 1300; // steps for the fixed pattern of reduced motion
const OPENING = 0.68; // how fast the stripes part: the skin is gone after about 1.2 s
const PALE = 0.72; // how much of its color a coat loses when the picture cannot be loaded
const BUDGET = 8; // ms of work in one frame, shared by all the coats of the page

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function randomFrom(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Coat = ReturnType<typeof growCoat>;

/** Two substances that react and spread, on a grid of W by H cells with a border of one cell around it. */
function growCoat(width: number, height: number, scale: number, seed: number) {
  const cell = Math.max(scale / PITCH, Math.sqrt((width * height) / MAX_CELLS));
  const W = Math.max(8, Math.round(width / cell));
  const H = Math.max(8, Math.round(height / cell));
  const row = W + 2;
  const grid = () => new Float32Array(row * (H + 2));
  const random = randomFrom(seed);
  let food = grid().fill(1);
  let pigment = grid();
  let nextFood = grid();
  let nextPigment = grid();
  /** Signed distance, in cells, to the nearest stripe edge: positive inside a stripe. */
  const field = grid();
  const kill = grid();
  const along = grid();
  const slant = grid();
  let soft = grid();
  let pass = grid();
  const phase = [random() * 6.28, random() * 6.28, random() * 6.28];
  let age = 0;

  /** The border repeats the cells beside it: nothing flows out of the picture. */
  function close(cells: Float32Array) {
    for (let i = row; i < cells.length - row; i += row) {
      cells[i] = cells[i + 1];
      cells[i + W + 1] = cells[i + W];
    }
    cells.copyWithin(0, row, 2 * row);
    cells.copyWithin(cells.length - row, cells.length - 2 * row, cells.length - row);
  }

  // One seed per tile, off its center: no bare patch, no visible grid.
  const across = Math.round(W / SPACING);
  const rows = Math.round(H / SPACING);
  for (let s = 0; s < across * rows; s++) {
    const cx = (((s % across) + 0.5 + 0.8 * (random() - 0.5)) * W) / across;
    const cy = ((Math.floor(s / across) + 0.5 + 0.8 * (random() - 0.5)) * H) / rows;
    const r = 2.6 + random();
    for (let y = Math.max(0, Math.floor(cy - r)); y < Math.min(H, cy + r); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x < Math.min(W, cx + r); x++)
        if (Math.hypot(x - cx, y - cy) < r) {
          pigment[(y + 1) * row + x + 1] = 0.5;
          food[(y + 1) * row + x + 1] = 0.4;
        }
  }
  close(food);
  close(pigment);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const lie = 0.5 + 0.7 * Math.sin(x * 0.013 + y * 0.02 + phase[2]);
      along[(y + 1) * row + x + 1] = 0.2 * GRAIN * Math.cos(2 * lie);
      slant[(y + 1) * row + x + 1] = 0.1 * GRAIN * Math.sin(2 * lie);
    }

  /** Regions of spots settle in among the stripes, then drift, so the coat never stops rearranging. */
  function drift() {
    const range = (KILL_SPOTS - KILL_STRIPES) * clamp((age - HEAD_START) / 700, 0, 1);
    for (let y = 0; y < H; y++) {
      const bend = 1.3 * Math.sin(y * 0.035 + phase[0] + age * 0.0002) + phase[1] - age * 0.00035;
      for (let x = 0; x < W; x++) {
        const m = 0.5 + 0.5 * Math.sin(x * 0.028 + bend);
        kill[(y + 1) * row + x + 1] = KILL_STRIPES + range * m * m * (3 - 2 * m);
      }
    }
  }

  function step() {
    if (age++ % 60 === 0) drift();
    for (let y = 1; y <= H; y++)
      for (let i = y * row + 1, end = i + W; i < end; i++) {
        const a = food[i];
        const b = pigment[i];
        const side = 0.2 + along[i];
        const tall = 0.2 - along[i];
        const fall = 0.05 + slant[i];
        const rise = 0.05 - slant[i];
        const spreadA =
          side * (food[i - 1] + food[i + 1]) + tall * (food[i - row] + food[i + row]) +
          fall * (food[i - row - 1] + food[i + row + 1]) + rise * (food[i - row + 1] + food[i + row - 1]) - a;
        const spreadB =
          side * (pigment[i - 1] + pigment[i + 1]) + tall * (pigment[i - row] + pigment[i + row]) +
          fall * (pigment[i - row - 1] + pigment[i + row + 1]) + rise * (pigment[i - row + 1] + pigment[i + row - 1]) - b;
        const reaction = a * b * b;
        nextFood[i] = a + spreadA - reaction + FEED * (1 - a);
        nextPigment[i] = b + 0.5 * spreadB + reaction - (FEED + kill[i]) * b;
      }
    [food, nextFood] = [nextFood, food];
    [pigment, nextPigment] = [nextPigment, pigment];
    close(food);
    close(pigment);
  }

  /** Far from the stripes the distance has creases, which would leave pointed scraps at the end of the opening. */
  function round() {
    for (let i = 0; i < field.length; i++) soft[i] = Math.min(field[i], 0);
    for (let k = 0; k < 2 * ROUNDING; k++) {
      const next = k % 2 ? row : 1;
      close(soft);
      for (let i = row; i < field.length - row; i++) pass[i] = (soft[i - next] + 2 * soft[i] + soft[i + next]) / 4;
      [soft, pass] = [pass, soft];
    }
    for (let i = 0; i < field.length; i++) field[i] += (soft[i] - field[i]) * clamp(-field[i] / 2.5, 0, 1);
  }

  /** Shortens the distance at a cell to what its neighbors allow. */
  function reach(i: number) {
    const now = field[i];
    if (now <= 1) return;
    const a = Math.min(field[i - 1], field[i + 1]);
    const b = Math.min(field[i - row], field[i + row]);
    const gap = Math.abs(a - b);
    const next = gap >= 1 ? Math.min(a, b) + 1 : (a + b + Math.sqrt(2 - gap * gap)) / 2;
    if (next < now) field[i] = next;
  }

  /** Exact near the edges, then swept outwards: this is what lets every stripe widen at the same pace. */
  function measure(rounded: boolean) {
    field.fill(FAR);
    for (let y = 1; y <= H; y++)
      for (let i = y * row + 1, end = i + W; i < end; i++) {
        const [l, r, u, d] = [pigment[i - 1], pigment[i + 1], pigment[i - row], pigment[i + row]];
        const inside = pigment[i] >= EDGE;
        if (l >= EDGE === inside && r >= EDGE === inside && u >= EDGE === inside && d >= EDGE === inside) continue;
        const slope = Math.sqrt((r - l) ** 2 + (d - u) ** 2) / 2;
        field[i] = Math.min(1, Math.abs(pigment[i] - EDGE) / (slope + 1e-4));
      }
    // the four ways across the grid
    for (const down of [true, false])
      for (const right of [true, false])
        for (let q = 1; q <= H; q++) {
          const first = (down ? q : H + 1 - q) * row;
          if (right) for (let x = 1; x <= W; x++) reach(first + x);
          else for (let x = W; x > 0; x--) reach(first + x);
        }
    for (let i = 0; i < field.length; i++) if (pigment[i] < EDGE) field[i] = -field[i];
    if (rounded) round();
    let ridge = 0;
    let valley = 0;
    for (let y = 1; y <= H; y++)
      for (let i = y * row + 1, end = i + W; i < end; i++) {
        if (field[i] > ridge) ridge = field[i];
        else if (-field[i] > valley) valley = -field[i];
      }
    return { ridge: ridge * cell, valley: valley * cell };
  }

  return { W, H, row, field, step, measure };
}
const VERTEX = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}`;

// Everything is measured in CSS px. The canvas is opaque where the coat is and clear where the picture shows.
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D field;
uniform vec2 size,grid,origin,hand;
uniform float density,cell,open,press,pale;
uniform vec2 range;
uniform vec3 ink,paper;
out vec4 color;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float smoothField(vec2 at){
  vec2 p=at*grid-.5,i=floor(p),f=p-i,g=1.-f;
  vec2 w0=g*g*g/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3;
  vec2 a=w0+w1,b=w2+w3,s=(i-.5+w1/a)/grid,t=(i+1.5+w3/b)/grid;
  return (a.x*texture(field,s).r+b.x*texture(field,vec2(t.x,s.y)).r)*a.y
        +(a.x*texture(field,vec2(s.x,t.y)).r+b.x*texture(field,t).r)*b.y;
}
void main(){
  vec2 at=vec2(gl_FragCoord.x,size.y*density-gl_FragCoord.y)/density;
  float depth=smoothField(at/size)*cell;
  vec2 lean=vec2(dFdx(depth),-dFdy(depth))*density;
  float far=length(max(origin,size-origin));
  float wave=clamp(open*1.4-.35*length(at-origin)/far,0.,1.);
  vec2 away=(at-hand)/46.;
  float near=exp(-dot(away,away));
  float part=clamp(wave+min(press,0.)*near,0.,1.);
  float level=mix(range.x,-range.y-1.,part);
  level=mix(level,min(level,-2.4),max(press,0.)*near);
  float edge=min(0.,level-1.8);
  float seen=clamp((depth-level)*density+.5,0.,1.);
  float dyed=clamp((depth-edge)*density+.5,0.,1.);
  float light=dot(lean,normalize(vec2(1.,1.2)));
  float rim=exp(-abs(depth-edge)*.8);
  float speck=hash(floor(at*2.))-.5;
  vec3 coat=mix(paper,mix(ink,paper,pale),dyed);
  coat*=1.+(light*rim*(dyed-.35)*.08+speck*.05+(dyed*min(depth,6.)*-.012))*(1.-pale);
  float shade=.42*exp(-max(depth-level,0.)/2.6)*(.55+.45*light)*smoothstep(1.,.8,part);
  float cover=mix(1.,shade,seen);
  color=vec4(mix(coat,vec3(0),seen)*cover,cover);
}`;

const UNIFORMS = ["size", "grid", "origin", "hand", "range", "density", "cell", "open", "press", "pale", "ink", "paper"] as const;

function createBrush() {
  const gl = document.createElement("canvas").getContext("webgl2", { antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  let places: Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null> | undefined;
  return {
    gl,
    /** Asked for at the first drawing only: it waits for the shader, which compiles while the coat grows. */
    places() {
      if (!places) {
        gl.useProgram(program);
        places = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)])) as NonNullable<typeof places>;
      }
      return places;
    },
  };
}

// A browser keeps about sixteen WebGL contexts: every coat of the page is drawn by this one, then copied to its own canvas.
let brush: ReturnType<typeof createBrush> = null;
let painters = 0;

function takeBrush() {
  if (!brush || brush.gl.isContextLost()) brush = createBrush();
  return brush;
}

/** A canvas over the picture: opaque where the coat is, clear where the picture shows. */
function createPainter(host: HTMLElement, coat: Coat, redraw: () => void) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  let own: typeof brush = null;
  let texture: WebGLTexture | null = null;
  painters++;
  takeBrush();
  if (context) context.globalCompositeOperation = "copy";
  canvas.setAttribute("aria-hidden", "true");
  canvas.addEventListener("contextrestored", redraw);
  host.append(canvas);
  const style = getComputedStyle(canvas);
  const channels = (css: string) => {
    const [r, g, b] = (css.replace(/^color\(srgb/, "").match(/[\d.e-]+/g) ?? ["0", "0", "0"]).map(Number);
    return css.startsWith("rgb") ? ([r / 255, g / 255, b / 255] as const) : ([r, g, b] as const);
  };
  return {
    /** Returns false where WebGL2 is missing: the picture then simply appears. */
    draw(s: { open: number; press: number; pale: number; ridge: number; valley: number; origin: number[]; hand: number[] }, fresh: boolean) {
      const now = takeBrush();
      if (!now || !context) return false;
      const { gl } = now;
      const width = host.clientWidth;
      const height = host.clientHeight;
      const density = Math.min(2, window.devicePixelRatio || 1, 4096 / Math.max(width, height));
      const w = Math.round(width * density);
      const h = Math.round(height * density);
      if (!w || !h) return true;
      const at = now.places();
      const lost = own !== now;
      if (lost) texture = gl.createTexture();
      own = now;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (lost) {
        for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
        for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
      }
      if (lost || fresh) {
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH, coat.row);
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 1);
        gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, coat.W, coat.H, 0, gl.RED, gl.FLOAT, coat.field);
      }
      if (gl.canvas.width < w) gl.canvas.width = w;
      if (gl.canvas.height < h) gl.canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(at.size, width, height);
      gl.uniform2f(at.grid, coat.W, coat.H);
      gl.uniform1f(at.density, density);
      gl.uniform1f(at.cell, width / coat.W);
      gl.uniform2f(at.origin, s.origin[0] * width, s.origin[1] * height);
      gl.uniform2f(at.hand, s.hand[0] * width, s.hand[1] * height);
      gl.uniform2f(at.range, s.ridge, s.valley);
      gl.uniform1f(at.open, s.open);
      gl.uniform1f(at.press, s.press);
      gl.uniform1f(at.pale, s.pale);
      gl.uniform3f(at.ink, ...channels(style.color));
      gl.uniform3f(at.paper, ...channels(style.borderTopColor));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        context.globalCompositeOperation = "copy";
      }
      context.drawImage(gl.canvas, 0, gl.canvas.height - h, w, h, 0, 0, w, h);
      return true;
    },
    dispose() {
      canvas.removeEventListener("contextrestored", redraw);
      canvas.remove();
      own?.gl.deleteTexture(texture);
      painters--;
      // Another picture often follows: the context is given back once none has for a second.
      setTimeout(() => {
        if (painters) return;
        brush?.gl.getExtension("WEBGL_lose_context")?.loseContext();
        brush = null;
      }, 1000);
    },
  };
}

// The coats take turns: when one frame is full, those left out come first in the next.
// A coat not yet drawn, whose frame returns true, stays in front: they appear one after the other, not all at the end.
let queue = new Set<(now: number) => boolean | void>();
let began = 0;
let turn = 0;
const late = (share = 1) => performance.now() - began > BUDGET * share;

function takeTurns(now: number) {
  turn = 0;
  began = performance.now();
  const first: ((now: number) => boolean | void)[] = [];
  try {
    for (const frame of [...queue]) {
      queue.delete(frame);
      if (frame(now)) first.push(frame);
      if (late()) break;
    }
  } finally {
    if (first.length) queue = new Set([...first, ...queue]);
    if (queue.size) turn ||= requestAnimationFrame(takeTurns);
  }
}

type Phase = "loading" | "ready" | "failed";

/** Runs the coat over the picture: it grows while `loading`, parts when `ready`, stops and pales when `failed`. */
function coverWith(host: HTMLElement, grow: () => Coat, startOpen: boolean, speed: { current: number }) {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const state = { open: startOpen ? 1 : 0, press: 0, pale: 0, ridge: 0, valley: 0, origin: [0.5, 0.5], hand: [0.5, 0.5] };
  let coat: Coat | null = null;
  let painter: ReturnType<typeof createPainter> | null = null;
  let phase: Phase = startOpen ? "ready" : "loading";
  let velocity = 0;
  let pressure = 0;
  let owed = 0;
  let grown = 0;
  let planted = false;
  let rounded = false;
  let last = 0;
  let begun = 0;
  let seen = false;
  let whenCovered: (() => void) | undefined;

  /** Under a closed coat the picture would still tint the rounded corners, so it is hidden there. */
  const mark = () => (host.dataset.coat = state.open === 0 && state.press === 0 ? "closed" : "open");
  const swap = () => {
    whenCovered?.();
    whenCovered = undefined;
  };
  /** Nobody is watching: the next picture does not wait for the coat to close. */
  const skip = () => {
    if (!whenCovered) return;
    state.open = velocity = 0;
    mark();
    swap();
  };
  const uncover = () => {
    painter?.dispose();
    painter = null;
    mark();
  };

  function frame(now: number) {
    const calm = still.matches;
    const dt = clamp((now - last) / 1000, 0.001, 0.04);
    last = now;
    begun ||= now;
    const target = phase === "ready" ? 1 : 0;
    const paleness = phase === "failed" ? PALE : 0;
    if (state.open === 0) swap();
    if (!planted && (state.open !== target || !target)) {
      coat ??= grow();
      painter ??= createPainter(host, coat, wake);
      while (!planted && !late(queue.size ? 0.5 : 1)) {
        coat.step();
        planted = ++grown >= (calm ? STILL : HEAD_START);
      }
      // On a busy page the picture may come first: past half a second, it does not wait for its coat.
      if (!planted && target && now - begun > 500) {
        state.open = 1;
        return uncover();
      }
      if (!planted) {
        wake();
        return true;
      }
    }

    const settle = (from: number, to: number, rate: number) =>
      calm || Math.abs(to - from) < 0.002 ? to : from + (to - from) * (1 - Math.exp(-rate * dt));
    if (calm) state.open = target;
    else {
      const pull = 30 * speed.current ** 2;
      // Nothing shows until the widest stripe parts, so the start is hurried.
      const hurry = 1 + 3 * Math.exp(-14 * state.open);
      if (target) velocity += (OPENING * hurry * speed.current * (1.3 - state.open) - velocity) * Math.min(1, 24 * dt);
      else velocity -= (pull * state.open + 2 * Math.sqrt(pull) * velocity) * dt;
      state.open += velocity * dt;
      if (target ? state.open > 0.97 : state.open < 0.02 && Math.abs(velocity) < 0.3) {
        state.open = target;
        velocity = 0;
      }
    }
    state.press = settle(state.press, pressure, pressure ? 9 : 6);
    state.pale = settle(state.pale, paleness, 4);
    if (state.open === 0) swap();
    if (state.open === 1 && state.press === 0) return uncover();

    coat ??= grow();
    let fresh = !painter || !state.ridge;
    painter ??= createPainter(host, coat, wake);
    // Only an opening needs round scraps, and only a closed coat can change without a jump.
    const parting = phase === "ready" || state.open > 0;
    if (parting !== rounded) [rounded, fresh] = [parting, true];
    const growing = phase === "loading" && !calm;
    if (growing && state.ridge) {
      owed = Math.min(20, owed + dt * STEPS_PER_SECOND * speed.current);
      for (; owed >= 1 && !late(); owed--) coat.step();
      fresh = true;
    }
    if (fresh) {
      const size = coat.measure(rounded);
      const follow = state.ridge && !calm ? 0.2 : 1;
      state.ridge += (size.ridge - state.ridge) * follow;
      state.valley += (size.valley - state.valley) * follow;
    }
    if (!painter.draw(state, fresh)) {
      state.open = target;
      swap();
      return uncover();
    }
    mark();
    if (growing || state.open !== target || state.press !== pressure || state.pale !== paleness) wake();
  }
  function wake() {
    if (!seen || queue.has(frame)) return;
    if (!last || performance.now() - last > 100) last = performance.now() - 16;
    queue.add(frame);
    turn ||= requestAnimationFrame(takeTurns);
  }
  const sight = new IntersectionObserver((entries) => {
    seen = entries[entries.length - 1].isIntersecting;
    if (seen) return wake();
    queue.delete(frame);
    skip();
  });
  sight.observe(host);
  const resize = new ResizeObserver(wake);
  resize.observe(host);
  // The canvas has a transition of 1 ms on its color, so that any change of theme or ink ends up here.
  host.addEventListener("transitionend", wake);
  mark();

  return {
    set(next: Phase, onCovered?: () => void) {
      phase = next;
      if (phase !== "loading") pressure = Math.min(0, pressure);
      whenCovered = onCovered;
      if (!seen || document.hidden) skip();
      wake();
    },
    /** Where the next opening or closing starts from, unless one is already under way. */
    from(x: number, y: number) {
      if (state.open === 0 || state.open > 0.9) state.origin = [x, y];
    },
    touch(x: number, y: number, strength: number) {
      if (strength) state.hand = [x, y];
      pressure = strength;
      wake();
    },
    dispose() {
      queue.delete(frame);
      sight.disconnect();
      resize.disconnect();
      host.removeEventListener("transitionend", wake);
      painter?.dispose();
    },
  };
}

type Props = {
  /** Without it, the sample picture. Pass "" while you do not know the address yet: the coat keeps growing. */
  src?: string;
  /** Read by screen readers, and shown when the picture cannot be loaded. */
  alt?: string;
  /** Size in px. The picture shrinks with its container and keeps this ratio. */
  width?: number;
  height?: number;
  radius?: number;
  loading?: "eager" | "lazy";
  /** Any CSS color. The skin between the stripes is a paler tone of it. */
  ink?: string;
  /** Distance from one stripe to the next, in px. Wider on a large picture, to keep the work light. */
  scale?: number;
  /** From 0.2 to 3. */
  speed?: number;
  /** The same seed always grows the same coat. */
  seed?: number;
  /** For demos: holds the picture back this long, in ms, and lets a click load it again. */
  delay?: number;
  onLoad?: () => void;
  onError?: () => void;
};

export default function Mottle({
  src = wing,
  alt = "An imaginary moth wing with scales and an eyespot",
  width = 312,
  height = 208,
  radius = 18,
  loading = "eager",
  ink = "#857c86",
  scale = 26,
  speed = 1,
  seed = 5,
  delay = src === wing ? 2600 : 0,
  onLoad,
  onError,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const cover = useRef<ReturnType<typeof coverWith> | null>(null);
  const pace = useRef(speed);
  const [shown, setShown] = useState(src);
  const [outcome, setOutcome] = useState<{ src: string; result: "loaded" | "failed" } | null>(null);
  const [released, setReleased] = useState<string | null>(null);
  const answered = useRef<HTMLImageElement | null>(null);
  const replays = delay > 0;
  const result = outcome?.src === shown ? outcome.result : null;
  const here = shown === src && result === "loaded";
  const held = here && replays && released !== src;
  const phase: Phase = shown === src && result === "failed" ? "failed" : here && !held ? "ready" : "loading";

  /** The picture may be there, or have failed, before React listens: each one is answered once. */
  const answer = (picture: HTMLImageElement, next: "loaded" | "failed") => {
    if (answered.current === picture || image.current !== picture) return;
    answered.current = picture;
    setOutcome({ src: shown, result: next });
    (next === "loaded" ? onLoad : onError)?.();
  };

  useEffect(() => {
    pace.current = clamp(speed, 0.2, 3);
  }, [speed]);
  useEffect(() => {
    const picture = image.current!;
    const complete = shown !== "" && picture.complete;
    const visible = complete && picture.naturalWidth > 0;
    if (visible) answer(picture, "loaded");
    else if (complete) picture.decode().then(() => answer(picture, "loaded"), () => answer(picture, "failed"));
    const made = coverWith(host.current!, () => growCoat(width, height, scale, seed), visible && !replays, pace);
    cover.current = made;
    return () => made.dispose();
  }, [width, height, scale, seed, replays]);
  // The old picture stays until the coat has closed over it, and only then gives way to the new one.
  useEffect(() => {
    const next = () => {
      setOutcome(null);
      setShown(src);
    };
    cover.current?.set(phase, shown === src ? undefined : next);
  }, [phase, src, shown, width, height, scale, seed, replays]);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setReleased(src), delay);
    return () => clearTimeout(timer);
  }, [held, src, delay]);

  const place = (e: MouseEvent) => {
    const box = host.current!.getBoundingClientRect();
    return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height] as const;
  };
  const touch = (e: PointerEvent, pressed: boolean) =>
    cover.current?.touch(...place(e), held ? 1 : phase === "ready" && pressed && replays ? -0.75 : 0);
  const leave = () => cover.current?.touch(0, 0, 0);
  return (
    <div className="mtl-stage">
      <style>{`
.mtl-stage{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;width:100%;height:100%}
.mtl-frame{position:relative;overflow:hidden;box-sizing:border-box;max-width:100%;--mtl-stripe:light-dark(color-mix(in srgb,var(--mtl-ink) 62%,#f6f1e8),color-mix(in srgb,var(--mtl-ink) 88%,#1b191c));--mtl-skin:light-dark(color-mix(in srgb,var(--mtl-ink) 16%,#f6f1e8),color-mix(in srgb,var(--mtl-ink) 23%,#1b191c));background:var(--mtl-skin)}
.mtl-frame[data-coat=open]{background:none}
.mtl-frame>*{position:absolute;inset:0;width:100%;height:100%;max-width:none;margin:0}
.mtl-frame,.mtl-frame>*{transition:none!important}
.mtl-frame img{display:block;object-fit:cover}
.mtl-frame[data-coat=closed] img{opacity:0}
.mtl-frame canvas{display:block;z-index:1;color:var(--mtl-stripe);border-color:var(--mtl-skin);pointer-events:none;transition:color 1ms!important}
.mtl-frame p{display:grid;place-items:safe center;box-sizing:border-box;padding:16px 32px;overflow:auto;text-align:center;text-wrap:balance;z-index:2;font:400 13px/18px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:light-dark(#17181a,#fff)}
.mtl-frame button{appearance:none;padding:0;border:0;border-radius:inherit;background:none;cursor:pointer;z-index:3;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.mtl-frame button:focus{outline:none}
.mtl-frame:has(button:focus-visible){outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
@media print{.mtl-frame[data-coat] img{opacity:1}.mtl-frame canvas{display:none}}
`}</style>
      <div
        ref={host}
        className="mtl-frame"
        aria-busy={phase === "loading"}
        style={{ width, aspectRatio: `${width} / ${height}`, borderRadius: radius, "--mtl-ink": ink } as CSSProperties}
        onPointerMove={(e) => touch(e, e.buttons > 0)}
        onPointerDown={(e) => touch(e, true)}
        onPointerUp={(e) => touch(e, false)}
        onPointerCancel={leave}
        onPointerLeave={leave}
      >
        <img
          key={shown}
          ref={image}
          src={shown || undefined}
          alt={alt}
          loading={loading}
          draggable={false}
          style={{ visibility: result === "failed" ? "hidden" : undefined }}
          onLoad={(e) => answer(e.currentTarget, "loaded")}
          onError={(e) => answer(e.currentTarget, "failed")}
        />
        {phase === "failed" && <p>{alt}</p>}
        {replays && (
          <button
            type="button"
            aria-label="Load the picture again"
            onKeyDown={(e) => e.repeat && e.preventDefault()}
            onClick={(e) => {
              if (phase !== "ready") return;
              const byHand = e.detail > 0;
              cover.current?.from(...(byHand ? place(e) : ([0.5, 0.5] as const)));
              setReleased(null);
            }}
          />
        )}
      </div>
    </div>
  );
}
