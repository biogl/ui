import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

export const meta = {
  title: "Tendril",
  gesture: "press",
  tags: ["plant", "tendril", "climbing", "tabs"],
  caption: "Once a tendril has gripped a support, it coils into helices of opposite handedness, joined where the turning flips.",
  author: { name: "Pierre Natiez", url: "https://x.com/tieepie", avatar: "https://unavatar.io/x/tieepie" },
  ground: "dark",
  duration: 9500,
};
export const scene = { width: 336, height: 252 };
export const demo = [
  ["wait", 900], ["click", 0.8, 0.3], ["wait", 2100], ["click", 0.245, 0.3], ["wait", 2100], ["click", 0.52, 0.3], ["move", 0.6, 0.93, 700], ["wait", 1500],
];
export const params = {
  tint: { color: "#6fae45" },
  tip: { color: "#a52d4a" },
  coils: { value: 10, min: 6, max: 12, step: 1 },
  thickness: { value: 3.6, min: 2.8, max: 4.2, step: 0.2 },
  width: { value: 290, min: 280, max: 420, step: 5 },
  speed: { value: 1, min: 0.5, max: 1.6, step: 0.1 },
};

type Point = [number, number, number]; // x and y on the page, z toward the reader
type Ring = { x: number; y: number; a: number }; // the word: its middle, and half the width of the ring around it
type Vine = Ring & { held: number; vx: number; wrap: number; coil: number; vc: number; time: number };

const TAU = Math.PI * 2;
const STEP = 1 / 240;
const GRAIN = 0.65; // px between two samples along the tendril
const BANDS = 8; // strips of light and shade across it
const TONES = 40;
const PLACES = 48; // colors from the base to the tip
const EDGE = 22; // px of canvas around the tabs
const RULE = 65; // px from the middle of the words down to the line
const TALL = 17; // half the height of the ring, seen in perspective
const ENTRY = 0.21; // where the tendril meets the ring, in turns: in front, a little to the right
const WINDS = 2.2; // turns around the word
const FRONT = 3; // px toward the reader from which a turn shades the others
const LIGHT = [-0.42, -0.7, 0.58];

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (from: number, to: number, v: number) => {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Any CSS colors as red, green and blue from 0 to 1: painted side by side, then read back. */
function channels(...colors: string[]) {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  colors.forEach((color, i) => {
    c.fillStyle = color;
    c.fillRect(i, 0, 1, 1);
  });
  const { data } = c.getImageData(0, 0, colors.length, 1);
  return colors.map((_, i) => Array.from(data.slice(i * 4, i * 4 + 3), (v) => v / 255));
}

/** One color from its deep shade to its reflection, in oklab. */
function tones(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => v ** 2.2);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  const light = clamp(0.2105 * l + 0.7936 * m - 0.0041 * s, 0.48, 0.8);
  const [u, v] = [1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
  return Array.from({ length: TONES }, (_, i) => {
    const t = i / (TONES - 1);
    const strong = mix(0.5, 1, Math.sin(Math.PI * clamp(t * 0.9 + 0.06)));
    const turn = mix(0.2, -0.2, t); // shade leans cool, light leans warm
    return [mix(light * 0.5, mix(light, 1, 0.64), t ** 0.92), strong * (u * Math.cos(turn) - v * Math.sin(turn)), strong * (u * Math.sin(turn) + v * Math.cos(turn))];
  });
}

/** From oklab to #rrggbb, which a canvas reads much faster than any other notation. */
function hex([light, u, v]: number[]) {
  const l = (light + 0.3963377774 * u + 0.2158037573 * v) ** 3;
  const m = (light - 0.1055613458 * u - 0.0638541728 * v) ** 3;
  const s = (light - 0.0894841775 * u - 1.291485548 * v) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `#${rgb.map((c) => Math.round(clamp(c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055) * 255).toString(16).padStart(2, "0")).join("")}`;
}

/** Every color of the tendril: by place from base to tip, then by tone. */
function dye(tint: string, tip: string) {
  const [from, to] = channels(tint, tip).map(tones);
  return Array.from({ length: PLACES }, (_, p) => {
    const t = ramp(0.22, 0.82, p / (PLACES - 1));
    return from.map((c, i) => hex(c.map((v, k) => mix(v, to[i][k], t))));
  });
}

function even(path: Point[]) {
  const out = [path[0]];
  let left = GRAIN;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    for (; left <= long; left += GRAIN) out.push([0, 1, 2].map((k) => mix(a[k], b[k], left / long)) as Point);
    left -= long;
  }
  return out;
}

