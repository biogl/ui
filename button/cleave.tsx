import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as Pointer,
} from "react";

export const meta = {
  title: "Cleave",
  gesture: "press",
  tags: ["cytokinesis", "confirm", "button"],
  caption:
    "A button that asks first, the way an animal cell divides: a furrow pinches it, then a thin bridge is cut.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 6600,
};
export const scene = { width: 336, height: 160 };
export const demo = [
  ["move", 0.5, 0.98, 0],
  ["move", 0.62, 0.55, 500],
  ["wait", 200],
  ["down"],
  ["wait", 110],
  ["up"],
  ["wait", 1300],
  ["move", 0.29, 0.55, 520],
  ["wait", 160],
  ["down"],
  ["wait", 100],
  ["up"],
  ["wait", 1500],
  ["move", 0.5, 0.98, 500],
  ["wait", 1100],
];
export const params = {
  tint: { color: "#ff6240" },
  gap: { value: 12, min: 8, max: 24, step: 2 },
  tension: { value: 0.5, min: 0, max: 1, step: 0.05 },
};

const HEIGHT = 48;
/** The answers share the button's surface, so they stand a little lower than it. */
const ANSWER_HEIGHT = 44;
const CANVAS_HEIGHT = 64;
/** Room on each side of the word, in the button and in an answer, then the least either accepts. */
const PADDING = 44;
const ANSWER_PADDING = 47;
const TIGHT = 12;
/** Width of the space between the two parts of the label. */
const WORD_SPACE = 4;
/** Where in the opening the bridge is cut. */
const CUT = 0.62;
/** How long the result stays, in ms. */
const HOLD = 1500;
/** Until then, a click on the answer that cannot be undone may be the end of a double click, in ms. */
const READY = 700;
/** Reach of the fillets where the bridge flares into each half, in px. */
const FLARE = 11;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function ramp(v: number, from: number, to: number) {
  const t = clamp((v - from) / (to - from));
  return t * t * (3 - 2 * t);
}
const settle = (v: number) => 1 - (1 - clamp(v)) ** 3;

type Side = "left" | "right";
type Sizes = { rest: number; open: number; gap: number; tension: number };
/** Everything the drawing depends on. Two capsules, the bridge between them, colors and words. */
type Pose = ReturnType<typeof resting>;

function resting({ rest }: Sizes) {
  return {
    leftStart: -rest,
    leftEnd: rest,
    leftRadius: HEIGHT / 2,
    rightStart: -rest,
    rightEnd: rest,
    rightRadius: HEIGHT / 2,
    /** Radius of the bridge, then how much of it is left once cut. */
    bridge: 6,
    tail: 1,
    /** Reach of the fusion between the two halves. */
    fusion: 20,
    /** Strength of the contractile ring. */
    ring: 0,
    /** Tint of the dangerous half, then of the whole button. */
    flood: 0,
    soak: 0,
    /** 0: words sit in the label, 1: each sits in the middle of its half. */
    ride: 0,
    label: 1,
    leftWord: 0,
    rightWord: 0,
    result: 0,
    /** A word that is already the right answer stays lit and just travels. */
    leftStay: 1,
    rightStay: 1,
  };
}

/** Radius that keeps the surface of the button constant while it stretches and splits. */
function sharedRadius(rest: number, reach: number, gap: number) {
  const corner = 4 - Math.PI;
  const full = HEIGHT / 2;
  const area = 4 * rest * full - corner * full * full;
  let r = full;
  for (let i = 0; i < 6; i++) {
    const notch =
      corner * r * r * clamp(1 + gap / (2 * r)) ** 3 + 2 * r * Math.max(0, gap);
    r = (area + corner * r * r + notch) / (4 * reach);
  }
  return r;
}

