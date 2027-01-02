import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

export const meta = {
  title: "Halo",
  gesture: "drag",
  keys: {
    ArrowRight: "next item",
    ArrowLeft: "previous item",
    "Shift+ArrowRight": "move the disk",
    Enter: "select",
  },
  tags: ["bacteria", "inhibition-zone", "comparison", "chart"],
  caption: "A substance spreads from each disk while bacteria grow and keeps gaps clear; redrawing them later is make-believe.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 9000,
};
export const scene = { width: 320, height: 252 };
export const demo = [
  ["move", 0.27, 0.3, 700],
  ["wait", 700],
  ["move", 0.36, 0.72, 800],
  ["wait", 300],
  ["down"],
  ["move", 0.53, 0.52, 1100],
  ["wait", 900],
  ["move", 0.62, 0.62, 700],
  ["wait", 700],
  ["move", 0.36, 0.72, 1300],
  ["up"],
  ["wait", 300],
  ["move", 0.5, 0.97, 600],
  ["wait", 1700],
];
export const params = {
  tint: { color: "#e6dfd0" },
  grain: { value: 1.4, min: 1.2, max: 2.6, step: 0.2 },
  scale: { value: 1, min: 0.6, max: 1.15, step: 0.05 },
};

export type HaloItem = {
  label: string;
  value: number;
  /** Two letters or digits on the disk. Taken from the last word of the label when missing. */
  code?: string;
};

// Made-up scores. The cleared area is proportional to the value, not its diameter.
const SCORES: HaloItem[] = [
  { label: "Formula A1", value: 34 },
  { label: "Formula A2", value: 22 },
  { label: "Formula A3", value: 15 },
  { label: "Formula A4", value: 28 },
  { label: "Formula A5", value: 18 },
];

