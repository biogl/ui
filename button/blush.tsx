import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";

export const meta = {
  title: "Blush",
  gesture: "press",
  tags: ["squid", "chromatophore", "button"],
  caption:
    "A button with squid skin: muscles pull each sac of pigment open, and it springs shut on its own.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 7200,
};
export const scene = { width: 336, height: 160 };
export const demo = [
  ["move", 0.06, 1, 0],
  ["move", 0.16, 0.62, 500],
  ["move", 0.8, 0.42, 1500],
  ["move", 0.62, 0.55, 500],
  ["wait", 250],
  ["down"],
  ["wait", 130],
  ["up"],
  ["wait", 1900],
  ["move", 0.7, 1, 500],
  ["wait", 1900],
];
export const params = {
  label: {
    value: "Request access",
    options: ["Request access", "Contact us", "Join the waitlist"],
  },
  tint: { color: "#8a2f55" },
  density: { value: 1, min: 0.6, max: 1.6, step: 0.1 },
  width: { value: 272, min: 200, max: 320, step: 4 },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
};

type Mode = "idle" | "pending" | "done" | "failed";
type Sac = {
  x: number;
  y: number;
  r: number;
  /** 0 dark, 1 medium, 2 light. */
  pigment: number;
  /** Radius of the closed sac. */
  closed: number;
  /** Where each muscle pulls (a unit vector), how far it can and how hard. */
  muscles: { x: number; y: number; reach: number; pull: number }[];
  /** Late or early answer to a wave, in px of travel. */
  lag: number;
  rest: number;
  open: number;
  velocity: number;
  /** 0 when the word stands on the closed sac. */
  shown: number;
};

/** A letter is dark on bare skin and light on pigment, never both. */
type Letter = { char: string; x: number; width: number; mid: number; under: Sac[]; light: number; shown: number };
type Word = { text: string; letters: Letter[]; owner: Map<Sac, Letter>; hidden: Set<Sac> };

/** Stands in for your own service: it waits, sends nothing and always says yes. */
const pretend = () => new Promise<void>((done) => setTimeout(done, 1900));

const HEIGHT = 56;
const MUSCLES = 14;
/** How far the skin answers around the pointer, at rest on it and pressed. */
const HOVER = 52;
const PRESSED = 84;
/** Speed of a wave, in px per second. */
const WAVE = 520;
/** Dark bands of the pending state: one every BAND px, one passage every PERIOD seconds. */
const BAND = 104;
const PERIOD = 1.5;
/** How long the success message stays, in ms. */
const HOLD = 1900;
const LIGHT = [255, 248, 244];
/** From Hebrew to Burmese: letters that join or stack, so the word stays in one piece. */
const JOINED = /[\u0590-\u109f]/;
/** What reads as one letter: a flag, or a sign with its accents, skin tone and joined signs. */
const SIGN = /\p{RI}{2}|\P{M}[\p{M}\p{EMod}]*(?:\u200d\P{M}[\p{M}\p{EMod}]*)*/gu;

/** Seconds a letter takes to turn from dark to light. */
const FLIP = 0.12;
/** A front this wide has passed everywhere. A halo this small touches nothing. */
const DONE = 1e4;
const FAR_BACK = -20;