/** Stretch, pinch, hold a bridge, cut it, round up. */
function opening(p: number, sizes: Sizes): Pose {
  const { rest, open, gap, tension } = sizes;
  const stretched = 18 + 40 * tension;
  const after = settle((p - CUT) / (1 - CUT));
  const held = Math.max(rest + 20, open - 12);
  const reach = mix(mix(rest, held, ramp(p, 0, CUT)), open, after);
  const space = mix(mix(-58, stretched, ramp(p, 0.08, CUT)), gap, after);
  const thin = sharedRadius(rest, reach, space);
  const radius =
    p < CUT
      ? thin
      : mix(sharedRadius(rest, held, stretched), ANSWER_HEIGHT / 2, after);
  const word = ramp(p, 0.42, 0.68);
  return {
    ...resting(sizes),
    leftStart: -reach,
    leftEnd: -space / 2,
    leftRadius: radius,
    rightStart: space / 2,
    rightEnd: reach,
    rightRadius: radius,
    bridge: mix(7, 0.9, ramp(p, 0.2, CUT)) + 3 * after,
    tail: (1 - clamp((p - CUT) / 0.2)) ** 2,
    fusion: mix(20, Math.min(gap, 12), after),
    ring: ramp(p, 0.06, 0.3) * (1 - after),
    flood: ramp(p, 0.3, 0.9),
    ride: ramp(p, 0, 0.5),
    label: 1 - ramp(p, 0.08, 0.34),
    leftWord: word,
    rightWord: word,
  };
}

/** The chosen half takes the other one back in. */
function merging(
  p: number,
  sizes: Sizes,
  winner: Side,
  danger: boolean,
  joined: boolean,
): Pose {
  const { rest, open, gap } = sizes;
  const big = {
    inner: mix(gap / 2, -rest, ramp(p, 0, 0.85)),
    outer: mix(open, rest, ramp(p, 0.12, 1)),
    radius: mix(ANSWER_HEIGHT, HEIGHT, ramp(p, 0.3, 1)) / 2,
  };
  const small = {
    inner: mix(-gap / 2, 14, ramp(p, 0, 0.5)),
    outer: mix(-open, -rest + 30, ramp(p, 0, 0.66)),
    radius: mix(ANSWER_HEIGHT / 2, 9, ramp(p, 0.08, 0.66)),
  };
  const right = winner === "right";
  const chosen = 1 - ramp(p, 0.1, 0.4);
  const other = 1 - ramp(p, 0, 0.22);
  const arrive = ramp(p, 0.5, 0.85);
  const label = danger ? 0 : arrive;
  const leftWord = right ? other : chosen;
  const rightWord = right ? chosen : other;
  return {
    ...resting(sizes),
    leftStart: right ? small.outer : -big.outer,
    leftEnd: right ? small.inner : -big.inner,
    leftRadius: right ? small.radius : big.radius,
    rightStart: right ? big.inner : -small.inner,
    rightEnd: right ? big.outer : -small.outer,
    rightRadius: right ? big.radius : small.radius,
    bridge: 4,
    tail: joined ? 1 : 0,
    fusion:
      mix(Math.min(gap, 12), 22, ramp(p, 0, 0.12)) - 18 * ramp(p, 0.66, 0.9),
    flood: joined ? 0 : 1,
    soak: danger ? ramp(p, 0.45, 1) : 0,
    ride: danger ? 1 : 1 - ramp(p, 0.35, 0.5),
    label,
    leftWord,
    rightWord,
    result: danger ? arrive : 0,
    leftStay: Math.max(label, leftWord),
    rightStay: Math.max(label, rightWord),
  };
}

/** The result fades and the button takes its first color back. */
function draining(p: number, sizes: Sizes): Pose {
  const label = ramp(p, 0.4, 1);
  return {
    ...resting(sizes),
    soak: 1 - ramp(p, 0, 1),
    label,
    leftStay: label,
    rightStay: label,
    result: 1 - ramp(p, 0, 0.45),
  };
}

/** Distance from a point to a horizontal capsule. */
function capsule(x: number, y: number, start: number, end: number, r: number) {
  const a = start + r;
  const b = Math.max(a, end - r);
  const dx = x < a ? a - x : x > b ? x - b : 0;
  return (dx ? Math.sqrt(dx * dx + y * y) : y) - r;
}
/** Union with a fillet whose curvature stays continuous. */
function fuse(a: number, b: number, reach: number) {
  const h = reach - Math.abs(a - b);
  const low = a < b ? a : b;
  return h > 0 ? low - (h * h * h) / (6 * reach * reach) : low;
}

/** How far the tint has run from the furrow into the dangerous half, in px. */
function reachOfTint({ flood, leftStart, rightEnd }: Pose, danger: Side) {
  if (flood >= 1) return 1000;
  return flood * ((danger === "left" ? -leftStart : rightEnd) + 50) - 20;
}

type RGB = [number, number, number];
type Skin = { body: RGB; line: RGB; tint: RGB };