/** Before the near half of each turn is painted, it shades what already lies behind it, and nothing else. */
function castShade(c: CanvasRenderingContext2D, dots: Point[], thickness: number) {
  c.globalCompositeOperation = "source-atop";
  c.strokeStyle = "rgb(20 12 14/.17)";
  for (let i = 0; i < dots.length; i++) {
    if (dots[i][2] <= FRONT + 2) continue; // starts a little late, so its ends stay hidden
    const wide = mix(thickness, thickness * 0.24, i / dots.length);
    c.beginPath();
    for (; i < dots.length && dots[i][2] > FRONT + 2; i++) c.lineTo(dots[i][0] + 0.8, dots[i][1] + 1.4);
    for (const soft of [1.2, 2.8, 4.6]) {
      c.lineWidth = wide + soft;
      c.stroke();
    }
  }
  c.globalCompositeOperation = "source-over";
}

/** Paints the tendril as a round, tapered stem, the far parts first. */
function paint(c: CanvasRenderingContext2D, path: Point[], thickness: number, ink: string[][]) {
  const dots = even(path);
  const last = dots.length - 1;
  const order = Array.from({ length: last }, (_, i) => i).sort((i, j) => dots[i][2] - dots[j][2]);
  const line = (x: number, y: number, x2: number, y2: number, wide: number, color: string) => {
    c.lineWidth = wide;
    c.strokeStyle = color;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x2, y2);
    c.stroke();
  };
  let cast = false;
  for (const i of order) {
    const [[x, y, z], [x2, y2]] = [dots[i], dots[i + 1]];
    const [before, after] = [dots[Math.max(0, i - 1)], dots[Math.min(last, i + 2)]];
    const [dx, dy, dz] = [after[0] - before[0], after[1] - before[1], after[2] - before[2]];
    const flat = Math.hypot(dx, dy) || 1e-4;
    const long = Math.hypot(flat, dz);
    const [tx, ty, rise, face] = [dx / flat, dy / flat, dz / long, flat / long];
    const place = i / last;
    const grown = mix(0.3, 1, ramp(0, 22, i * GRAIN)); // the line of the interface swells into a stem
    const wide = Math.max(0.7, mix(thickness, thickness * 0.24, place ** 0.85) * grown * (1 + 0.026 * clamp(z, -12, 12)));
    if (z > FRONT && !cast) {
      cast = true;
      castShade(c, dots, thickness);
    }
    c.globalAlpha = ramp(-2, 12, i * GRAIN);
    const shades = ink[Math.round(place * (PLACES - 1))];
    for (let k = 0; k < BANDS; k++) {
      const across = (2 * k + 1) / BANDS - 1;
      const up = Math.sqrt(1 - across * across);
      const lit = (-ty * across - tx * up * rise) * LIGHT[0] + (tx * across - ty * up * rise) * LIGHT[1] + up * face * LIGHT[2];
      const bounce = 0.12 * ramp(0.3, 0.8, -across * (tx * LIGHT[1] - ty * LIGHT[0]));
      const tone = 0.33 + 0.44 * lit + 0.3 * clamp(lit) ** 14 + bounce - 0.17 * clamp(-z / 11);
      const edge = (k / BANDS - 0.5) * wide;
      const far = Math.min(wide / 2, edge + (1.5 * wide) / BANDS); // runs under the next strip, so no seam shows
      const mid = (edge + far) / 2;
      line(x - ty * mid - tx * 0.35, y + tx * mid - ty * 0.35, x2 - ty * mid + tx * 0.35, y2 + tx * mid + ty * 0.35, far - edge, shades[Math.round(clamp(tone) * (TONES - 1))]);
    }
    c.globalAlpha = 1;
  }
}