const css = (rgb: number[]) => `rgb(${rgb.map(Math.round).join(" ")})`;
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Big sacs first, then smaller ones in the gaps: uneven, tight, never overlapping. */
function growSkin(width: number, density: number): Sac[] {
  const next = random(11);
  const scale = 1 / Math.sqrt(density);
  const seeds: { x: number; y: number; r: number; pigment: number }[] = [];
  const near = (o: { x: number; y: number }, x: number, y: number, room: number) =>
    (o.x - x) ** 2 + (o.y - y) ** 2 < room ** 2;
  [
    { pigment: 0, r: 3.9, tries: 520 },
    { pigment: 1, r: 2.7, tries: 2600 },
    { pigment: 2, r: 1.75, tries: 6500 },
  ].forEach(({ pigment, r, tries }) => {
    for (let i = 0; i < (tries * density * width) / 272; i++) {
      const size = r * scale * (0.82 + 0.36 * next());
      const x = next() * (width + 8) - 4;
      const y = next() * (HEIGHT + 8) - 4;
      if (!seeds.some((s) => near(s, x, y, (s.r + size) * 0.94))) seeds.push({ x, y, r: size, pigment });
    }
  });
  // The largest are painted last, over the others.
  return seeds.reverse().map((s) => {
    // Beyond 20 px, a neighbor is too far to stop a muscle.
    const borders = seeds
      .filter((o) => o !== s && near(o, s.x, s.y, 20 * scale))
      .map((o) => {
        const d = Math.hypot(o.x - s.x, o.y - s.y);
        return { x: (o.x - s.x) / d, y: (o.y - s.y) / d, at: (d * d + s.r ** 2 - o.r ** 2) / (2 * d) };
      });
    const turn = next() * Math.PI;
    const muscles = Array.from({ length: MUSCLES }, (_, k) => {
      const a = turn + (k / MUSCLES) * 2 * Math.PI;
      const [x, y] = [Math.cos(a), Math.sin(a)];
      let reach = s.r * 2;
      for (const border of borders) {
        const along = border.x * x + border.y * y;
        if (along > 0.05) reach = Math.min(reach, border.at / along);
      }
      return { x, y, reach, pull: 0.7 + 0.6 * next() };
    });
    // Finely dotted in the middle, a little more open toward both ends.
    const side = Math.abs(s.x / width - 0.5) * 2;
    return {
      ...s,
      muscles,
      closed: 0.64 * scale,
      lag: (next() - 0.5) * 16,
      rest: (0.9 * scale * side ** 2.4) / s.r,
      open: 0,
      velocity: 0,
      shown: 1,
    };
  });
}

const pen = (options?: CanvasRenderingContext2DSettings) => document.createElement("canvas").getContext("2d", options)!;
function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((v) => (v <= 10 ? v / 3294 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** The dense middle of a sac, fading outward. */
function heart(rgb: number[]) {
  const c = pen();
  c.canvas.width = c.canvas.height = 48;
  const glow = c.createRadialGradient(24, 24, 0, 24, 24, 24);
  const dark = rgb.map((v) => Math.round(v * 0.5)).join(" ");
  glow.addColorStop(0, `rgb(${dark})`);
  glow.addColorStop(0.35, `rgb(${dark}/.55)`);
  glow.addColorStop(1, `rgb(${dark}/0)`);
  c.fillStyle = glow;
  c.fillRect(0, 0, 48, 48);
  return c.canvas;
}
/** Everything the canvas needs from one ink, as the numbers the screen will show. */
function mixInks(tint: string, text: string) {
  const probe = pen({ willReadFrequently: true });
  probe.canvas.width = probe.canvas.height = 1;
  const toRgb = (color: string) => {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    return Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3));
  };
  // Three depths, each dark enough for the light word to read on it.
  const pigments = [
    [0.37, 0.85, -9],
    [0.465, 1, 0],
    [0.56, 0.8, 9],
  ].map(([lightness, chroma, hue]) => {
    let rgb: number[];
    let l = lightness;
    do {
      rgb = toRgb(`oklch(from ${tint} ${l} calc(c * ${chroma}) calc(h + ${hue}))`);
      l -= 0.01;
    } while (1.05 / (luminance(rgb) + 0.05) < 4.9 && l > 0.2);
    return rgb;
  });
  return {
    text: toRgb(text),
    main: css(pigments[1]),
    // Spread out, the pigment is lighter than packed in a closed sac.
    shades: pigments.map((rgb) => Array.from({ length: 9 }, (_, i) => css(rgb.map((v) => v * (0.5 + i / 16))))),
    hearts: pigments.map(heart),
  };
}