/** The pixels, the grain they carry, and what each one is worth in the current pose. */
function sheet(width: number, height: number) {
  const grain = new Float32Array(width * height);
  let seed = 7;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  for (let i = 0; i < grain.length; i++) grain[i] = random() + random() - 1;
  return {
    image: new ImageData(width, height),
    grain,
    distance: new Float32Array(grain.length / 2),
    belongs: new Float32Array(grain.length / 2),
  };
}

/** One membrane, computed pixel by pixel from its distance field: clean edges at any density. */
function paint(
  { image, grain, distance, belongs }: ReturnType<typeof sheet>,
  pose: Pose,
  danger: Side,
  winner: Side | null,
  { body, line, tint }: Skin,
  scale: number,
) {
  const { width, height, data } = image;
  const half = height / 2;
  const { leftStart, leftEnd, leftRadius, rightStart, rightEnd, rightRadius } =
    pose;
  const space = rightStart - leftEnd;
  const small = Math.min(leftRadius, rightRadius);
  // The fusion follows the depth of the furrow, so a whole button stays a plain capsule.
  const cut = Math.min(small, Math.max(0, small + space / 2));
  const depth = small - Math.sqrt(Math.max(0, small * small - cut * cut));
  const uneven = Math.abs(leftRadius - rightRadius);
  const fusion = Math.max(
    0.01,
    Math.min(pose.fusion, 3 * depth + 1.5 * uneven),
  );
  const furrow = (leftEnd + rightStart) / 2;
  const hidden = FLARE + pose.bridge + 2;
  const tip = (Math.max(0, space) / 2 + hidden) * pose.tail - hidden;
  const bridges: [number, number][] = [];
  if (pose.tail >= 1) {
    if (space > -2 * small) bridges.push([leftEnd - small, rightStart + small]);
  } else if (pose.tail > 0)
    bridges.push(
      [leftEnd - small, leftEnd + tip],
      [rightStart - tip, rightStart + small],
    );
  const sign = danger === "right" ? 1 : -1;
  const front = reachOfTint(pose, danger);
  // Nothing swells further than 6 px past the capsules: beyond, the sheet stays empty.
  const from = Math.min(leftStart, rightStart) - 6;
  const to = Math.max(leftEnd, rightEnd) + 6;
  const firstColumn = Math.max(0, Math.floor(from * scale + width / 2));
  const lastColumn = Math.min(width, Math.ceil(to * scale + width / 2));
  const tall = (Math.max(leftRadius, rightRadius) + 6) * scale;
  const firstRow = Math.max(0, Math.floor(half - tall));
  data.fill(0);
  for (let j = firstRow; j < half; j++) {
    const y = (half - j - 0.5) / scale;
    for (let i = firstColumn; i < lastColumn; i++) {
      const x = (i + 0.5 - width / 2) / scale;
      const l = capsule(x, y, leftStart, leftEnd, leftRadius);
      const r = capsule(x, y, rightStart, rightEnd, rightRadius);
      let d = fuse(l, r, fusion);
      for (const [start, end] of bridges)
        d = fuse(d, capsule(x, y, start, end, pose.bridge), FLARE);
      distance[j * width + i] = d;
      // Which half a point belongs to. Once an answer is chosen, its half takes what it covers.
      const side = (l - r) * sign;
      const own = winner ? 2 * (winner === "left" ? l : r) : Infinity;
      belongs[j * width + i] =
        winner === danger ? Math.max(side, -own) : Math.min(side, own);
    }
  }
  // The grain belongs to each half and leaves with it.
  const shiftLeft = Math.round((leftStart + leftEnd) * 0.5 * scale);
  const shiftRight = Math.round((rightStart + rightEnd) * 0.5 * scale);
  for (let j = firstRow; j < half; j++)
    for (let i = firstColumn; i < lastColumn; i++) {
      const at = j * width + i;
      let d = distance[at];
      if (d > 1.5) continue;
      if (d > -8) {
        const gx =
          (distance[at + (i < width - 1 ? 1 : 0)] -
            distance[at - (i ? 1 : 0)]) /
          2;
        const gy =
          (distance[at + (j < half - 1 ? width : 0)] -
            distance[at - (j ? width : 0)]) /
          (j && j < half - 1 ? 2 : 1);
        d /= Math.max(0.5, Math.hypot(gx, gy) * scale);
      }
      const cover = clamp(0.5 - d * scale);
      if (!cover) continue;
      const x = (i + 0.5 - width / 2) / scale;
      const inside = Math.max(0, -d);
      const near =
        pose.ring && Math.exp(-(((x - furrow) / 13) ** 2)) * pose.ring;
      const rim = 0.16 * clamp(1.4 - inside) + 0.035 * Math.exp(-inside / 3.5);
      // The contractile ring: a band of color that is densest at the membrane it pulls in.
      const ring = near && near * (0.3 + 0.9 * Math.exp(-inside / 5));
      const flow = (front - (x - furrow) * sign) / 14 + 0.5;
      const shift = x < furrow ? shiftLeft : shiftRight;
      for (const row of [j, height - 1 - j]) {
        const g =
          grain[row * width + ((((i - shift) % width) + width) % width)];
        const stain = Math.max(
          clamp(pose.soak * 2.4 - 0.7 + g * 0.7),
          clamp(ring + g * 0.5 * ring * (1.4 - ring)),
          clamp(flow + g * 0.7) *
            Math.min(1, pose.flood * 6) *
            clamp(0.5 + (belongs[at] + g * 4) / 8),
        );
        const px = (row * width + i) * 4;
        for (let c = 0; c < 3; c++) {
          const base = mix(body[c], tint[c], stain);
          const edge = mix(line[c], tint[c] * 0.45, stain);
          data[px + c] = mix(base, edge, rim) + g * 5;
        }
        data[px + 3] = cover * 255;
      }
    }
}