/** The spring: a helix seen at an angle, along a curve. Halfway it flips and turns the other way. */
function spring(from: Point, lead: number, touch: Point, aim: number[], coils: number, coil: number): Point[] {
  const span = Math.hypot(touch[0] - from[0], touch[1] - from[1]);
  const [near, far] = [Math.min(34, span * 0.4), Math.min(60, span * 0.42)];
  const bones = [from, [from[0] + near, from[1] - lead], [touch[0] - aim[0] * far, touch[1] - aim[1] * far], touch];
  const axis = (s: number, k: number) => bones[0][k] * (1 - s) ** 3 + 3 * bones[1][k] * s * (1 - s) ** 2 + 3 * bones[2][k] * s * s * (1 - s) + bones[3][k] * s ** 3;
  const spots: number[][] = [];
  let long = 0;
  for (let i = 0; i <= 700; i++) {
    const spot = [axis(i / 700, 0), axis(i / 700, 1)];
    if (i) long += Math.hypot(spot[0] - spots[i - 1][0], spot[1] - spots[i - 1][1]);
    spots.push([...spot, long]);
  }
  const half = Math.min(coils * 7.8 * mix(0.62, 1, clamp(span / 120)) * mix(1, 1.25, ramp(130, 330, span)), long * 0.72) / 2;
  const gone = Math.min(2.1, long / 2 / half); // where the stem is back on the curve
  return spots.map(([x, y, d], i) => {
    const v = (d - long / 2) / half; // -1 where the coils start, 0 at the flip, 1 where they end
    const [a, b] = [spots[Math.max(0, i - 6)], spots[Math.min(700, i + 6)]];
    const flat = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, ty] = [(b[0] - a[0]) / flat, (b[1] - a[1]) / flat];
    const away = Math.hypot(v, 0.07) - 0.07;
    const wound = away < 0.8 ? away : 0.8 + 0.25 * (1 - (1 - clamp((away - 0.8) / 0.5)) ** 2);
    // Each half ends on the rim of its last coil, moving forward, so the stem leaves without a bend.
    const turn = (wound / 1.05) * (Math.floor(coils / 2) * TAU + (v < 0 ? -TAU : TAU) / 4) * coil;
    const radius = mix(mix(8.5, 11, clamp(span / 110)), 6, clamp(v / 2 + 0.5)) * Math.min(1.1, coil) * ramp(gone, 0.85, Math.abs(v));
    const [along, off] = [-0.3 * radius * Math.cos(turn), radius * Math.sin(turn)];
    return [x + tx * along - ty * off, y + ty * along + tx * off, radius * Math.cos(turn) + touch[2] * ramp(0.6, 1, i / 700)];
  });
}

/** The whole tendril: out of the line, through the spring, around the word, to a hook that always turns the same way. */
function shape(vine: Vine, ground: number, coils: number): Point[] {
  const { a, coil, vc, time } = vine;
  const wrap = ramp(0, 1, vine.wrap);
  const free = 1 - ramp(0, 0.24, vine.wrap);
  // A free tip sweeps the air in small circles until it touches something.
  const x = vine.x + free * 8 * Math.sin(time * 10) - vc * 0.3;
  const y = vine.y + 2.5 + free * (19 + 4 * Math.cos(time * 10)) + vc * 0.25;
  const tilt = Math.min(0.04, 1.2 / a);
  const ring = (turn: number, grow = 1): Point => {
    const angle = (ENTRY - turn) * TAU;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return [x + a * grow * cos, y + TALL * grow * sin + 3.4 * (0.8 - turn) - tilt * a * cos, 10 * sin];
  };
  const [touch, next] = [ring(0), ring(0.004)];
  const flat = Math.hypot(next[0] - touch[0], next[1] - touch[1]);
  const lead = clamp(vc * 0.9, -4, 6); // the pull lifts the stem where it leaves the line
  const path: Point[] = [[0, ground, 0], ...spring([14, ground, 0], lead, touch, [(next[0] - touch[0]) / flat, (next[1] - touch[1]) / flat], coils, coil)];
  const wound = wrap * WINDS;
  for (let i = 1; i <= 360; i++) path.push(ring((wound * i) / 360));
  // What is not wound yet follows the ring from a little further out, and closes on it.
  const loose = mix(0.06, 0.17, ramp(0, 0.3, 1 - wrap));
  const open = mix(0.13, 0.34, ramp(0, 0.15, 1 - wrap)) + 0.08 * free * Math.sin(time * 10 + 1);
  for (let i = 1; i <= 40; i++) path.push(ring(wound + (loose * i) / 40, 1 + open * (i / 40) ** 2));
  let [px, py, pz] = path[path.length - 1];
  const [bx, by] = path[path.length - 2];
  let heading = Math.atan2(py - by, px - bx);
  for (let i = 0; i < 36; i++) {
    heading -= mix(0.05, 0.21, i / 36);
    px += Math.cos(heading) * 0.45;
    py += Math.sin(heading) * 0.45;
    path.push([px, py, pz]);
  }
  return path;
}