type Props = {
  /**
   * What the button does. The bands last as long as the promise: resolve once it is done,
   * reject to let the visitor try again. An error it throws counts as a rejection. Without it the button only pretends.
   */
  onPress?: () => void | Promise<void>;
  label?: string;
  /** What the button says once the promise resolves. */
  doneLabel?: string;
  /** What the button says when the promise rejects: tell the visitor what to do. */
  errorLabel?: string;
  /** The main pigment. Two lighter and darker tones and the skin come from it. */
  tint?: string;
  /** How tightly the sacs are packed. */
  density?: number;
  /** Width in px. The button never gets wider than the room it has, unless its words need more. */
  width?: number;
  speed?: number;
};

export default function Blush({
  onPress = pretend,
  label = "Request access",
  doneLabel = "Request sent",
  errorLabel = "Try again",
  tint = "#8a2f55",
  density = 1,
  width = 272,
  speed = 1,
}: Props) {
  const [mode, setMode] = useState<Mode>("idle");
  const button = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const touch = useRef({ x: width / 2, y: HEIGHT / 2, over: false, down: false });
  const busy = useRef(false);
  const engine = useRef<ReturnType<typeof bringToLife>>(undefined);
  const word = { idle: label, pending: label, done: doneLabel, failed: errorLabel }[mode];

  useEffect(() => {
    const skin = bringToLife(button.current!, canvas.current!, touch.current, density);
    engine.current = skin;
    return skin.stop;
  }, [density]);
  useEffect(() => {
    engine.current?.become(mode, word, speed);
  }, [mode, word, speed, tint, density]);
  useEffect(() => {
    if (mode !== "done") return;
    const timer = setTimeout(() => setMode("idle"), HOLD);
    return () => clearTimeout(timer);
  }, [mode]);

  function follow(e: PointerEvent) {
    const node = button.current!;
    const box = node.getBoundingClientRect();
    const zoom = box.width / node.offsetWidth;
    touch.current.x = (e.clientX - box.left) / zoom;
    touch.current.y = (e.clientY - box.top) / zoom;
    engine.current?.wake();
  }
  function hover(e: PointerEvent) {
    const { over } = touch.current;
    if (!button.current!.contains(e.target as Node)) return over && leave();
    follow(e);
    if (over || e.pointerType === "touch") return;
    touch.current.over = true;
    engine.current?.wave(0.5);
  }
  function release() {
    touch.current.down = false;
    engine.current?.wake();
  }
  function leave() {
    touch.current.over = false;
    release();
  }
  async function press(e: MouseEvent) {
    if (busy.current || mode === "done") return;
    busy.current = true;
    if (e.detail === 0) {
      // From the keyboard, the wave starts in the middle.
      touch.current.x = button.current!.offsetWidth / 2;
      touch.current.y = HEIGHT / 2;
      engine.current?.wave(1);
    }
    setMode("pending");
    try {
      await onPress();
      setMode("done");
    } catch {
      setMode("failed");
    }
    busy.current = false;
  }

  return (
    <div
      className="blu-stage"
      style={{ "--tint": tint, "--width": width + "px" } as CSSProperties}
      onPointerMove={hover}
    >
      <style>{`
 .blu-stage{display:grid;grid-template-columns:minmax(0,1fr);place-items:center;width:100%;height:100%}
 .blu-stage button{appearance:none;position:relative;isolation:isolate;box-sizing:border-box;display:grid;place-items:center;width:var(--width);min-width:max-content;max-width:100%;height:${HEIGHT}px;margin:0;padding:0 28px;border:none;border-radius:999px;overflow:hidden;cursor:pointer;touch-action:pan-y;-webkit-tap-highlight-color:transparent;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:inherit;background:none;transition:scale 220ms cubic-bezier(.22,1,.36,1)}
 .blu-stage button[data-mode=failed] canvas{background-color:oklch(from var(--tint) .945 min(c*.1,.012) calc(h + 20))}
 .blu-stage button[aria-busy=true]{cursor:progress}
 .blu-stage button:active{scale:.975;transition-duration:90ms}
 .blu-stage button:focus{outline:none}
 .blu-stage button:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
 .blu-stage canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-color:var(--tint);background-color:oklch(from var(--tint) .9 min(c*.3,.025) calc(h + 20));background-image:linear-gradient(oklch(from var(--tint) .6 min(c,.07) h/.16),transparent 60%);transition:background-color 420ms}
 .blu-stage button span{transition:none;position:relative;grid-area:1/1;white-space:nowrap;visibility:hidden;color:oklch(from var(--tint) .24 min(c,.05) h)}
 .blu-stage button span[data-on]{visibility:visible}
 .blu-stage button[data-painted] span[data-on]{opacity:0}
 .blu-reader{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 @media(prefers-reduced-motion:reduce){.blu-stage :is(button,canvas){transition:none;scale:none!important}}
 @media(forced-colors:active){.blu-stage canvas{display:none}.blu-stage button{border:1px solid}.blu-stage button[data-painted] span[data-on]{opacity:1}}
 `}</style>
      <button
        ref={button}
        type="button"
        data-mode={mode}
        aria-label={word}
        aria-busy={mode === "pending"}
        aria-disabled={mode === "pending" || mode === "done"}
        onClick={press}
        onPointerEnter={hover}
        onPointerLeave={leave}
        onPointerCancel={leave}
        onPointerUp={release}
        onPointerDown={(e) => {
          if (e.button) return;
          follow(e);
          touch.current.down = true;
          engine.current?.wave(1);
        }}
      >
        <canvas ref={canvas} aria-hidden="true" />
        {[...new Set([label, doneLabel, errorLabel])].map((w) => (
          <span key={w} aria-hidden="true" data-on={w === word ? "" : undefined}>
            {w}
          </span>
        ))}
      </button>
      <span className="blu-reader" role="status">
        {mode === "done" || mode === "failed" ? word : ""}
      </span>
    </div>
  );
}