/** Stands in for your own request: it waits and always says yes. */
const pretend = () => new Promise<void>((done) => setTimeout(done, 700));

/** Splits the label where its two halves are most even, so each side leaves with its words. */
function halves(label: string) {
  const words = label.trim().split(/\s+/);
  const uneven = ([a, b]: string[]) => Math.abs(a.length - b.length);
  const [best = [words[0], ""]] = words
    .slice(1)
    .map((_, i) => [
      words.slice(0, i + 1).join(" "),
      words.slice(i + 1).join(" "),
    ])
    .sort((a, b) => uneven(a) - uneven(b));
  // Hebrew, Arabic and their neighbors start on the right.
  const rightToLeft = /^\P{L}*[\u0590-\u08ff\ufb1d-\ufefc]/u.test(label);
  return rightToLeft ? best.reverse() : best;
}

type Props = {
  /** Runs once the visitor confirms. Resolve when it is done, reject if it failed. */
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
  label?: string;
  cancelLabel?: string;
  confirmLabel?: string;
  pendingLabel?: string;
  doneLabel?: string;
  failedLabel?: string;
  /** Color of the answer that cannot be undone. */
  tint?: string;
  /** Space between the two answers, in px. */
  gap?: number;
  /** How far the bridge stretches before it is cut, 0 to 1. */
  tension?: number;
};
type Phase = "idle" | "open" | "busy";
type Outcome = "pending" | "done" | "failed";