const DISK = 11; // radius of a disk, in px
const MARGIN = 16; // free room around the lawn
const LARGEST = 170; // radius of the lawn, at most
const RIM = 7; // width of the thicker growth, sometimes seen around a real clearing
const EDGE = 6; // empty border of the canvas, in px
const DENSITY = 2; // pixels of the canvas for one px
const MOST = 8;
const SETTLE = 3.4; // seconds the slowest colony takes to grow back

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4. - 1., 0, 1); }`;

// One step of growth, for every colony at once. A texel is a colony: its size over two bytes, then two random numbers.
const GROWTH = `#version 300 es
precision highp float;
uniform sampler2D lawn;
uniform vec4 disks[${MOST}]; // center and radius of each clearing, in px
uniform float radius, grain, dt; // every uniform but the lawn has a name of its own
out vec4 color;
float noise(ivec2 p) {
  uint n = uint(p.x) * 374761393u ^ uint(p.y) * 668265263u;
  n = (n ^ n >> 13) * 1274126177u;
  return float(n ^ n >> 16) / 4294967296.;
}
float clouds(vec2 p) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(noise(i), noise(i + ivec2(1, 0)), f.x), mix(noise(i + ivec2(0, 1)), noise(i + 1), f.x), f.y);
}
vec2 scatter(ivec2 c) {
  uvec2 q = uvec2(c) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15; n *= 2246822519u;
  return vec2(n & 0xffffu, n >> 16) / 65535.;
}
void main() {
  ivec2 cell = ivec2(gl_FragCoord.xy);
  vec2 at = gl_FragCoord.xy * grain - radius - ${EDGE}.;
  float chance = noise(cell + ivec2(91, 17));
  float inside = radius - length(at) - 4. * clouds(at / 22. + 40.) - 2. * chance;
  color = vec4(0);
  if (inside < 0.) return;

  // Each colony has its own pace, and its own limit once grown.
  float density = .6 + .32 * clouds(at / 24. + 9.) + .14 * clouds(at / 5. + vec2(0, 70));
  float limit = density * (chance < .012 ? .4 : 1.) * min(.6 + inside / 14., 1.);
  float pace = 4. + 4.5 * noise(cell + ivec2(7, 301));
  float seed = .001 + .03 * pow(noise(cell + ivec2(503, 3)), 3.);

  // Distance to the nearest clearing, where two that come close open into each other.
  float away = 999.;
  for (int i = 0; i < ${MOST}; i++) {
    float d = distance(at, disks[i].xy) - disks[i].z;
    float h = max(9. - abs(away - d), 0.) / 9.;
    away = min(away, d) - h * h * 2.25;
  }
  away += 2.2 * (clouds(at / 5. + vec2(20, 3)) - .5) + 1.8 * (noise(cell + ivec2(11, 211)) - .5);

  float size = dot(texelFetch(lawn, cell, 0).rg, vec2(256, 1) / 257.) * 1.5;
  float goal = away < 0. ? 0. : limit * (1. + .45 * exp(-pow(away / ${RIM}., 2.)));
  if (dt > 1.) size = goal;
  else if (goal == 0.) {
    // The deeper inside the clearing, the sooner it goes: the edge moves outward.
    size -= dt * (4. - away * .9);
    if (size < seed) size = 0.;
  } else {
    // Slow to start, then faster and faster, then full.
    size = max(size, seed);
    size += size * (1. - size / goal) * pace * dt;
    if (abs(goal - size) < .012) size = goal;
  }
  float whole = floor(clamp(size / 1.5, 0., 1.) * 65535. + .5);
  color = vec4(vec2(floor(whole / 256.), mod(whole, 256.)) / 255., scatter(cell));
}`;

const PICTURE = `#version 300 es
precision highp float;
uniform sampler2D lawn;
uniform vec3 view; // height in px, density, grain
uniform vec4 lit; // the clearing pointed at: center, radius, strength
uniform vec3 tint;
uniform float dark;
out vec4 color;
float cover(vec2 cell) { return texture(lawn, cell / vec2(textureSize(lawn, 0))).r; }
void main() {
  vec2 p = gl_FragCoord.xy / view.y;
  p = vec2(p.x, view.x - p.y) - view.x * .5;
  float inside = view.x * .5 - ${EDGE}. - length(p);
  color = vec4(0);
  if (inside < -${EDGE}.) return;
  vec2 at = (p + view.x * .5) / view.z;
  ivec2 home = ivec2(floor(at));
  float top = 0., grown = 0., one = 0.;
  vec2 slope = vec2(0);
  // Every colony is a low dome. The tallest one here is the one seen.
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = home + ivec2(x, y);
    vec4 colony = texelFetch(lawn, c, 0);
    float g = dot(colony.rg, vec2(256, 1) / 257.) * 1.5;
    if (g == 0.) continue;
    float wide = (.5 + .36 * colony.b) * sqrt(g);
    vec2 away = (at - vec2(c) - .5 - (colony.ba - .5) * .98) / max(wide, .01);
    float h = (1. - dot(away, away)) * (.5 + .5 * colony.a) * g;
    grown = max(grown, clamp((1. - length(away)) * wide * view.z * view.y + .5, 0., 1.) * step(.08, wide));
    if (h > top) { top = h; slope = away; one = colony.a; }
  }
  const vec2 LIGHT = vec2(-.64, -.77);
  // Raking light: once on each dome, once on the lawn as a whole, whose clearings are pits.
  float tilt = (cover(at - LIGHT * 1.6) - cover(at + LIGHT * 1.6)) * 1.5;
  float thick = cover(at) * 1.5;
  // Once neighbours touch they form one film, and only its grain is left to see.
  float film = smoothstep(.3, .62, thick);
  grown = max(grown, film);
  float light = .47 + .13 * dot(slope, LIGHT) + .34 * tilt + .2 * (one - .5) + .3 * (max(top, .3 * film) - .6) + .8 * (thick - .8);
  float edge = lit.w * exp(-pow(max(length(p - lit.xy) - lit.z, 0.) / 7., 2.));
  light = clamp(light + .5 * edge * dark, 0., 1.2);
  vec3 paint = dark > .5
    ? mix(tint * vec3(.44, .425, .41), mix(tint, vec3(1), .4), light)
    : mix(tint * vec3(.78, .77, .78), tint * vec3(.1, .095, .1), clamp(.95 - light + 1.9 * (thick - .8) - .6 * edge, 0., 1.));
  float shade = clamp(cover(at + LIGHT * 2.2) * 1.5 - top, 0., 1.) * mix(.12, .4, dark) * smoothstep(0., 12., inside);
  color = mix(vec4(0, 0, 0, shade), vec4(paint, 1), grown);
}`;

/** Everything on the graphics card: the colonies, kept in two textures that take turns, and their picture. */
function culture(gl: WebGL2RenderingContext) {
  const [step, show] = [GROWTH, PICTURE].map((fragment) => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
  });
  const sheets = [0, 1].map(() => {
    const [texture, buffer] = [gl.createTexture(), gl.createFramebuffer()];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    return { texture, buffer };
  });
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const places: Record<string, WebGLUniformLocation | null> = {};
  const at = (name: string) => (places[name] ??= gl.getUniformLocation(step, name) ?? gl.getUniformLocation(show, name));
  let [compiled, side] = [!parallel, 0];
  return {
    /** Asks whether the shaders are ready instead of waiting for them, which would freeze the page. */
    ready: () => (compiled ||= [step, show].every((p) => gl.getProgramParameter(p, parallel!.COMPLETION_STATUS_KHR))),
    plant(radius: number, grain: number) {
      side = Math.ceil((2 * (radius + EDGE)) / grain);
      for (const { texture } of sheets) {
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
      gl.useProgram(step);
      gl.uniform1f(at("radius"), radius);
      gl.uniform1f(at("grain"), grain);
    },
    grow(clearings: number[], dt: number) {
      gl.useProgram(step);
      gl.uniform4fv(at("disks"), clearings);
      gl.uniform1f(at("dt"), dt);
      gl.bindTexture(gl.TEXTURE_2D, sheets[0].texture);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheets[1].buffer);
      gl.viewport(0, 0, side, side);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      sheets.reverse();
    },
    show(view: number[], lit: number[], tint: number[], dark: boolean) {
      gl.useProgram(show);
      gl.uniform3fv(at("view"), view);
      gl.uniform4fv(at("lit"), lit);
      gl.uniform3fv(at("tint"), tint);
      gl.uniform1f(at("dark"), +dark);
      gl.bindTexture(gl.TEXTURE_2D, sheets[0].texture);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

/** "Formula A1" gives A1, "Batch 204" gives 04, "Control" gives Co. */
function shorten(label: string) {
  const word = label.trim().split(/\s+/).at(-1)!;
  return /\d$/.test(word) ? word.slice(-2) : word.slice(0, 2);
}

type Spot = { x: number; y: number };

/** Spreads the clearings over a lawn of radius 1, starting from where they are. Shrinks them all if they cannot fit. */
function arrange(values: number[], top: number, from: (Spot | undefined)[]) {
  // New ones start along a sunflower spiral, shifted so that together they are centered.
  const spiral = values.map((_, i) => {
    const [turn, out] = [i * 2.39996 - 2.2, 0.62 * Math.sqrt((i + 0.6) / values.length)];
    return { x: out * Math.cos(turn), y: out * Math.sin(turn) };
  });
  const middle = (axis: "x" | "y") => spiral.reduce((sum, s) => sum + s[axis], 0) / values.length;
  const [midX, midY] = [middle("x"), middle("y")];
  for (let largest = 0.375; ; largest *= 0.96) {
    const radii = values.map((v) => largest * Math.sqrt(v / top));
    const room = radii.map((r) => Math.max(r, 0.12)); // for the disk itself, at least
    const spots = spiral.map((s, i) => ({ ...(from[i] ?? { x: s.x - midX, y: s.y - midY }) }));
    let worst = 1;
    for (let round = 0; round < 400 && worst >= 0.002; round++) {
      worst = 0;
      for (const [i, a] of spots.entries()) {
        for (let j = i + 1; j < spots.length; j++) {
          const b = spots[j];
          const gap = Math.hypot(b.x - a.x, b.y - a.y) || 0.001;
          const need = room[i] + room[j] + 0.075 - gap;
          if (need <= 0) continue;
          worst = Math.max(worst, need);
          const [x, y] = [b.x - a.x, b.y - a.y].map((v) => (v * need) / gap / 2);
          Object.assign(a, { x: a.x - x, y: a.y - y });
          Object.assign(b, { x: b.x + x, y: b.y + y });
        }
        const [far, most] = [Math.hypot(a.x, a.y), 0.87 - room[i]];
        if (far <= most) continue;
        worst = Math.max(worst, far - most);
        Object.assign(a, { x: (a.x * most) / far, y: (a.y * most) / far });
      }
    }
    if (worst < 0.01 || largest < 0.1) return { spots, radii };
  }
}

/** x, y and r are shares of the radius of the lawn. A disk is on its way home, unless it is held. */
type Disk = Spot & { homeX: number; homeY: number; vx: number; vy: number; full: number; r: number };

type Props = {
  /** Two to eight things to compare. */
  items?: HaloItem[];
  /** Follows every value where it is read, as in "34 pts". */
  unit?: string;
  /** Called with a click, a tap or Enter on a clearing. */
  onSelect?: (item: HaloItem, index: number) => void;
  /** The value that gets the largest clearing. The largest one given, unless set. */
  max?: number;
  /** Shown in the corner, and names the chart for screen readers. */
  title?: string;
  /** Color of the lawn on a dark page, as #rrggbb. A light page gets its deep version. */
  tint?: string;
  /** Room each colony takes, in px. */
  grain?: number;
  /** Size of all the clearings together. Above 1 they may join. */
  scale?: number;
};

export default function Halo({
  items = SCORES,
  unit = "pts",
  onSelect,
  max,
  title = "Score",
  tint = "#e6dfd0",
  grain = 1.4,
  scale = 1,
}: Props) {
  const list = items.slice(0, MOST);
  // An item is followed by its label, and by its rank among those that share it.
  const names = list.map((d, i) => `${d.label}\n${list.slice(0, i).filter((e) => e.label === d.label).length}`);
  const values = list.map((d) => (Number.isFinite(d.value) ? Math.max(0, d.value) : 0));
  const [activeName, setActiveName] = useState("");
  const [lastName, setLastName] = useState("");
  const active = names.indexOf(activeName);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; name: string; dx: number; dy: number } | null>(null);
  const live = useRef({ disks: [] as Disk[], names, radius: 0, held: "", moved: false, active, stirred: false, tint, grain, wake: () => {}, fit: () => {} });

  // New values: known disks start from where they are, and only move as far as they must.
  const data = JSON.stringify([names, values, max]);
  useEffect(() => {
    const state = live.current;
    const known = names.map((name) => state.disks[state.names.indexOf(name)] as Disk | undefined);
    const top = Math.max(1e-9, max || Math.max(...values));
    const { spots, radii } = arrange(values, top, known.map((d) => d && { x: d.homeX, y: d.homeY }));
    state.disks = spots.map(({ x, y }, i) => ({ ...(known[i] ?? { x, y, vx: 0, vy: 0 }), homeX: x, homeY: y, full: radii[i], r: 0 }));
    state.names = names;
  }, [data]);

  useEffect(() => {
    for (const d of live.current.disks) d.r = d.full * scale;
    live.current.stirred = true;
    live.current.fit();
    live.current.wake();
  }, [data, scale]);

  useEffect(() => {
    Object.assign(live.current, { tint, grain });
    live.current.fit();
  }, [tint, grain]);

  useEffect(() => {
    live.current.active = active;
    live.current.wake();
  }, [active]);

  useEffect(() => {
    const [node, box] = [canvas.current!, root.current!];
    const gl = node.getContext("webgl2", { antialias: false, depth: false });
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    let card = gl && culture(gl);
    let [radius, grain, dark] = [0, 0, false];
    let bare = true; // nothing planted yet
    let busy = 0; // seconds of growth still to come
    let [frame, last, seen, glow] = [0, 0, true, 0];
    let lit = [0, 0, 0];
    box.toggleAttribute("data-flat", !card);

    /** Grows the colonies for a while, then draws them. False if the card is not ready yet. */
    function paint(dt: number) {
      if (!card || gl!.isContextLost()) return true;
      if (!card.ready()) return false;
      if (bare) card.plant(radius, grain);
      if (bare || dt) {
        const spots = Array.from({ length: MOST }, (_, i) => state.disks[i] ?? { x: -99, y: 0, r: 0 });
        card.grow(spots.flatMap((d) => [d.x * radius, d.y * radius, d.r * radius, 0]), bare ? 99 : dt);
      }
      bare = false;
      const span = 2 * (radius + EDGE);
      const pixels = span * DENSITY;
      if (node.width !== pixels) node.width = node.height = pixels;
      node.style.width = node.style.height = span + "px";
      const tint = [1, 3, 5].map((k) => parseInt(state.tint.slice(k, k + 2), 16) / 255);
      card.show([span, DENSITY, grain], [...lit, glow], tint, dark);
      return true;
    }

    /** Puts the disks and their values where they belong. */
    function place() {
      box.querySelectorAll<HTMLElement>("[data-disk]").forEach((spot, i) => {
        const d = state.disks[i];
        if (!d) return;
        const [word, r] = [spot.querySelector("span")!, d.r * radius];
        spot.style.transform = `translate(${(d.x * radius).toFixed(2)}px,${(d.y * radius).toFixed(2)}px)`;
        spot.style.setProperty("--r", r + "px");
        // A value stays in sight only if its clearing holds it. A digit is about 7.6 px wide.
        word.style.opacity = Math.hypot(word.textContent!.length * 3.8, DISK + 12) < r - 2 ? "1" : "0";
      });
      const d = state.disks[state.active];
      if (d) lit = [d.x * radius, d.y * radius, d.r * radius];
    }

    /** Sets the reading in the corner that a round lawn leaves free, or above the lawn if a name is too long for it. */
    function caption() {
      const [w, h] = [box.offsetWidth / 2, box.offsetHeight / 2];
      const left = Math.max(4, w - radius * 1.36);
      let top = Math.max(4, h - radius - 8);
      const line = Math.max(0, h - top - 20); // from the center up to the foot of the first line
      let right = w - Math.sqrt(Math.max(0, radius ** 2 - line ** 2));
      const longest = 8.5 * Math.max(...state.names.map((name) => name.indexOf("\n"))); // in px, about
      if (longest > right - 4 && h - radius > 42) [top, right] = [h - radius - 38, 2 * w - 4];
      tip.current!.style.cssText = `top:${top}px;width:${right - 4}px;--indent:${left - 4}px`;
    }

    function tick(time: number) {
      frame = 0;
      const dt = calm.matches ? 99 : Math.min(0.034, (time - last) / 1000);
      last = time;
      if (state.stirred) busy = SETTLE;
      state.stirred = false;
      state.disks.forEach((d, i) => {
        if (state.names[i] === state.held) return;
        const h = Math.min(dt, 0.034) / 2;
        for (let k = 0; k < 2; k++) {
          d.vx += ((d.homeX - d.x) * 190 - d.vx * 26) * h;
          d.vy += ((d.homeY - d.y) * 190 - d.vy * 26) * h;
          d.x += d.vx * h;
          d.y += d.vy * h;
        }
        const left = Math.abs(d.homeX - d.x) + Math.abs(d.homeY - d.y) + (Math.abs(d.vx) + Math.abs(d.vy)) * 0.1;
        if (calm.matches || left < 0.001) Object.assign(d, { x: d.homeX, y: d.homeY, vx: 0, vy: 0 });
        else state.stirred = true;
      });
      const goal = state.disks[state.active] ? 1 : 0;
      glow = Math.abs(goal - glow) < 0.01 ? goal : glow + (goal - glow) * Math.min(1, dt * 14);
      place();
      const painted = paint(busy > 0 ? dt : 0);
      busy = Math.max(0, busy - dt);
      if (seen && (!painted || busy || state.stirred || glow !== goal)) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen || !radius) return;
      last = performance.now() - 8;
      frame = requestAnimationFrame(tick);
    };

    state.fit = () => {
      const room = Math.min(LARGEST, Math.round(Math.min(box.offsetWidth, box.offsetHeight) / 2 - MARGIN));
      if (room < 20) return;
      if (room !== radius || state.grain !== grain) bare = true;
      [state.radius, radius, grain] = [room, room, state.grain];
      dark = getComputedStyle(node).color === "rgb(255, 255, 255)";
      box.style.setProperty("--lawn", radius + "px");
      caption();
      place();
      if (!paint(0)) state.wake();
    };
    state.fit();
    const resize = new ResizeObserver(state.fit);
    resize.observe(box);
    const sight = new IntersectionObserver((entries) => {
      seen = entries.at(-1)!.isIntersecting;
      state.wake();
    });
    sight.observe(box);
    const mounted = new AbortController();
    const on = (type: string, run: (e: Event) => void) => node.addEventListener(type, run, { signal: mounted.signal });
    on("transitionend", state.fit); // light and dark
    on("webglcontextlost", (e) => {
      e.preventDefault();
      card = null;
      box.toggleAttribute("data-flat", true);
    });
    on("webglcontextrestored", () => {
      card = culture(gl!);
      bare = true;
      box.toggleAttribute("data-flat", false);
      state.wake();
    });
    return () => {
      cancelAnimationFrame(frame);
      state.wake = state.fit = () => {};
      resize.disconnect();
      sight.disconnect();
      mounted.abort();
      // Browsers allow few contexts per page: give it back, unless React is only running the effect again.
      setTimeout(() => node.isConnected || gl?.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  /** Where the pointer is, with the lawn as a circle of radius 1. */
  function locate(e: MouseEvent) {
    const box = root.current!.getBoundingClientRect();
    const zoom = (box.width / root.current!.offsetWidth) * live.current.radius;
    return { x: (e.clientX - box.left - box.width / 2) / zoom, y: (e.clientY - box.top - box.height / 2) / zoom };
  }
  function under({ x, y }: Spot) {
    const depths = live.current.disks.map((d) => Math.hypot(d.x - x, d.y - y) - Math.max(d.r, 0.12));
    const nearest = depths.indexOf(Math.min(...depths));
    return depths[nearest] < 0 ? nearest : -1;
  }
  /** Moves one disk, and nudges aside those it would cover. */
  function move(index: number, x: number, y: number) {
    const state = live.current;
    const disk = state.disks[index];
    const far = Math.max(1, Math.hypot(x, y) / (1 - (DISK + 6) / state.radius));
    Object.assign(disk, { homeX: x / far, homeY: y / far });
    if (state.held) Object.assign(disk, { x: disk.homeX, y: disk.homeY, vx: 0, vy: 0 });
    const apart = (2 * DISK + 4) / state.radius;
    for (const d of state.disks) {
      const [dx, dy] = [d.homeX - disk.homeX, d.homeY - disk.homeY];
      const gap = Math.hypot(dx, dy) || 0.001;
      if (d === disk || gap >= apart) continue;
      d.homeX = disk.homeX + (dx / gap) * apart;
      d.homeY = disk.homeY + (dy / gap) * apart;
    }
    state.stirred = true;
    state.wake();
  }
  function onPointerDown(e: PointerEvent<HTMLElement>, i: number) {
    // A press whose disk left the list never ends by itself.
    if (e.button !== 0 || names.includes(press.current?.name ?? "")) return;
    const [{ x, y }, disk] = [locate(e), live.current.disks[i]];
    press.current = { id: e.pointerId, name: names[i], dx: disk.x - x, dy: disk.y - y };
    live.current.moved = false;
    setActiveName(names[i]);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  }
  function onPointerMove(e: PointerEvent) {
    const p = press.current;
    const here = locate(e);
    if (!p) return e.pointerType === "mouse" && setActiveName(names[under(here)] ?? "");
    const index = names.indexOf(p.name);
    if (p.id !== e.pointerId || index < 0) return;
    const state = live.current;
    const [x, y, disk] = [here.x + p.dx, here.y + p.dy, state.disks[index]];
    state.moved ||= Math.hypot(x - disk.x, y - disk.y) * state.radius > 3;
    if (!state.moved) return;
    state.held = p.name;
    move(index, x, y);
  }
  function release(e: PointerEvent) {
    if (press.current?.id !== e.pointerId) return;
    press.current = null;
    live.current.held = "";
  }
  function onKeyDown(e: KeyboardEvent, index: number) {
    const [x, y] = { ArrowRight: [1, 0], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowUp: [0, -1] }[e.key] ?? [0, 0];
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "Escape") setActiveName("");
    if (!x && !y) return;
    e.preventDefault();
    const { disks, radius } = live.current;
    if (e.shiftKey) return move(index, disks[index].homeX + (x * 8) / radius, disks[index].homeY + (y * 8) / radius);
    const next = (index + x + y + list.length) % list.length;
    root.current!.querySelectorAll<HTMLElement>("[data-disk] button")[next].focus();
  }

  const read = list[active];
  const say = (d: HaloItem) => d.value.toLocaleString("en-US") + (unit && " " + unit);
  return (
    <div className="hlo-stage">
      <style>{`