/** One small step of time: let go, search, touch, wind up, and only then coil to pull. */
function live(vine: Vine, active: number, to: Ring) {
  vine.time += STEP;
  if (vine.held !== active) {
    vine.wrap = Math.max(0, vine.wrap - STEP / 0.24);
    if (!vine.wrap) vine.held = -1;
  } else vine.wrap = Math.min(1, vine.wrap + STEP / 0.42);
  if (vine.held < 0 || vine.held === active) {
    vine.vx += ((to.x - vine.x) * 190 - vine.vx * 25) * STEP;
    vine.x += vine.vx * STEP;
    vine.a += (to.a - vine.a) * STEP * 14;
    vine.y += (to.y - vine.y) * STEP * 14;
    if (Math.abs(to.x - vine.x) < 5) vine.held = active;
  }
  const pull = vine.held === active && vine.wrap > 0.62 ? 1 : 0.04;
  vine.vc += ((pull - vine.coil) * 170 - vine.vc * (pull < 1 ? 26 : 11)) * STEP;
  vine.coil += vine.vc * STEP;
  return vine.wrap < 1 || Math.abs(vine.vc) + Math.abs(1 - vine.coil) + Math.abs(to.x - vine.x) > 0.004;
}

const settled = (held: number, to: Ring): Vine => ({ ...to, held, vx: 0, wrap: 1, coil: 1, vc: 0, time: 0 });

export type TendrilItem = { value: string; label: string; content: ReactNode };

const ITEMS: TendrilItem[] = [
  { value: "light", label: "Light", content: <p className="tendril-note"><b>Bright, out of direct sun</b>An east window works well.</p> },
  { value: "water", label: "Water", content: <p className="tendril-note"><b>When the top of the soil is dry</b>Less often in winter.</p> },
  { value: "soil", label: "Soil", content: <p className="tendril-note"><b>Loose, with bark for drainage</b>Repot when roots fill the pot.</p> },
];

type Props = {
  /** The tabs stay on one line, which scrolls sideways when it has no room for them. */
  items?: TendrilItem[];
  /** The open tab. Leave it out to let the tabs keep their own. */
  value?: string;
  /** The tab that is open at first: the first one if you leave it out. */
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** What the tabs are about, for screen readers. */
  label?: string;
  /** Color at the base: any CSS color. */
  tint?: string;
  /** Color at the tip: any CSS color. */
  tip?: string;
  /** Turns in the spring, on both sides of the flip. */
  coils?: number;
  /** Thickness of the tendril at its base, in px. */
  thickness?: number;
  /** Width of the line, in px. It grows with the tabs, but never wider than the room it has. */
  width?: number;
  speed?: number;
};