export default function Cleave({
  onConfirm = pretend,
  onCancel,
  label = "Delete sample",
  cancelLabel = "Cancel",
  confirmLabel = "Delete",
  pendingLabel = "Deleting",
  doneLabel = "Deleted",
  failedLabel = "Try again",
  tint = "#ff6240",
  gap = 12,
  tension = 0.5,
}: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  // Kept once idle again, so the word does not change while it fades.
  const [outcome, setOutcome] = useState<Outcome>("pending");
  const [danger, setDanger] = useState<Side>("left");
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const safe = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [first, second] = halves(label);
  const open = phase === "open";
  const word = (side: Side) => (side === danger ? confirmLabel : cancelLabel);
  const result = {
    pending: pendingLabel,
    done: doneLabel,
    failed: failedLabel,
  }[outcome];

  const live = useRef({
    /** The current move, from 0 to 1. At 1 it is also the pose the button rests in. */
    shape: (_p: number, sizes: Sizes) => resting(sizes),
    pose: null as Pose | null,
    /** What the last move left behind when it was cut short: it fades into the next one. */
    offset: null as Pose | null,
    moving: false,
    seconds: 1,
    began: 0,
    seen: true,
    /** Same as the states, but true at once: two clicks can come before React renders. */
    phase: "idle" as Phase,
    danger: "left" as Side,
    winner: null as Side | null,
    split: false,
    waiting: false,
    /** Set when the focus has to move, true if it came from a click and shows no ring. */
    quiet: null as boolean | null,
    sizes: { rest: 90, open: 146, gap, tension } as Sizes,
    springs: {
      whole: { x: 0, v: 0, to: 0, stiffness: 620, damping: 21 },
      left: { x: 0, v: 0, to: 0, stiffness: 520, damping: 34 },
      right: { x: 0, v: 0, to: 0, stiffness: 520, damping: 34 },
    },
    refresh: () => {},
    wake: () => {},
  });

  useLayoutEffect(() => {
    const s = live.current;
    const node = canvas.current!;
    const box = root.current!;
    const stage = box.parentElement!;
    const ctx = node.getContext("2d", { willReadFrequently: true })!;
    const words = Array.from(box.querySelectorAll<HTMLElement>(".clv-word"));
    let paper: ReturnType<typeof sheet> | undefined;
    let skin: Skin;
    let colors = "";
    let onBody = "";
    let onTint = "";
    let scale = 0;
    let widths: number[] = [];
    let frame = 0;
    const labelWidth = () =>
      widths[0] + widths[1] + (widths[1] ? WORD_SPACE : 0);

    const measure = () => {
      const { gap, tension } = s.sizes;
      for (const w of words) w.style.maxWidth = "";
      widths = words.map((w) => w.offsetWidth);
      const limit = (i: number, most: number) => {
        if (widths[i] <= most) return;
        widths[i] = Math.max(0, Math.floor(most));
        words[i].style.maxWidth = widths[i] + "px";
      };
      const longest = () => 2 * Math.ceil(Math.max(widths[2], widths[3]) / 2);
      const wanted = Math.max(
        2 * Math.ceil(labelWidth() / 2) + 2 * PADDING,
        2 * (longest() + 2 * ANSWER_PADDING) + gap,
      );
      box.style.width = wanted + "px";
      // In a narrow place the padding goes first, then the ends of the words.
      const room = stage.clientWidth;
      const text = room - 2 * TIGHT - WORD_SPACE;
      if (labelWidth() > text + WORD_SPACE) {
        limit(0, Math.max(text / 2, text - widths[1]));
        limit(1, text - widths[0]);
      }
      const pad = (room: number, text: number, most: number) =>
        Math.floor(Math.min(most, Math.max(TIGHT, (room - text) / 2)));
      const rest =
        Math.ceil(labelWidth() / 2) + pad(room, labelWidth(), PADDING);
      const each = (box.clientWidth - gap) / 2;
      limit(2, each - 2 * TIGHT);
      limit(3, each - 2 * TIGHT);
      limit(4, 2 * rest - TIGHT);
      const answer = longest() + 2 * pad(each, longest(), ANSWER_PADDING);
      s.sizes = { rest, open: answer + gap / 2, gap, tension };
      box.style.setProperty("--rest", rest * 2 + "px");
      box.style.setProperty("--answer", answer + "px");
      const width = 2 * Math.ceil(Math.max(rest, s.sizes.open) + 9);
      scale = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
      const columns = 2 * Math.round((width * scale) / 2);
      const rows = 2 * Math.round((CANVAS_HEIGHT * scale) / 2);
      node.style.width = width + "px";
      node.style.marginLeft = -width / 2 + "px";
      if (paper?.image.width === columns && paper.image.height === rows) return;
      node.width = columns;
      node.height = rows;
      paper = sheet(columns, rows);
    };

    const read = (color: string): RGB => {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
      return [r, g, b];
    };
    /** Colors are read from the page, so any CSS color works. Says if one changed. */
    const recolor = () => {
      const { borderTopColor, outlineColor } = getComputedStyle(stage);
      onBody = getComputedStyle(box).color;
      const now = [borderTopColor, outlineColor, onBody].join();
      if (now === colors) return false;
      colors = now;
      skin = {
        body: read(outlineColor),
        line: read(onBody),
        tint: read(borderTopColor),
      };
      const [red, green, blue] = skin.tint.map((v) => (v / 255) ** 2.2);
      const light = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      onTint = light > 0.2 ? "#17181a" : "#fff";
      return true;
    };

    const draw = () => {
      const { whole, left, right } = s.springs;
      const pose = { ...s.pose! };
      pose.leftStart -= whole.x + left.x;
      pose.rightEnd += whole.x + right.x;
      pose.leftRadius += 0.7 * left.x - 0.16 * whole.x;
      pose.rightRadius += 0.7 * right.x - 0.16 * whole.x;
      if (pose.rightStart > pose.leftEnd) {
        pose.leftEnd += left.x;
        pose.rightStart -= right.x;
      }
      paint(paper!, pose, s.danger, s.winner, skin, scale);
      ctx.putImageData(paper!.image, 0, 0);

      const total = labelWidth();
      const leftAt = mix(
        (widths[0] - total) / 2,
        (pose.leftStart + Math.min(pose.leftEnd, 0)) / 2,
        pose.ride,
      );
      const rightAt = mix(
        (total - widths[1]) / 2,
        (pose.rightEnd + Math.max(pose.rightStart, 0)) / 2,
        pose.ride,
      );
      const leftward = s.danger === "left";
      const front = reachOfTint(pose, s.danger);
      const place = (i: number, x: number, shown: number) => {
        const { style } = words[i];
        const at = Math.round((x - widths[i] / 2) * scale) / scale;
        style.transform = `translate3d(${at}px,0,0)`;
        style.opacity = String(clamp(shown));
        // The word changes color where the front crosses it, letter by letter.
        const reached = pose.flood > 0 && leftward === (i % 2 === 0);
        const edge = (leftward ? -front : front) - at;
        const crossing = reached && edge > -4 && edge < widths[i] + 4;
        const past = reached && (leftward ? edge <= -4 : edge > 0);
        const inks = leftward ? [onBody, onTint] : [onTint, onBody];
        style.color = crossing
          ? "transparent"
          : past || pose.soak > 0.5 || i === 4
            ? onTint
            : onBody;
        style.backgroundImage = crossing
          ? `linear-gradient(90deg,${inks[0]} ${edge - 3}px,${inks[1]} ${edge + 3}px)`
          : "none";
      };
      const same = (i: number) =>
        words[i].textContent === words[i + 2].textContent;
      place(0, leftAt, same(0) ? pose.leftStay : pose.label);
      place(1, rightAt, same(1) ? pose.rightStay : pose.label);
      place(2, leftAt, same(0) ? 0 : pose.leftWord);
      place(3, rightAt, same(1) ? 0 : pose.rightWord);
      const start = Math.min(pose.leftStart, pose.rightStart);
      const end = Math.max(pose.leftEnd, pose.rightEnd);
      place(4, (start + end) / 2, pose.result);
    };

    s.refresh = () => {
      measure();
      recolor();
      if (!s.moving) s.pose = s.shape(1, s.sizes);
      draw();
    };

    s.wake = () => {
      if (frame || !s.seen) return;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let last = performance.now();
      const tick = (now: number) => {
        const dt = Math.min(0.034, Math.max(0, now - last) / 1000);
        last = now;
        let busy = s.waiting && !still;
        if (s.moving) {
          const t = still ? Infinity : Math.max(0, now - s.began) / 1000;
          const p = clamp(t / s.seconds);
          const next = s.shape(p, s.sizes);
          const left = Math.exp(-t / 0.06);
          for (const k of Object.keys(next) as (keyof Pose)[])
            next[k] += s.offset![k] * left;
          if (next.tail > 0.995) next.tail = 1;
          if (next.tail < 1 && !s.split) {
            // The bridge is cut: both halves are thrown outward.
            s.split = true;
            if (!still) s.springs.whole.v += 150;
          }
          s.pose = next;
          s.moving = p < 1 || left > 0.002;
          busy ||= s.moving;
        }
        if (s.waiting && !s.moving && !still)
          s.springs.whole.to = 1.6 * Math.sin((now - s.began) / 170);
        for (const spring of Object.values(s.springs)) {
          for (let i = 0; i < 4; i++) {
            const pull =
              spring.stiffness * (spring.to - spring.x) -
              spring.damping * spring.v;
            spring.v += (pull * dt) / 4;
            spring.x += (spring.v * dt) / 4;
          }
          const calm =
            Math.abs(spring.x - spring.to) < 0.01 && Math.abs(spring.v) < 0.2;
          if (still || calm) {
            spring.x = spring.to;
            spring.v = 0;
          } else busy = true;
        }
        draw();
        frame = busy && s.seen ? requestAnimationFrame(tick) : 0;
      };
      frame = requestAnimationFrame(tick);
    };

    const resize = new ResizeObserver(() => s.refresh());
    for (const node of [stage, ...words]) resize.observe(node);
    // Out of sight nothing is drawn; back in sight the move goes on.
    const sight = new IntersectionObserver((entries) => {
      const seen = entries[entries.length - 1].isIntersecting;
      if (seen === s.seen) return;
      s.seen = seen;
      s.wake();
    });
    sight.observe(box);
    // A theme can change on the page, in the system, or closer: there, the end of a transition tells.
    const theme = () => {
      if (recolor()) draw();
    };
    const page = new MutationObserver(theme);
    for (const node of [document.documentElement, document.body])
      page.observe(node, { attributes: true });
    const off = new AbortController();
    const { signal } = off;
    const system = matchMedia("(prefers-color-scheme: dark)");
    system.addEventListener("change", theme, { signal });
    stage.addEventListener("transitionend", theme, { signal });
    window.addEventListener("resize", s.refresh, { signal });
    // A lost graphics card empties the canvas.
    node.addEventListener("contextrestored", draw, { signal });
    return () => {
      off.abort();
      for (const observer of [resize, sight, page]) observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  useLayoutEffect(() => {
    const s = live.current;
    Object.assign(s.sizes, { gap, tension });
    s.refresh();
  }, [label, cancelLabel, confirmLabel, danger, tint, gap, tension]);

  function move(seconds: number, shape: (p: number, sizes: Sizes) => Pose) {
    const s = live.current;
    const start = shape(0, s.sizes);
    const offset = { ...s.pose! };
    for (const k of Object.keys(offset) as (keyof Pose)[])
      offset[k] -= start[k];
    const began = performance.now();
    Object.assign(s, { shape, seconds, offset, began, moving: true });
    s.wake();
  }
  function lean(side: Side | "whole", to: number) {
    const s = live.current;
    if (s.springs[side].to === to) return;
    s.springs[side].to = to;
    s.wake();
  }
  function enter(next: Phase, quiet: boolean | null) {
    Object.assign(live.current, { phase: next, quiet });
    setPhase(next);
  }
  // Focus given back after a click shows no ring: it comes with the first key.
  useLayoutEffect(() => {
    const { quiet } = live.current;
    if (quiet === null) return;
    live.current.quiet = null;
    root.current!.toggleAttribute("data-quiet", quiet);
    (phase === "open" ? safe : trigger).current!.focus({ preventScroll: true });
  }, [phase]);

  function ask(e: MouseEvent<HTMLButtonElement>) {
    const s = live.current;
    // The end of a double click on Cancel does not ask again.
    if (s.phase !== "idle" || e.detail > 1) return;
    // The safe answer always forms under the finger, and the other one waits a moment: a second tap cannot confirm.
    const box = e.currentTarget.getBoundingClientRect();
    const pressedLeft = e.detail > 0 && e.clientX < box.left + box.width / 2;
    s.danger = pressedLeft ? "right" : "left";
    s.split = false;
    s.winner = null;
    lean("whole", 0);
    setDanger(s.danger);
    enter("open", e.detail > 0);
    move(0.74 + 0.24 * tension, opening);
  }
  function join(winner: Side, confirmed: boolean) {
    const s = live.current;
    const joined = !s.split;
    s.winner = winner;
    s.springs.left.to = s.springs.right.to = 0;
    move(joined ? 0.36 : 0.5, (p, sizes) =>
      merging(p, sizes, winner, confirmed, joined),
    );
    s.split = true;
  }
  /** `quiet` as in `live`: null leaves the focus where the visitor put it. */
  function cancel(quiet: boolean | null) {
    const s = live.current;
    if (s.phase !== "open") return;
    join(s.danger === "left" ? "right" : "left", false);
    enter("idle", quiet);
    onCancel?.();
  }
  async function confirm(quiet: boolean) {
    const s = live.current;
    if (s.phase !== "open") return;
    join(s.danger, true);
    s.waiting = true;
    setOutcome("pending");
    enter("busy", quiet);
    let next: Outcome = "done";
    try {
      await onConfirm();
    } catch {
      next = "failed";
    }
    s.waiting = false;
    if (!root.current) return;
    lean("whole", 0);
    setOutcome(next);
  }
  useEffect(() => {
    if (phase !== "busy" || outcome === "pending") return;
    const timer = setTimeout(() => {
      live.current.pose!.flood = 0;
      move(0.42, draining);
      enter("idle", null);
    }, HOLD);
    return () => clearTimeout(timer);
  }, [phase, outcome]);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!e.composedPath().includes(root.current!)) cancel(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel(false);
    };
    const off = new AbortController();
    document.addEventListener("pointerdown", away, { signal: off.signal });
    document.addEventListener("keydown", escape, { signal: off.signal });
    return () => off.abort();
  });

  const pull = (side: Side | "whole", over: number, down: number) => {
    const release = () => lean(side, 0);
    const hover = (e: Pointer) =>
      e.pointerType === "mouse" && !e.buttons && lean(side, over);
    return {
      onPointerEnter: hover,
      onPointerMove: hover,
      onPointerDown: () => lean(side, down),
      onPointerUp: release,
      onPointerLeave: release,
    };
  };

  return (
    <div className="clv-stage" style={{ borderColor: tint }}>
      <style>{`
.clv-stage{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;width:100%;height:100%;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.01em;-webkit-font-smoothing:antialiased;outline-color:light-dark(#17181a,#f7f6f4);transition:border-color 1ms,outline-color 1ms}
.clv-root{position:relative;display:grid;place-items:center;direction:ltr;max-width:calc(100% - 16px);height:${HEIGHT}px;color:light-dark(#fff,#17181a);user-select:none;-webkit-user-select:none}
.clv-root,.clv-root *{transition:none}
.clv-root>*{grid-area:1/1}
.clv-root canvas{position:absolute;left:50%;top:${(HEIGHT - CANVAS_HEIGHT) / 2}px;max-width:none;height:${CANVAS_HEIGHT}px;pointer-events:none}
.clv-root button{appearance:none;box-sizing:border-box;margin:0;padding:0;border:0;background:none;border-radius:999px;font:inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.clv-root:focus,.clv-root button:focus{outline:none}
.clv-root:not([data-quiet]) button:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
.clv-ask{width:var(--rest);height:${HEIGHT}px}
.clv-ask[aria-disabled=true]{cursor:default}
.clv-answers{display:flex;gap:var(--gap)}
.clv-answers button{width:var(--answer);height:${ANSWER_HEIGHT}px}
.clv-root [aria-hidden=true]{pointer-events:none}
.clv-words{position:absolute;left:50%;top:50%;height:20px;margin-top:-10px}
.clv-word{position:absolute;left:0;top:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:0;-webkit-background-clip:text;background-clip:text;will-change:transform,opacity}
.clv-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
`}</style>
      <div
        ref={root}
        className="clv-root"
        // Safari gives a pressed button's focus to its nearest focusable parent: keep it here.
        tabIndex={-1}
        style={{ "--gap": gap + "px" } as CSSProperties}
        onKeyDown={(e) => {
          e.currentTarget.removeAttribute("data-quiet");
          // A key held down answers once.
          if (e.repeat && e.key === "Enter") e.preventDefault();
        }}
        onBlur={(e) => {
          const to = e.relatedTarget;
          if (to && !e.currentTarget.contains(to)) cancel(null);
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        <button
          ref={trigger}
          type="button"
          className="clv-ask"
          aria-expanded={open}
          aria-controls={id}
          aria-disabled={phase !== "idle"}
          aria-hidden={open}
          tabIndex={open ? -1 : 0}
          aria-label={label}
          onClick={ask}
          {...(phase === "idle" ? pull("whole", 1.5, 4) : {})}
        />
        <div
          id={id}
          className="clv-answers"
          role="group"
          aria-label={label}
          aria-hidden={!open}
        >
          {(["left", "right"] as const).map((side) => (
            <button
              key={side}
              ref={side === danger ? undefined : safe}
              type="button"
              tabIndex={open ? 0 : -1}
              aria-label={word(side)}
              onClick={(e) => {
                // Until the bridge is cut, no answer counts.
                const { split, began } = live.current;
                if (!split) return;
                if (side === danger && performance.now() - began < READY) return;
                (side === danger ? confirm : cancel)(e.detail > 0);
              }}
              {...(open ? pull(side, 1.5, -1.5) : {})}
            />
          ))}
        </div>
        <div className="clv-words" aria-hidden="true">
          {[first, second, word("left"), word("right"), result].map((w, i) => (
            <span key={i} className="clv-word" dir="auto">
              {w}
            </span>
          ))}
        </div>
        <span className="clv-reader" role="status">
          {phase === "busy" ? result : ""}
        </span>
      </div>
    </div>
  );
}