/** Runs the skin: every sac follows its own spring, and the canvas shows them with the word. */
function bringToLife(
  button: HTMLButtonElement,
  canvas: HTMLCanvasElement,
  touch: { x: number; y: number; over: boolean; down: boolean },
  density: number,
) {
  const [ctx, sheet, ground] = [canvas.getContext("2d")!, pen(), pen()];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let waves: { x: number; y: number; age: number; strength: number }[] = [];
  let sacs: Sac[] = [];
  let tint = "";
  let inks!: ReturnType<typeof mixInks>;
  let [w, frame, last, clock, halo, speed] = [0, 0, 0, 0, FAR_BACK, 1];
  let [seen, stopped] = [true, false];
  // A change of state is a growing circle: the old state outside, the new one inside.
  let [before, now]: Mode[] = ["idle", "idle"];
  let front = { x: 0, y: 0, radius: DONE };
  // The old word leaves with the front. Once it is gone, the new one enters with a second front.
  let text = "";
  let old: Word | undefined;
  let word: Word | undefined;
  let entry = DONE;

  function setup() {
    w = button.offsetWidth;
    if (!w || stopped) return;
    const scale = Math.max(2, devicePixelRatio);
    for (const c of [ctx, sheet, ground]) {
      c.canvas.width = Math.round(w * scale);
      c.canvas.height = HEIGHT * scale;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.lineJoin = "round";
      c.textAlign = "left";
    }
    dye();
    sacs = growSkin(w, density);
    // Each sac has its own pale patch of skin, visible while it is closed.
    ground.fillStyle = "rgb(255 255 255/.34)";
    for (const s of sacs) trace(ground, s, 0.8, 1);
    old = undefined;
    word = compose(text);
    settle();
    paint();
  }
  /** The canvas carries the tint as a border that never shows: read there, it is a plain color even when given as a variable. */
  function dye() {
    const color = getComputedStyle(canvas).borderTopColor;
    if (color !== tint) inks = mixInks((tint = color), getComputedStyle(button.lastElementChild!).color);
  }
  /** Places each letter and finds the sacs under it: they open together, as if one nerve drove them. */
  function compose(text: string): Word {
    const mask = pen({ willReadFrequently: true });
    mask.canvas.width = w;
    mask.canvas.height = HEIGHT;
    const direction = JOINED.test(text) ? (getComputedStyle(button).direction as CanvasDirection) : "ltr";
    for (const c of [ctx, sheet, mask]) [c.font, c.direction] = [font(), direction];
    mask.lineWidth = 4;
    const start = (w - mask.measureText(text).width) / 2;
    const parts = text.matchAll(JOINED.test(text) ? /[^]+/g : SIGN);
    const letters = Array.from(parts, ({ 0: char, index }): Letter => {
      const x = start + mask.measureText(text.slice(0, index)).width;
      const width = start + mask.measureText(text.slice(0, index + char.length)).width - x;
      return { char, x, width, mid: x + width / 2, under: [], light: 0, shown: 1 };
    });
    const y = baseline(mask);
    for (const l of letters) mask.strokeText(l.char, l.x, y);
    const { data } = mask.getImageData(0, 0, w, HEIGHT);
    const owner = new Map<Sac, Letter>();
    const hidden = new Set<Sac>();
    for (const s of sacs) {
      if (data[(Math.round(s.y) * w + Math.round(s.x)) * 4 + 3] > 60) hidden.add(s);
      if (Math.abs(s.y - HEIGHT / 2) > 11) continue;
      // The first and last letters also hold the sacs just outside the word.
      if (s.x < start - 5 || s.x > w - start + 5) continue;
      const letter = letters.find((l) => s.x < l.x + l.width) ?? letters.at(-1);
      if (!letter) continue;
      owner.set(s, letter);
      letter.under.push(s);
    }
    return { text, letters, owner, hidden };
  }
  function font() {
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(button);
    return `${fontWeight} ${fontSize} ${fontFamily}`;
  }
  function baseline(c: CanvasRenderingContext2D) {
    const m = c.measureText("x");
    return HEIGHT / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
  }
  const reached = (x: number, y: number, radius: number) => Math.hypot(x - front.x, y - front.y) < radius;
  function letterOver(s: Sac) {
    const letter = (old ?? word)!.owner.get(s);
    return letter?.shown ? letter : undefined;
  }
  function target(s: Sac) {
    const letter = letterOver(s);
    if (!letter) return drive(s, s.x, s.y, s.lag);
    const open = drive(s, letter.mid, HEIGHT / 2, 0);
    return open > 1 ? open : +(open > 0.6);
  }
  function drive(s: Sac, x: number, y: number, lag: number) {
    const mode = reached(x, y, front.radius - lag) ? now : before;
    if (mode === "done") return 1.15;
    if (mode === "pending") {
      const phase = (x + 0.35 * y + lag * 0.7) / BAND - clock / PERIOD;
      return smooth((0.08 + 0.5 * Math.cos(2 * Math.PI * phase)) / 0.3);
    }
    let open = mode === "failed" ? 0 : s.rest;
    open = Math.max(open, smooth((halo - Math.hypot(x - touch.x, y - touch.y) + lag) / 16));
    for (const wave of waves) {
      const d = Math.hypot(x - wave.x, y - wave.y);
      const behind = (wave.age * WAVE - d + lag) / 26;
      open = Math.max(open, wave.strength * Math.exp(-behind * behind - d / 260));
    }
    return open;
  }
  function paint() {
    if (!w || !word) return;
    sheet.clearRect(0, 0, w, HEIGHT);
    for (const s of sacs) {
      const open = Math.max(0, s.open);
      const size = s.shown + (1 - s.shown) * smooth((open - 0.2) / 0.3);
      if (size > 0.05) paintSac(s, open, size);
    }
    const letters = [...(old?.letters ?? []), ...word.letters].filter((l) => l.shown > 0);
    const y = baseline(ctx);
    // Clear skin around a dark letter, no gap in the pigment under a light one.
    sheet.fillStyle = sheet.strokeStyle = inks.main;
    sheet.lineWidth = 2.8;
    for (const l of letters)
      for (const [mode, alpha] of [["destination-out", 1 - l.light], ["destination-over", l.light]] as const) {
        if (!alpha) continue;
        sheet.save();
        sheet.beginPath();
        sheet.rect(l.x, 0, l.width, HEIGHT);
        sheet.clip();
        sheet.globalCompositeOperation = mode;
        sheet.globalAlpha = alpha * l.shown;
        sheet.strokeText(l.char, l.x, y);
        sheet.fillText(l.char, l.x, y);
        sheet.restore();
      }
    ctx.clearRect(0, 0, w, HEIGHT);
    ctx.drawImage(ground.canvas, 0, 0, w, HEIGHT);
    ctx.drawImage(sheet.canvas, 0, 0, w, HEIGHT);
    for (const l of letters) {
      ctx.globalAlpha = l.shown;
      ctx.fillStyle = css(inks.text.map((v, i) => v + (LIGHT[i] - v) * smooth(l.light)));
      ctx.fillText(l.char, l.x, y);
    }
    ctx.globalAlpha = 1;
    button.toggleAttribute("data-painted", true);
  }
  function paintSac(s: Sac, open: number, size: number) {
    const shade = inks.shades[s.pigment];
    sheet.fillStyle = shade[Math.round(clamp(open * 1.4) * (8.4 - 2 * (s.muscles[0].pull - 0.7)))];
    trace(sheet, s, open, size);
    if (open < 0.3) return;
    // A darker rim, folds along the muscles and a dense heart: the sac is a stretched bag.
    const taut = clamp((open - 0.3) * 2.5);
    sheet.globalAlpha = taut;
    sheet.strokeStyle = shade[3];
    sheet.lineWidth = 0.5;
    sheet.stroke();
    sheet.globalAlpha = taut * 0.42;
    sheet.lineWidth = 0.4;
    sheet.beginPath();
    for (const m of s.muscles) {
      const r = m.reach * Math.min(1, open) * size;
      const from = r * (0.3 + 0.3 * (m.pull - 0.7));
      sheet.moveTo(s.x + from * m.x, s.y + from * m.y);
      sheet.lineTo(s.x + r * m.x, s.y + r * m.y);
    }
    sheet.stroke();
    sheet.globalAlpha = taut * 0.55;
    const wide = s.r * 0.85 * Math.min(1, open) * size;
    sheet.drawImage(inks.hearts[s.pigment], s.x - wide, s.y - wide, 2 * wide, 2 * wide);
    sheet.globalAlpha = 1;
  }
  /** Moves the letters by dt seconds, and says if one is still changing. */
  function stepWord(dt: number) {
    let moving = false;
    const go = (from: number, to: number, seconds: number) => {
      if (from !== to) moving = true;
      return from < to ? Math.min(to, from + dt / seconds) : Math.max(to, from - dt / seconds);
    };
    entry = old ? 0 : Math.min(DONE, entry + WAVE * dt);
    for (const each of [old, word])
      for (const l of each?.letters ?? []) {
        const open = l.under.length
          ? l.under.reduce((sum, s) => sum + s.open, 0) / l.under.length
          : +(drive(sacs[0], l.mid, HEIGHT / 2, 0) > 0.6);
        l.light = go(l.light, +(open > 0.5), FLIP);
        const visible = each === old ? !reached(l.mid, HEIGHT / 2, front.radius) : reached(l.mid, HEIGHT / 2, entry);
        l.shown = go(l.shown, +visible, 0.1);
      }
    if (old?.letters.every((l) => l.shown === 0)) old = undefined;
    const { hidden } = (old ?? word)!;
    for (const s of sacs) s.shown = go(s.shown, +!hidden.has(s), 0.15);
    return moving || !!old || entry < w;
  }
  function step(dt: number) {
    clock += dt;
    front.radius = Math.min(DONE, front.radius + WAVE * dt);
    for (const wave of waves) wave.age += dt;
    waves = waves.filter((wave) => wave.age * WAVE < w + 80);
    const wanted = touch.down ? PRESSED : touch.over ? HOVER : FAR_BACK;
    halo += (wanted - halo) * (1 - Math.exp(-dt * (wanted > halo ? 11 : 6)));
    let moving = now === "pending" || waves.length > 0 || front.radius < w + 40 || Math.abs(wanted - halo) > 0.3;
    for (const s of sacs) {
      const pull = target(s) - s.open;
      // Muscles pull hard, only the elastic sac closes it again. Under a standing letter both are quicker.
      const quick = !old && !!letterOver(s);
      const stiffness = pull > 0 ? (quick ? 1800 : 900) : quick ? 900 : 190;
      const friction = pull > 0 ? (quick ? 72 : 44) : quick ? 58 : 26;
      s.velocity += (pull * stiffness - s.velocity * friction) * dt;
      s.open += s.velocity * dt;
      if (Math.abs(pull) > 0.003 || Math.abs(s.velocity) > 0.02) moving = true;
    }
    return stepWord(dt) || moving;
  }
  /** Jumps to where everything is going: first image and reduced motion. */
  function settle() {
    waves = [];
    front.radius = DONE;
    old = undefined;
    halo = touch.down ? PRESSED : touch.over ? HOVER : FAR_BACK;
    for (const s of sacs) [s.open, s.velocity] = [target(s), 0];
    entry = DONE;
    stepWord(1);
  }
  function tick(time: number) {
    frame = 0;
    if (!seen || !w || !word) return;
    const elapsed = Math.min(0.05, last ? (time - last) / 1000 : 0.016) * speed;
    last = time;
    dye();
    let moving = false;
    if (calm.matches) settle();
    else for (let i = 0, steps = Math.ceil(elapsed / 0.009); i < steps; i++) moving = step(elapsed / steps);
    paint();
    if (moving) frame = requestAnimationFrame(tick);
    else last = 0;
  }
  function wake() {
    if (!frame) frame = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(() => button.offsetWidth !== w && setup());
  resize.observe(button);
  const sight = new IntersectionObserver((entries) => {
    seen = entries.at(-1)!.isIntersecting;
    wake();
  });
  sight.observe(button);
  dye();
  // A lost graphics card empties the canvases and forgets their settings.
  for (const c of [ctx, sheet, ground]) c.canvas.addEventListener("contextrestored", setup);
  // The tint may come from a variable of the page, and change with its theme.
  const theme = new MutationObserver(wake);
  for (const node of [document.documentElement, document.body]) theme.observe(node, { attributes: true });
  const night = matchMedia("(prefers-color-scheme: dark)");
  night.addEventListener("change", wake);
  const rewrite = () => {
    if (stopped || !w) return;
    if (old) return void setTimeout(rewrite, 100); // a word is still changing
    word = compose(text);
    stepWord(1);
    wake();
  };
  document.fonts.load(font(), button.textContent).then(rewrite, rewrite);
  return {
    wake,
    wave(strength: number) {
      if (now === "pending" || now === "done") return;
      waves.push({ x: touch.x, y: touch.y, age: 0, strength });
      wake();
    },
    become(mode: Mode, next: string, pace: number) {
      speed = pace;
      if (mode !== now) {
        front = { x: touch.x, y: touch.y, radius: 0 };
        [before, now] = [now, mode];
      }
      if (w && next !== text) {
        old ??= word;
        word = compose(next);
        for (const l of word.letters) l.shown = 0;
      }
      text = next;
      wake();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      for (const c of [ctx, sheet, ground]) c.canvas.removeEventListener("contextrestored", setup);
      resize.disconnect();
      sight.disconnect();
      theme.disconnect();
      night.removeEventListener("change", wake);
    },
  };
}

/** Outlines a sac: round while closed, uneven as soon as the muscles pull. */
function trace(c: CanvasRenderingContext2D, s: Sac, open: number, size: number) {
  const uneven = clamp(open * 2.5);
  let [x0, y0] = [0, 0];
  c.beginPath();
  for (let k = -1; k <= MUSCLES; k++) {
    const m = s.muscles[(k + MUSCLES) % MUSCLES];
    const pulled = open < 1 ? open ** (1 + (m.pull - 1) * uneven) : open;
    const edge = s.r + (m.reach - s.r) * uneven;
    const r = (s.closed + (edge + 0.9 - s.closed) * pulled) * size;
    const [x, y] = [s.x + r * m.x, s.y + r * m.y];
    if (k >= 0) c.quadraticCurveTo(x0, y0, (x0 + x) / 2, (y0 + y) / 2);
    [x0, y0] = [x, y];
  }
  c.fill();
}
