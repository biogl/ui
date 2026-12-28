import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";

export const meta = {
  title: "Bloom",
  gesture: "press",
  tags: ["water-crowfoot", "flower", "share"],
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 4200,
  caption:
    "One flower per choice, each with the five petals of a water crowfoot.",
  keys: {
    ArrowRight: "next flower",
    ArrowLeft: "previous flower",
    Escape: "close",
  },
};

export const params = {
  flowers: { value: 5, min: 1, max: 7, step: 1 },
  content: { value: "share", options: ["share", "letters"] },
  leaf: { color: "#bdda62" },
  petal: { color: "#ffffff" },
  heart: { color: "#ffcc47" },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
  bend: { value: 1, min: 0, max: 1.5, step: 0.1 },
};

export const scene = { width: 458, height: 340 };
export const demo = [
  ["move", 0.5, 0.65],
  ["down"],
  ["wait", 560],
  ["move", 0.253, 0.39, 380],
  ["wait", 460],
  ["move", 0.5, 0.163, 420],
  ["wait", 420],
  ["move", 0.747, 0.38, 400],
  ["wait", 520],
  ["up"],
  ["wait", 900],
];

/** One flower: its name, what its heart shows (an icon, a letter...), and what choosing it does. */
export type Flower = {
  label: string;
  icon: ReactNode;
  /** The text it copies. */
  copy?: string;
  onSelect?: () => void;
};

type Props = {
  /** Your own flowers, from 1 to 7: there is no room for an eighth, it is left out. */
  items?: Flower[];
  /** The word on the button. */
  label?: string;
  /** How many of the sample flowers to show, when there are no items. */
  flowers?: number;
  content?: "share" | "letters";
  leaf?: string;
  petal?: string;
  heart?: string;
  speed?: number;
  /** How far the stems and leaves sway. */
  bend?: number;
};

/* The bouquet. Every place comes from one number, the angle of the stem (0 is straight up), so any count is balanced. */

const STEP = [0, 0, 40, 34, 29, 26, 23, 21]; // degrees between two stems, by count
const REACH = 166; // the middle stem
// A little disorder, the same every time.
const TURN = [-0.7, 1.3, -0.7, -2.6, -0.9, 1.1, -1.4];
const STRETCH = [-1.6, -2.5, 0, 0.4, 1.5, -1, 1];
const TILT = [-18, 12, -5, 22, -9, 15, -14];

type Stem = {
  angle: number;
  reach: number;
  x: number;
  y: number;
  curve: number[];
  leaves: Leaf[];
};
type Leaf = { along: number; turn: number; length: number; side: number };

// The leaves of a stem that leans 0, 25 and 52 degrees.
const LEAVES: { lean: number; leaves: Leaf[] }[] = [
  {
    lean: 0,
    leaves: [
      { along: 0.56, turn: -18, length: 0.89, side: -1 },
      { along: 0.47, turn: 9, length: 1.02, side: 1 },
      { along: 0.33, turn: -15, length: 0.68, side: -1 },
    ],
  },
  {
    lean: 25,
    leaves: [
      { along: 0.56, turn: -6, length: 0.79, side: -1 },
      { along: 0.44, turn: 51, length: 0.68, side: 1 },
      { along: 0.66, turn: 38, length: 0.56, side: 1 },
    ],
  },
  {
    lean: 52,
    leaves: [
      { along: 0.6, turn: 20, length: 0.77, side: -1 },
      { along: 0.49, turn: 67, length: 0.83, side: 1 },
    ],
  },
];