export default function Tendril({
  items = ITEMS,
  value,
  defaultValue = items === ITEMS ? "water" : undefined,
  onChange,
  label = items === ITEMS ? "Plant care" : undefined,
  tint = "#6fae45",
  tip = "#a52d4a",
  coils = 10,
  thickness = 3.6,
  width = 290,
  speed = 1,
}: Props) {
  const [own, setOwn] = useState({ value: defaultValue ?? items[0]?.value });
  const active = Math.max(0, items.findIndex((item) => item.value === (value ?? own.value)));
  const words = JSON.stringify(items.map((item) => [item.value, item.label]));
  const id = useId();
  const tabs = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const asked = useRef(active); // two clicks can come before React renders
  const look = useRef({ active, coils, thickness, speed });
  const refresh = useRef(() => {});

  useEffect(() => {
    asked.current = active;
  });

  useEffect(() => {
    look.current = { active, coils, thickness, speed };
    refresh.current();
  }, [active, tint, tip, coils, thickness, speed]);

  useEffect(() => {
    const [list, node] = [tabs.current!, canvas.current!];
    const bar = list.closest(".tendril-bar")!;
    const c = node.getContext("2d")!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const style = getComputedStyle(node);
    let vine: Vine | undefined;
    let ink: { key: string; colors: string[][] } | undefined;
    let [frame, last, spare, shown, seen] = [0, 0, 0, -1, true];

    const word = (): Ring | undefined => {
      const text = list.children[look.current.active]?.firstElementChild as HTMLElement | undefined;
      if (!text) return;
      const half = text.offsetWidth / 2;
      const x = text.offsetLeft - EDGE + half;
      return { x: style.direction === "rtl" ? list.offsetWidth - x : x, y: text.offsetTop - EDGE + text.offsetHeight / 2, a: clamp(half * 1.46, half + 12, half + clamp(half * 0.18, 20, 38)) };
    };
    const draw = () => {
      const [w, h] = [node.clientWidth, node.clientHeight];
      if (!w) return;
      const { coils, thickness } = look.current;
      const [from, to] = [style.borderTopColor, style.borderBottomColor];
      if (ink?.key !== from + to) ink = { key: from + to, colors: dye(from, to) };
      const scale = Math.min(2 * clamp(devicePixelRatio, 1, 2), 16000 / w); // drawn finer than the screen, so thin stems stay clean
      if (node.width !== Math.round(w * scale) || node.height !== Math.round(h * scale)) [node.width, node.height] = [Math.round(w * scale), Math.round(h * scale)];
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, node.width, node.height);
      if (style.direction === "rtl") c.setTransform(-scale, 0, 0, scale, (w - EDGE) * scale, EDGE * scale);
      else c.setTransform(scale, 0, 0, scale, EDGE * scale, EDGE * scale);
      if (vine) paint(c, shape(vine, vine.y + RULE, coils), thickness, ink.colors);
    };
    const reveal = (behavior: ScrollBehavior) => {
      shown = look.current.active;
      const tab = list.children[shown] as HTMLElement | undefined;
      if (!tab) return;
      const rtl = style.direction === "rtl";
      const gap = bar.clientWidth - tab.offsetWidth; // a tab wider than the room shows its start
      const left = tab.offsetLeft - (gap > 0 ? gap / 2 : rtl ? gap : 0);
      bar.scrollTo({ left: rtl ? left + bar.clientWidth - bar.scrollWidth : left, behavior });
    };
    const settle = () => {
      const to = word();
      vine = to && settled(look.current.active, to);
    };
    const tick = (now: number) => {
      frame = 0;
      spare += Math.min(0.05, (now - last) / 1000) * look.current.speed;
      last = now;
      const to = word();
      if (!vine || !to) return;
      let busy = !calm.matches;
      for (; spare >= STEP && busy; spare -= STEP) busy = live(vine, look.current.active, to);
      if (!busy) settle();
      draw();
      if (busy && seen) frame = requestAnimationFrame(tick);
    };
    const run = () => {
      const { active } = look.current;
      if (!vine || calm.matches) settle();
      if (shown !== active) reveal(calm.matches ? "instant" : "smooth");
      if (frame) return;
      if (!vine || (vine.held === active && vine.wrap === 1 && !vine.vc)) return draw();
      if (!seen) return;
      [last, spare] = [performance.now(), 0];
      frame = requestAnimationFrame(tick);
    };
    refresh.current = run;
    const place = () => {
      settle();
      reveal("instant");
      draw();
    };
    const restyle = (e: TransitionEvent) => (e.propertyName === "border-left-color" ? place() : draw()); // the reading direction, or a color
    const resize = new ResizeObserver(place);
    for (const part of [node, bar, ...list.children]) resize.observe(part);
    const sight = new IntersectionObserver((entries) => {
      const before = seen;
      seen = entries[entries.length - 1].isIntersecting;
      if (seen && !before) run();
    });
    sight.observe(node);
    node.addEventListener("transitionend", restyle);
    node.addEventListener("contextrestored", draw);
    return () => {
      cancelAnimationFrame(frame);
      refresh.current = () => {};
      resize.disconnect();
      sight.disconnect();
      node.removeEventListener("transitionend", restyle);
      node.removeEventListener("contextrestored", draw);
    };
  }, [words]);

  const open = (next: number) => {
    if (next === asked.current) return;
    asked.current = next;
    setOwn({ value: items[next].value });
    onChange?.(items[next].value);
  };
  const press = (e: MouseEvent<HTMLElement>, next: number) => {
    if (e.isTrusted) e.currentTarget.focus({ preventScroll: true }); // Safari does not focus a pressed button
    open(next);
  };
  const type = (e: KeyboardEvent<HTMLElement>) => {
    const all = Array.from(e.currentTarget.children) as HTMLElement[];
    const [at, ahead] = [all.indexOf(e.target as HTMLElement), getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1];
    const keys: Record<string, number> = { ArrowRight: at + ahead, ArrowLeft: at - ahead, Home: 0, End: -1 };
    if (!(e.key in keys) || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    const next = (keys[e.key] + all.length) % all.length;
    all[next].focus({ preventScroll: true });
    open(next);
  };

  return (
    <div className="tendril" style={{ "--tendril-width": `${width}px` } as CSSProperties}>
      <style>{CSS}</style>
      <div className="tendril-body">
        <div className="tendril-bar">
          <div className="tendril-row">
            <div ref={tabs} className="tendril-tabs" role="tablist" aria-label={label} onKeyDown={type}>
              {items.map((item, i) => (
                <button key={item.value} type="button" role="tab" id={`${id}tab${i}`} aria-controls={`${id}panel${i}`} aria-selected={i === active} tabIndex={i === active ? 0 : -1} onClick={(e) => press(e, i)}>
                  <span dir="auto">{item.label}</span>
                </button>
              ))}
            </div>
            <canvas ref={canvas} aria-hidden="true" style={{ borderTopColor: tint, borderBottomColor: tip }} />
          </div>
        </div>
        <div className="tendril-panels">
          {items.map((item, i) => (
            <div key={item.value} role="tabpanel" id={`${id}panel${i}`} aria-labelledby={`${id}tab${i}`} tabIndex={0} data-open={i === active || undefined}>{item.content}</div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Only the colors of the canvas borders are used, never their width: they turn any CSS color into one the drawing can read, and their short transition tells when it changes.
const CSS = `
.tendril{--tendril-text:light-dark(#17181a,#fff);--tendril-focus:light-dark(#2231dd,#8c9bff);display:grid;grid-template-columns:minmax(0,1fr);place-items:center;width:100%;min-width:0;height:100%;color:var(--tendril-text);font:400 13px/18px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.tendril-body{width:max-content;min-width:min(var(--tendril-width) + ${EDGE * 2}px,100%);max-width:100%}
.tendril-bar{margin:-${EDGE}px 0 -${RULE + 12}px;overflow:auto hidden;scrollbar-width:none;pointer-events:none}
.tendril-bar::-webkit-scrollbar{display:none}
.tendril-row{position:relative;min-width:min-content;padding:${EDGE}px ${EDGE}px ${RULE + 12}px}
.tendril-row::before{content:"";position:absolute;top:${EDGE + RULE + 21}px;left:${EDGE}px;right:${EDGE}px;height:1px;background:color-mix(in srgb,var(--tendril-text) 18%,transparent)}
.tendril-row>canvas{position:absolute;top:0;left:0;width:100%;height:100%;max-width:none;border-color:#6fae45 #6fae45 #a52d4a;transition:border-color 1ms!important;filter:drop-shadow(0 2px 2px rgb(20 12 14/.2))}
.tendril-row>canvas:dir(rtl){border-left-color:#000}
.tendril-tabs{position:static;display:flex;justify-content:space-between;padding-inline:4px 6px}
.tendril-tabs>button{position:static;height:44px;margin:0;padding:0 13px;border:0;background:none;color:color-mix(in srgb,var(--tendril-text) 58%,transparent);font:inherit;font-size:16px;font-weight:500;letter-spacing:-.01em;white-space:nowrap;cursor:pointer;pointer-events:auto;transition:color .16s;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.tendril-tabs>button:hover,.tendril-tabs>[aria-selected=true]{color:var(--tendril-text)}
.tendril-tabs>button:focus-visible{outline:none}
.tendril-tabs>button:focus-visible span{text-decoration:underline 2px var(--tendril-focus);text-underline-offset:4px}
.tendril-panels{display:grid;grid-template-columns:minmax(0,1fr);width:0;min-width:calc(100% - ${EDGE * 2}px);margin:58px min(${EDGE}px,50%) 0;overflow-wrap:anywhere}
.tendril-panels>div{grid-area:1/1;visibility:hidden;opacity:0;transition:none}
.tendril-panels>[data-open]{visibility:inherit;opacity:1}
.tendril-panels>:focus-visible{outline:2px solid var(--tendril-focus);outline-offset:4px;border-radius:2px}
.tendril-note{margin:0;color:color-mix(in srgb,var(--tendril-text) 66%,transparent)}
.tendril-note b{display:block;margin-bottom:2px;color:var(--tendril-text);font-size:14px;font-weight:500;letter-spacing:-.01em}
@media (prefers-reduced-motion:reduce){.tendril-tabs>button{transition:none}}
`;