.hlo-stage{position:relative;width:100%;height:100%;--ink:light-dark(#17181a,#fff);--slab:light-dark(#fff,#262626);font:400 13px/16px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;color:var(--ink);-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.hlo-lawn{position:absolute;inset:0;overflow:hidden}
.hlo-lawn canvas{position:absolute;left:50%;top:50%;translate:-50% -50%;color:light-dark(#000,#fff);transition:color 1ms!important;pointer-events:none}
.hlo-lawn [data-disk]{position:absolute;isolation:isolate;left:50%;top:50%;width:0;height:0}
.hlo-lawn button{appearance:none;position:absolute;left:-${DISK}px;top:-${DISK}px;width:${2 * DISK}px;height:${2 * DISK}px;margin:0;padding:0;border:0;border-radius:50%;background:light-dark(#2c2a28,#efe9dc);color:light-dark(#f4f1ea,#211f1d);font:500 11px/${2 * DISK}px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;text-align:center;cursor:grab;touch-action:none;outline:none;-webkit-tap-highlight-color:transparent}
.hlo-lawn button::before{content:"";position:absolute;z-index:-1;inset:-1.5px;border-radius:50%;background:light-dark(#f4f1ea,#211f1d)}
.hlo-lawn button::after{content:"";position:absolute;inset:-9px;border-radius:50%}
.hlo-lawn button:active{cursor:grabbing}
.hlo-lawn button:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:0}
.hlo-lawn [data-disk] span{position:absolute;top:${DISK + 1}px;left:0;translate:-50%;font-size:12px;line-height:14px;font-variant-numeric:tabular-nums;white-space:nowrap;pointer-events:none;transition:opacity 160ms}
/* Without WebGL2, or while its context is lost: plain circles of the same area. */
.hlo-lawn[data-flat] canvas{visibility:hidden}
.hlo-lawn[data-flat]::before,.hlo-lawn[data-flat] [data-disk]::before{content:"";position:absolute;left:50%;top:50%;width:calc(2*var(--r,var(--lawn)));aspect-ratio:1;translate:-50% -50%;border-radius:50%;background:color-mix(in srgb,var(--ink) 14%,transparent)}
.hlo-lawn[data-flat] [data-disk] span{opacity:1!important}
/* The reading starts at its indent, and moves left when a long name needs the room. */
.hlo-tip{position:absolute;left:4px;display:flex;pointer-events:none;white-space:nowrap}
.hlo-tip::before{content:"";flex:0 999 var(--indent)}
.hlo-tip div{min-width:0}
.hlo-tip div>*{display:block;overflow:hidden;text-overflow:ellipsis}
.hlo-tip b{font-size:16px;line-height:20px;font-weight:500;letter-spacing:-.01em}
.hlo-tip i{font-style:normal;font-size:14px;line-height:20px;font-weight:500;letter-spacing:-.01em}
.hlo-tip span{color:color-mix(in srgb,var(--ink) 72%,var(--slab));font-variant-numeric:tabular-nums}
.hlo-stage table{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.hlo-stage th{font:inherit}
`}</style>
      <div
        ref={root}
        className="hlo-lawn"
        role="group"
        aria-label={title}
        onPointerMove={onPointerMove}
        onPointerLeave={(e) => e.pointerType === "mouse" && !press.current && setActiveName("")}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={(e) => {
          if ((e.target as Element).closest("button")) return;
          const index = under(locate(e));
          setActiveName(names[index] ?? "");
          if (index >= 0) onSelect?.(list[index], index);
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {list.map((d, i) => (
          <div data-disk="" key={names[i]}>
            <span aria-hidden="true">{d.value.toLocaleString("en-US")}</span>
            <button
              type="button"
              tabIndex={i === Math.max(0, names.indexOf(lastName)) ? 0 : -1}
              aria-label={`${d.label}, ${say(d)}`}
              onFocus={() => {
                setLastName(names[i]);
                setActiveName(names[i]);
              }}
              onBlur={() => setActiveName("")}
              onKeyDown={(e) => onKeyDown(e, i)}
              onPointerDown={(e) => onPointerDown(e, i)}
              onClick={(e) => (e.detail === 0 || !live.current.moved) && onSelect?.(d, i)}
            >
              {d.code?.slice(0, 2) ?? shorten(d.label)}
            </button>
          </div>
        ))}
        <div ref={tip} className="hlo-tip" aria-hidden="true">
          <div>
            {read ? <b>{read.label}</b> : <i>{title}</i>}
            {read && <span>{say(read)}</span>}
          </div>
        </div>
      </div>
      <table>
        <caption>{title}</caption>
        <tbody>
          {list.map((d, i) => (
            <tr key={names[i]}>
              <th scope="row">{d.label}</th>
              <td>{say(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