function bouquet(count: number): Stem[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i - (count - 1) / 2) * STEP[count] + TURN[i];
    const lean = Math.abs(angle);
    const out = angle < 0 ? -1 : 1;
    // Six flowers and more stand on two rows, or they would touch.
    const row =
      count > 5 ? (Math.floor(Math.abs(i - (count - 1) / 2)) % 2 ? -36 : 8) : 0;
    const reach = REACH - 0.4 * lean + STRETCH[i] + row;
    const x = reach * Math.sin((angle * Math.PI) / 180);
    const y = -reach * Math.cos((angle * Math.PI) / 180);
    // It leaves the button a little upright, bows outward, and comes back under its flower.
    const curve = [
      out * (-19 + 1.2 * lean - 0.0093 * lean * lean),
      Math.min(-20, -46 - 1.6 * lean + 0.036 * lean * lean),
      x + out * Math.max(-20, 22 + 0.9 * lean - 0.03 * lean * lean),
      y + 51,
      x,
      y + 7,
    ];
    const near = LEAVES.reduce((a, b) =>
      Math.abs(b.lean - lean) < Math.abs(a.lean - lean) ? b : a,
    );
    const leaves = near.leaves.map((l) => ({
      ...l,
      turn: out * (l.turn + lean - near.lean),
      side: out * l.side,
    }));
    return { angle, reach, x, y, curve, leaves };
  });
}

/** A point of the stem, from 0 (the button) to 1 (the flower). */
function along([ax, ay, bx, by, x, y]: number[], t: number) {
  const u = 1 - t;
  const at = (a: number, b: number, end: number) =>
    3 * u * u * t * a + 3 * u * t * t * b + t * t * t * end;
  return `${at(ax, bx, x).toFixed(2)} ${at(ay, by, y).toFixed(2)}`;
}

export default function Bloom({
  flowers = 5,
  content = "share",
  items = SAMPLES[content].slice(0, flowers),
  label = "Share",
  leaf = "#bdda62",
  petal = "#ffffff",
  heart = "#ffcc47",
  speed = 1,
  bend = 1,
}: Props) {
  const id = useId();
  const count = Math.min(items.length, 7);
  const stems = bouquet(count);
  const [open, setOpen] = useState(false);
  const [hot, setHot] = useState(-1);
  const [done, setDone] = useState<{ word: string; copied: boolean }>();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const arms = useRef<(SVGGElement | null)[]>([]);
  const press = useRef<{
    x: number;
    y: number;
    wasOpen: boolean;
    moved: boolean;
  } | null>(null);
  const leaving = useRef(0);
  const { sway, shift } = useBouquet({
    stems,
    open,
    speed,
    bend,
    arms,
    buttons,
  });

  useEffect(() => () => clearTimeout(leaving.current), []);

  // The word of a copy stays a moment, then the button says what it does again.
  useEffect(() => {
    if (!done) return;
    const over = setTimeout(() => setDone(undefined), 1350);
    return () => clearTimeout(over);
  }, [done]);

  /** Points at a flower. Leaving one waits a moment, so the word on the button holds between two flowers. */
  function aim(i: number) {
    clearTimeout(leaving.current);
    if (i >= 0) setHot(i);
    else leaving.current = window.setTimeout(() => setHot(-1), 55);
  }

  function show() {
    setDone(undefined);
    setHot(-1);
    setOpen(true);
  }

  function close(focus = false) {
    clearTimeout(leaving.current);
    press.current = null;
    sway(0);
    setHot(-1);
    setOpen(false);
    if (focus) trigger.current?.focus({ preventScroll: true });
  }

  async function choose(i: number) {
    const item = items[i];
    const copied = item.copy === undefined || (await copyText(item.copy));
    close(true);
    if (copied) item.onSelect?.();
    if (item.copy === undefined) return;
    setDone({ word: copied ? `${item.label} copied` : "Copy failed", copied });
  }

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close(true);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  /** The flower under a pressed pointer, or -1. */
  function under(clientX: number, clientY: number) {
    const box = trigger.current!.getBoundingClientRect();
    const scale = box.height / trigger.current!.offsetHeight; // smaller on a narrow screen
    const x = (clientX - box.left - box.width / 2) / scale;
    const y = (clientY - box.top - box.height / 2) / scale;
    sway(x);
    const gaps = stems.map((s, i) => Math.hypot(x - s.x - shift(i), y - s.y));
    const nearest = gaps.indexOf(Math.min(...gaps));
    return gaps[nearest] < 39 ? nearest : -1;
  }

  function onKeyDown(e: KeyboardEvent) {
    const at = buttons.current.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const next = {
      ArrowRight: at + 1,
      ArrowDown: at + 1,
      ArrowLeft: at < 0 ? count - 1 : at - 1,
      ArrowUp: at < 0 ? count - 1 : at - 1,
      Home: 0,
      End: count - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    if (!open) show();
    buttons.current[(next + count) % count]?.focus({ preventScroll: true });
  }

  const picked = open ? items[hot] : undefined;
  const word = done?.word || picked?.label || (open ? "Close" : label);

  // The button is as wide as its word.
  const face = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(102);
  useLayoutEffect(
    () => setWidth(Math.max(102, Math.ceil(face.current!.offsetWidth) + 24)),
    [word],
  );

  return (
    <div className="blm">
      <style>{CSS}</style>
      <div
        ref={root}
        className="blm-plant"
        data-open={open}
        // The ring is for the keyboard: a press hides it, a key or leaving brings it back.
        onPointerDownCapture={(e) =>
          void (e.currentTarget.dataset.by = "pointer")
        }
        onKeyDownCapture={(e) => void (e.currentTarget.dataset.by = "keys")}
        onBlur={(e) =>
          !e.currentTarget.contains(e.relatedTarget) &&
          delete e.currentTarget.dataset.by
        }
        onPointerMove={(e) => {
          const p = press.current;
          if (!p || !e.isPrimary) return;
          p.moved ||= Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8;
          if (p.moved) aim(under(e.clientX, e.clientY));
        }}
        onPointerUp={(e) => {
          const p = press.current;
          if (!p || !e.isPrimary) return;
          press.current = null;
          trigger.current?.focus({ preventScroll: true }); // Safari does not
          const i = p.moved ? under(e.clientX, e.clientY) : -1;
          if (i >= 0) void choose(i);
          else if (p.moved || p.wasOpen) close();
        }}
        style={
          {
            "--leaf": leaf,
            "--petal": petal,
            "--heart": heart,
            "--beat": `${40 / speed}ms`,
          } as CSSProperties
        }
      >
        <svg
          className="blm-stems"
          viewBox="-155 -210 310 228"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${id}stem`} x1="0" y1="1" x2="0" y2="0">
              <stop stopColor="var(--shade)" />
              <stop offset=".55" stopColor="currentColor" />
              <stop offset="1" stopColor="var(--leaf)" />
            </linearGradient>
            <linearGradient id={`${id}leaf`} x1="0" y1="1" x2=".35" y2="0">
              <stop stopColor="var(--shade)" />
              <stop offset=".46" stopColor="currentColor" />
              <stop offset=".8" stopColor="var(--shade)" />
              <stop offset="1" stopColor="var(--leaf)" />
            </linearGradient>
            <linearGradient id={`${id}light`} x1="0" y1="1" x2="0" y2="0">
              <stop stopColor="var(--leaf)" stopOpacity=".17" />
              <stop offset=".4" stopColor="var(--shade)" stopOpacity=".86" />
              <stop offset=".74" stopColor="var(--leaf)" stopOpacity=".85" />
              <stop offset="1" stopColor="var(--leaf)" stopOpacity=".2" />
            </linearGradient>
          </defs>
          {stems.map((stem, i) => {
            const d = `M0 0C${stem.curve.map((n) => n.toFixed(2)).join(" ")}`;
            return (
              <g
                key={i}
                ref={(el) => void (arms.current[i] = el)}
                data-hot={hot === i}
              >
                <path
                  d={d}
                  fill="none"
                  stroke={`url(#${id}stem)`}
                  strokeWidth="3.1"
                />
                <path
                  d={d}
                  fill="none"
                  stroke="var(--leaf)"
                  strokeWidth=".8"
                  opacity=".66"
                  transform="translate(-.65 0)"
                />
                {stem.leaves.map((l, k) => (
                  <g
                    key={k}
                    transform={`translate(${along(stem.curve, l.along)}) rotate(${l.turn}) scale(${l.side * l.length * (k ? 0.82 : 0.97)} ${l.length})`}
                  >
                    <g
                      className="blm-leaf"
                      data-low={
                        Math.abs(stem.angle) > 40 &&
                        k === stem.leaves.length - 1
                      }
                    >
                      <path
                        fill={`url(#${id}leaf)`}
                        d="M-.7 1C-1 -11 8 -16 7 -26S4 -40 13 -52C9 -39 21 -34 17 -24C14 -14 2 -12 .7 1Z"
                      />
                      <path
                        fill={`url(#${id}light)`}
                        d="M0 0C1 -12 12 -16 11 -26S6 -40 13 -52C9 -39 21 -34 17 -24C14 -14 2 -12 0 0Z"
                      />
                      <path
                        d="M0 0C1 -12 12 -16 11 -26S6 -40 13 -52"
                        stroke="var(--leaf)"
                        strokeOpacity=".54"
                        strokeWidth=".7"
                        fill="none"
                      />
                    </g>
                  </g>
                ))}
              </g>
            );
          })}
        </svg>

        <button
          ref={trigger}
          type="button"
          className="blm-button"
          style={{ width }}
          aria-expanded={open}
          aria-controls={id}
          aria-label={open ? "Close" : label}
          onKeyDown={onKeyDown}
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            press.current = {
              x: e.clientX,
              y: e.clientY,
              wasOpen: open,
              moved: false,
            };
            show();
          }}
          onLostPointerCapture={() => press.current && close()}
          onClick={(e) => {
            if (e.detail) return; // the pointer has done it already
            if (open) return close();
            show();
            buttons.current[0]?.focus();
          }}
        >
          <span
            key={done ? "done" : picked ? hot : "idle"}
            ref={face}
            className="blm-word"
          >
            {done ? (
              done.copied ? (
                <Check />
              ) : (
                <Cross />
              )
            ) : picked ? (
              picked.copy !== undefined && <Copy />
            ) : (
              <Plus />
            )}
            {word}
          </span>
        </button>
        <span className="blm-status" role="status">
          {done?.word}
        </span>

        <div id={id} role="group" aria-label={label} aria-hidden={!open}>
          {items.slice(0, count).map((item, i) => (
            <button
              key={i}
              ref={(el) => void (buttons.current[i] = el)}
              type="button"
              className="blm-choice"
              data-hot={hot === i}
              aria-label={
                item.copy === undefined ? item.label : `Copy ${item.label}`
              }
              tabIndex={open ? 0 : -1}
              style={{ "--turn": `${TILT[i]}deg` } as CSSProperties}
              onPointerEnter={(e) => {
                if (e.pointerType === "touch" || !open) return;
                aim(i);
                sway(stems[i].x);
              }}
              onPointerLeave={() => {
                aim(-1);
                sway(0);
              }}
              onFocus={() => aim(i)}
              onBlur={() => aim(-1)}
              onKeyDown={onKeyDown}
              onClick={() => open && void choose(i)}
            >
              <span className="blm-flower" aria-hidden="true">
                {PETALS.map(([length, tilt], n) => (
                  <i
                    key={n}
                    style={
                      {
                        "--angle": `${n * 72}deg`,
                        "--length": length,
                        "--tilt": `${tilt}deg`,
                        "--opens": `calc(${n} * var(--beat))`,
                        "--closes": `calc(${1 - n / 4} * var(--beat))`,
                      } as CSSProperties
                    }
                  />
                ))}
              </span>
              <span className="blm-heart">{item.icon}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// Each petal opens to its own length and angle.
const PETALS = [
  [1.29, -3],
  [1.25, 1],
  [1.32, -1],
  [1.28, 3],
  [1.26, 2],
];

/* The movement: one loop of springs for all the flowers. It stops once they are at rest. */

type Spring = { at: number; v: number };
type Moving = {
  size: Spring;
  drift: Spring;
  fold: Spring;
  turn: Spring;
  stretch: Spring;
};
const spring = (at = 0): Spring => ({ at, v: 0 });

function pull(
  s: Spring,
  to: number,
  stiffness: number,
  damping: number,
  dt: number,
) {
  s.v += ((to - s.at) * stiffness - s.v * damping) * dt;
  s.at += s.v * dt;
}

/** Puts a spring on its target once it is close enough. True while it still moves. */
function moves(s: Spring, to: number, close: number) {
  if (Math.abs(s.at - to) + Math.abs(s.v) > close) return true;
  s.at = to;
  s.v = 0;
  return false;
}

function useBouquet(o: {
  stems: Stem[];
  open: boolean;
  speed: number;
  bend: number;
  arms: { current: (SVGGElement | null)[] };
  buttons: { current: (HTMLButtonElement | null)[] };
}) {
  const now = useRef(o);
  now.current = o;
  const flow = useRef(0);
  const moving = useRef<Moving[]>([]);
  const placed = useRef<Stem[]>([]);
  const frame = useRef(0);
  const last = useRef(0);

  function draw(time: number) {
    const { stems, open, speed, bend, arms, buttons } = now.current;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dt = Math.min(0.032, (time - last.current) / 1000) * speed;
    last.current = time;
    let running = false;
    stems.forEach(({ x, y, angle }, i) => {
      const m = moving.current[i];
      const side = angle / 26; // 0 in the middle, about 2 on the last stem
      const size = open ? 1 : 0;
      const drift =
        open && !still
          ? flow.current * bend * (1.15 - Math.abs(side) * 0.24)
          : 0;
      // The middle opens first.
      const k = (open ? 20 : 22) - Math.abs(side) * 1.6;
      if (still)
        Object.assign(m, {
          size: spring(size),
          drift: spring(),
          fold: spring(),
          turn: spring(),
          stretch: spring(),
        });
      for (let left = dt; left > 0 && !still; left -= 0.004) {
        const h = Math.min(0.004, left);
        pull(m.size, size, k * k, k * 1.61, h);
        pull(m.drift, drift, 170, 18, h);
        // The leaves trail behind the stem.
        pull(
          m.fold,
          Math.max(-1, Math.min(1, m.size.v * 0.11 + m.drift.v * 0.012)),
          255,
          19,
          h,
        );
        pull(m.turn, 0, 170, 22, h);
        pull(m.stretch, 0, 170, 22, h);
      }
      const rest = [
        moves(m.size, size, 0.001),
        moves(m.drift, drift, 0.02),
        moves(m.fold, 0, 0.002),
      ];
      rest.push(moves(m.turn, 0, 0.02), moves(m.stretch, 0, 0.001));
      running ||= rest.some(Boolean);

      const fold = m.fold.at * bend;
      const scale = (0.535 + 0.465 * m.size.at) * (1 + m.stretch.at);
      const shear = (-m.drift.at - fold * side * 3) / 160;
      const turn = (m.turn.at * Math.PI) / 180;
      const [px, py] = [(x + y * shear) * scale, y * scale];
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      arms.current[i]?.setAttribute(
        "transform",
        `rotate(${m.turn.at}) matrix(${scale} 0 ${shear * scale} ${scale} 0 0)`,
      );
      arms.current[i]?.style.setProperty(
        "--fold",
        `${fold * (i % 2 ? -10 : 10)}deg`,
      );
      const button = buttons.current[i];
      if (!button) return;
      button.style.transform = `translate(${px * cos - py * sin}px,${px * sin + py * cos}px) scale(${0.285 + 0.715 * m.size.at})`;
      button.style.setProperty(
        "--show",
        String(Math.max(0, Math.min(1, 6 * m.size.at - 4))),
      );
    });
    frame.current = running ? requestAnimationFrame(draw) : 0;
  }

  function wake() {
    if (frame.current) return;
    last.current = performance.now();
    frame.current = requestAnimationFrame(draw);
  }

  const count = o.stems.length;
  useLayoutEffect(() => {
    // Another number of flowers: each one goes from where it stood to its new place, and a new one grows there.
    moving.current = o.stems.map((stem, i) => {
      const before = placed.current[i];
      const m = moving.current[i];
      if (!m)
        return {
          size: spring(),
          drift: spring(),
          fold: spring(),
          turn: spring(),
          stretch: spring(placed.current.length ? -1 : 0),
        };
      m.turn.at += before.angle - stem.angle;
      m.stretch.at += before.reach / stem.reach - 1;
      return m;
    });
    placed.current = o.stems;
    cancelAnimationFrame(frame.current);
    last.current = performance.now();
    draw(last.current);
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [count, o.open, o.speed, o.bend]);

  return {
    /** Leans the whole plant toward x, like a current. */
    sway(x: number) {
      flow.current = Math.max(-8, Math.min(8, x * 0.075));
      wake();
    },
    /** How far a flower stands from its place, sideways. */
    shift: (i: number) =>
      (-(moving.current[i]?.drift.at ?? 0) * o.stems[i].y) / 160,
  };
}

/** Copies a text, also where the clipboard is closed to the page (an embedded frame). */
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.append(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}

function Glyph({
  size = 20,
  width = 1.65,
  children,
}: {
  size?: number;
  width?: number;
  children: ReactNode;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

const Plus = () => (
  <Glyph size={16} width={1.6}>
    <path className="blm-plus" d="M1 8H15M8 1V15" />
  </Glyph>
);
const Check = () => (
  <Glyph size={16} width={1.8}>
    <path stroke="var(--leaf)" d="m2 8 4 4 8-8" />
  </Glyph>
);
const Cross = () => (
  <Glyph size={16} width={1.8}>
    <path d="m3.5 3.5 9 9m0-9-9 9" />
  </Glyph>
);
const Copy = () => (
  <Glyph size={16} width={1.5}>
    <rect x="5.6" y="5.6" width="8.6" height="8.6" rx="2.1" />
    <path d="M3.3 10H3q-1.3 0-1.3-1.6V3.5q0-1.8 1.8-1.8h5q1.6 0 1.6 1.6" />
  </Glyph>
);

/* The sample: seven ways to share one paper. */

const paper = {
  title:
    "Molecular Structure of Nucleic Acids: A Structure for Deoxyribose Nucleic Acid",
  doi: "10.1038/171737a0",
  url: "https://doi.org/10.1038/171737a0",
};

const SAMPLES: Record<"share" | "letters", Flower[]> = {
  share: [
    {
      label: "Link",
      copy: paper.url,
      icon: (
        <Glyph>
          <path d="M7.4 8.5 5 10.9a3.3 3.3 0 0 0 4.7 4.7l2.2-2.2M12.6 11.5l2.4-2.4a3.3 3.3 0 0 0-4.7-4.7L8.1 6.6M7.8 12.2l4.4-4.4" />
        </Glyph>
      ),
    },
    {
      label: "Email",
      copy: `${paper.title}\n${paper.url}`,
      icon: (
        <Glyph>
          <path d="M4.6 4.6h10.8q2 0 2 2v6.8q0 2-2 2H4.6q-2 0-2-2V6.6q0-2 2-2ZM3 6l6 4.5q1 .75 2 0L17 6" />
        </Glyph>
      ),
    },
    {
      label: "DOI",
      copy: paper.doi,
      icon: (
        <Glyph width={1.6}>
          <path d="M1 6.4v7.2h1.7c4.6 0 4.6-7.2 0-7.2ZM14.8 10c0-5.1-6.3-5.1-6.3 0s6.3 5.1 6.3 0ZM18 6.4v7.2" />
        </Glyph>
      ),
    },
    {
      label: "HTML",
      copy: `<a href="${paper.url}">${paper.title}</a>`,
      icon: (
        <Glyph>
          <path d="m5.4 6.4-3.6 3.6 3.6 3.6m9.2-7.2 3.6 3.6-3.6 3.6M11.5 4 8.5 16" />
        </Glyph>
      ),
    },
    {
      label: "Citation",
      copy: `Watson, J. D. & Crick, F. H. C. ${paper.title}. Nature 171, 737–738 (1953). ${paper.url}`,
      icon: (
        <Glyph>
          <path
            fill="currentColor"
            stroke="none"
            d="M3 5h6v4.6q0 5-5.4 6.2l-.5-2.1Q6.5 13 6.5 10H3ZM11 5h6v4.6q0 5-5.4 6.2l-.5-2.1q3.4-.7 3.4-3.7H11Z"
          />
        </Glyph>
      ),
    },
    {
      label: "BibTeX",
      copy: `@article{watson1953,\n  title = {${paper.title}},\n  author = {Watson, J. D. and Crick, F. H. C.},\n  journal = {Nature},\n  volume = {171},\n  pages = {737--738},\n  year = {1953},\n  doi = {${paper.doi}}\n}`,
      icon: (
        <Glyph>
          <path d="M7.6 3.8q-2.6 0-2.6 2.6v1.4Q5 10 3 10q2 0 2 2.2v1.4q0 2.6 2.6 2.6M12.4 3.8q2.6 0 2.6 2.6v1.4q0 2.2 2 2.2-2 0-2 2.2v1.4q0 2.6-2.6 2.6" />
        </Glyph>
      ),
    },
    {
      label: "Markdown",
      copy: `[${paper.title}](${paper.url})`,
      icon: (
        <Glyph>
          <path d="M8 3.6 6.4 16.4M13.6 3.6 12 16.4M4 7.6h12.4M3.6 12.4H16" />
        </Glyph>
      ),
    },
  ],
  letters: [..."ABCDEFG"].map((letter) => ({
    label: `Option ${letter}`,
    icon: letter,
  })),
};

const CSS = `
.blm{display:grid;place-items:center;width:100%;height:100%;container-type:size;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-.02em;-webkit-font-smoothing:antialiased;user-select:none;-webkit-user-select:none}
.blm-plant{--ease:cubic-bezier(.22,.48,.22,1);--lift:calc(8*var(--beat)) var(--ease);--settle:calc(6*var(--beat)) var(--ease);--fade:calc(3*var(--beat)) ease-out;--shade:color-mix(in srgb,var(--leaf) 26%,#0e2918);position:relative;top:max(15cqh,204px - 50cqh);width:0;height:0}
@container (max-width:312px){.blm-plant{scale:.8}}
.blm button{position:absolute;appearance:none;border:0;outline:0;padding:0;font:inherit;letter-spacing:inherit;cursor:pointer;border-radius:999px;touch-action:pan-y;-webkit-tap-highlight-color:transparent}
.blm-plant:not([data-by=pointer]) button:focus-visible{outline:2px solid light-dark(#171812,#fff);outline-offset:4px}

.blm-stems{position:absolute;width:310px;height:228px;left:-155px;top:-210px;overflow:visible;pointer-events:none;color:light-dark(color-mix(in srgb,var(--leaf) 48%,#30380d),color-mix(in srgb,var(--leaf) 77%,#224a0a))}
.blm-stems>g{transition:opacity var(--settle)}
.blm-stems:has([data-hot=true])>[data-hot=false]{opacity:.64}
.blm-plant[data-open=false] .blm-stems>g{opacity:.9}
.blm-leaf{transform:rotate(var(--fold,0deg));transition:opacity var(--fade)}
.blm-plant[data-open=false] [data-low=true]{opacity:0}

.blm .blm-button{touch-action:none;z-index:2;left:0;top:-22px;height:44px;transform:translateX(-50%);display:grid;place-items:center;overflow:hidden;background:linear-gradient(#30312f,#20211f);box-shadow:inset 0 1px 1px #ffffff24,inset 0 -1px 1px #0005;color:#fff;font-size:14px;white-space:nowrap;transition:width var(--settle)}
.blm-word{display:flex;align-items:center;gap:8px;pointer-events:none;animation:blm-word calc(4*var(--beat)) var(--ease)}
/* the icon is lighter than the word: centered by measure, the pair looks pushed to the right */
.blm-word:has(>svg){padding-right:4px}
.blm-plus{transform-origin:8px 8px;transition:transform var(--settle)}
.blm-plant[data-open=true] .blm-plus{transform:rotate(45deg)}
@keyframes blm-word{from{opacity:.78;transform:translateY(2px)}}
.blm-status{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

.blm .blm-choice{display:grid;place-items:center;width:54px;height:54px;left:-27px;top:-27px;background:none;pointer-events:none;will-change:transform}
.blm-plant[data-open=true] .blm-choice{pointer-events:auto}
.blm-choice[data-hot=true]{z-index:1}
.blm-choice[data-hot=true]::before{content:"";position:absolute;inset:-7px;border-radius:50%}
.blm-flower{position:absolute;inset:0;transform:rotate(var(--turn));transition:transform var(--lift)}
.blm-flower i{position:absolute;left:12px;top:-2px;width:30px;height:29px;border-radius:50% 50% 43% 47%/51% 48% 52% 49%;transform-origin:15px 29px;transform:rotate(calc(var(--angle) - 13deg)) translateY(0) skewX(-11deg) scale(.93,.88);background:radial-gradient(ellipse at 50% 95%,color-mix(in srgb,var(--heart) 92%,#c08a10) 0%,color-mix(in srgb,var(--heart) 48%,var(--petal)) 33%,color-mix(in srgb,var(--heart) 5%,var(--petal)) 59%,var(--petal) 82%);box-shadow:inset 0 0 0 .65px #a37a344d,inset 2px 0 4px #ddc69f33;transition:transform var(--settle) var(--closes)}
.blm-flower::before{content:"";position:absolute;inset:0;z-index:1;opacity:0;transform:scale(.3);transition:opacity var(--fade),transform var(--settle);background:radial-gradient(ellipse at 42% 60%,var(--leaf),color-mix(in srgb,var(--leaf) 26%,#1f3a0c) 70%);clip-path:path("M7 16Q17 19 24 31L33 13L34 31L49 17Q44 42 27 44Q12 43 7 16")}
.blm-flower::after{content:"";position:absolute;inset:4px;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--heart) 62%,#fff) 2%,color-mix(in srgb,var(--heart) 48%,#fff) 44%,color-mix(in srgb,var(--heart) 16%,#fffa) 59%,transparent 68%);transition:transform var(--settle),opacity var(--fade)}
.blm-plant[data-open=false] .blm-flower i{transform:rotate(calc(var(--angle)*.17 - 24deg)) translateY(3px) skewX(0) scale(.87,1.3);transition-delay:0s}
.blm-plant[data-open=false] .blm-flower::before{opacity:1;transform:none}
.blm-plant[data-open=false] .blm-flower::after{opacity:0}
.blm-choice[data-hot=true] .blm-flower{transform:rotate(calc(var(--turn) + 4deg))}
.blm-choice[data-hot=true] i{transform:rotate(calc(var(--angle) + var(--tilt))) translateY(0) skewX(0) scale(1.07,var(--length));transition:transform var(--lift) var(--opens)}
.blm-choice[data-hot=true] .blm-flower::after{transform:scale(1.09)}
.blm-heart{position:relative;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:radial-gradient(circle at 43% 30%,color-mix(in srgb,var(--heart) 58%,#fff),var(--heart) 79%);box-shadow:inset 0 1px 1px #fff9,inset 0 -1px 1px color-mix(in srgb,var(--heart) 60%,#7a3a00aa),0 1px 3px #8e541330;color:oklch(from var(--heart) clamp(.34,(.6 - l)*999,.97) calc(c*.5) calc(h - 22));font-size:14px;font-weight:700;letter-spacing:0;opacity:var(--show,0);transition:transform var(--settle);will-change:transform}
.blm-heart::before{content:"";position:absolute;inset:-3px;border-radius:50%;border:1.55px dotted color-mix(in srgb,var(--heart) 60%,#a85a00);box-shadow:0 0 4px 2px color-mix(in srgb,var(--heart) 45%,transparent);transform:scale(.75);opacity:0;transition:transform var(--settle),opacity var(--fade);will-change:transform}
.blm-choice[data-hot=true] .blm-heart{transform:scale(1.06)}
.blm-choice[data-hot=true] .blm-heart::before{transform:none;opacity:.84;transition-delay:var(--beat)}
@media(prefers-reduced-motion:reduce){.blm *,.blm ::before,.blm ::after{animation:none!important;transition:none!important}}
`;
