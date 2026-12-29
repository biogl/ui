import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";

export const meta = {
  title: "Unfold",
  gesture: "press",
  tags: ["protein", "folding", "newsletter"],
  caption:
    "A signup button borrows the way a protein chain folds into a compact shape.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 4900,
};
export const scene = { width: 458, height: 300 };
export const demo = [
  ["move", 0.5, 0.5],
  ["wait", 300],
  ["down"],
  ["wait", 90],
  ["up"],
  ["wait", 560],
  ["type", "hello@example.org", 900],
  ["wait", 340],
  ["move", 0.765, 0.5, 310],
  ["down"],
  ["wait", 90],
  ["up"],
  ["wait", 2300],
];
export const params = {
  tint: { color: "#19c691" },
  width: { value: 300, min: 240, max: 340, step: 4 },
  speed: { value: 1, min: 0.6, max: 1.6, step: 0.1 },
};

/** Stands in for your own service: it waits, sends nothing and always says yes. */
const pretend = () => new Promise<void>((done) => setTimeout(done, 850));

/** The chain tightens once the address has its ending: before, "hello@exa" would already pass. */
const COMPLETE = /\.[^\s.@]{2,}\s*$/;

/** How long "Subscribed" stays before the button folds back, in ms. */
const HOLD = 2500;

// One continuous chain. The two broad strands run in opposite directions.
const turns = [
  [16, 16, 18, 16, 21, 25, 24, 25],
  [24, 25, 29, 25, 18, 13, 23, 13],
  [23, 13, 26, 13, 30, 25, 33, 25],
  [33, 25, 38, 25, 27, 13, 32, 13],
  [32, 13, 35, 13, 38, 24, 41, 24],
  [41, 24, 49, 24, 48, 32, 42, 32],
  [42, 32, 35, 32, 28, 32, 21, 32],
  [21, 32, 13, 32, 14, 39, 21, 39],
  [21, 39, 28, 39, 35, 39, 42, 39],
  [42, 39, 46, 39, 48, 37, 48, 35],
];
const thickness = [4.6, 4.6, 4.6, 4.6, 4.6, 1.8, 1.8, 1.8, 1.8, 1.8];
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const angle = -0.39;
function tilt(x: number, y: number) {
  return [
    31 + (x - 31) * Math.cos(angle) - (y - 26) * Math.sin(angle),
    25 + (x - 31) * Math.sin(angle) + (y - 26) * Math.cos(angle),
  ];
}
const folded = turns.map((row) =>
  [0, 2, 4, 6].flatMap((k) => tilt(row[k], row[k + 1])),
);
function strand(
  i: number,
  p: number,
  tension: number,
  width: number,
  check: number,
) {
  const points = folded[i].map((v, j) => {
    const t = (i + Math.floor(j / 2) / 3) / folded.length;
    const phase = 2 * Math.PI * t;
    const y =
      42 +
      (1 - tension) * (2.2 * Math.sin(phase * 2) + 1.2 * Math.sin(phase * 3));
    const q = p + p * (1 - p) * (0.6 * t - 0.3);
    const corner = t <= 0.4 ? t / 0.4 : (t - 0.4) / 0.6;
    const from = t <= 0.4 ? [21, 26] : [28, 33];
    const to = t <= 0.4 ? [28, 33] : [42, 19];
    const compact = mix(v, mix(from[j % 2], to[j % 2], corner), check);
    return j % 2
      ? mix(compact, y, mix(1 - (1 - q) ** 2, q, check))
      : mix(compact, 46 + t * (width - 108), q);
  });
  return "M" + points.slice(0, 2).join(" ") + "C" + points.slice(2).join(" ");
}
function sheet(i: number, p: number, width: number) {
  const [x, y, , , , , end] = turns[i];
  const d = Math.sign(end - x);
  const s = clamp(1 - p * 3);
  const point = (u: number, h: number) => {
    const [a, b] = tilt(x + (end - x) * u, y + h * s);
    const t = (i + u) / turns.length;
    const q = p + p * (1 - p) * (0.6 * t - 0.3);
    return [mix(a, 46 + t * (width - 108), q), mix(b, 42, 1 - (1 - q) ** 2)];
  };
  return (
    "M" +
    [
      [0, -2],
      [0.71, -2],
      [0.71, -3.3],
      [1, 0],
      [0.71, 3.3],
      [0.71, 2],
      [0, 2],
    ]
      .map(([u, h]) => point(u, h * d).join(" "))
      .join("L") +
    "Z"
  );
}
type Phase = "closed" | "edit" | "pending" | "done";
type Props = {
  /**
   * Sends the address to your service. Resolve once it is saved, reject to let the visitor try again.
   * Without it the button only pretends: nobody is subscribed.
   */
  onSubscribe?: (email: string) => void | Promise<void>;
  /** The word on the button. The button takes its width. */
  label?: string;
  /** What the button says once the address is saved. */
  doneLabel?: string;
  placeholder?: string;
  tint?: string;
  /** Width of the open field, in px. It never gets wider than the room it has. */
  width?: number;
  speed?: number;
};

export default function Unfold({
  onSubscribe = pretend,
  label = "Get updates",
  doneLabel = "Subscribed",
  placeholder = "Email address",
  tint = "#19c691",
  width = 300,
  speed = 1,
}: Props) {
  const [phase, setPhase] = useState<Phase>("closed");
  const [valid, setValid] = useState(false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId().replace(/:/g, "");
  const editing = phase === "edit",
    open = editing || phase === "pending";
  const done = phase === "done";
  const progress = useRef({ p: 0, t: 0, check: 0 });
  useEffect(() => {
    const node = form.current!;
    const svg = node.querySelector("svg")!;
    const paths = svg.querySelectorAll("path[data-strand]");
    const arrows = svg.querySelectorAll("path[data-sheet]");
    const words = trigger.current!.querySelectorAll("span");
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let small = 0;
    let large = 0;
    // The longer of the two words sets the closed width, an even one to stay centered on whole pixels.
    const measure = () => {
      const word = Math.max(...Array.from(words, (w) => w.offsetWidth));
      small = 76 + 2 * Math.ceil(word / 2);
      large = Math.max(small, Math.min(width, node.parentElement!.clientWidth));
    };
    const state = progress.current;
    const draw = () => {
      const { p, t, check } = state;
      node.style.width = mix(small, large, p) + "px";
      node.style.height = mix(52, 56, p) + "px";
      node.style.setProperty("--reveal", String(clamp((p - 0.52) / 0.48)));
      node.style.setProperty("--hide", String(clamp(1 - p * 3)));

      node.style.setProperty("--lift", (1 - p) * 5 + "px");
      const segments = turns.map((_, i) => strand(i, p, t, large, check));
      const joined = check === 1 || p >= 0.625;
      node.style.setProperty(
        "--confirmed",
        String(clamp((check - 0.55) / 0.45)),
      );
      node.style.setProperty("--ready", String(clamp(1 - check / 0.55)));
      svg.style.setProperty(
        "--depth",
        String((1 - check) * clamp(1 - p * 1.6)),
      );
      paths.forEach((path, i) => {
        if (joined && i !== 0) {
          path.removeAttribute("d");
          return;
        }
        path.setAttribute(
          "stroke-width",
          String(
            mix(
              mix(thickness[i], 1.65, clamp(p * 1.6)),
              mix(3.2, 1.65, p),
              check,
            ),
          ),
        );
        path.setAttribute(
          "d",
          joined
            ? segments.map((d, k) => (k ? d.slice(d.indexOf("C")) : d)).join("")
            : segments[i],
        );
      });
      arrows.forEach((path, i) => {
        path.setAttribute("opacity", String(clamp(1 - check * 8)));
        if (check >= 0.125 || p >= 1 / 3) path.removeAttribute("d");
        else path.setAttribute("d", sheet(i ? 8 : 6, p, large));
      });
    };
    if (done && state.p >= 0.625) state.check = 1;
    const target = open ? state.check : Number(done);
    const from = { ...state };
    const start = performance.now();
    function tick(now: number) {
      const seconds = (Math.max(0, now - start) / 1000) * speed;
      const u = reduce.matches ? 1 : clamp(seconds / (open ? 0.52 : 0.42));
      const response =
        (1 - Math.exp(-6 * u) * (1 + 6 * u)) / (1 - 7 * Math.exp(-6));
      state.check = mix(from.check, target, response);
      state.p = mix(from.p, +open, response);
      state.t = mix(from.t, +valid, 1 - (1 - clamp(u * 1.6)) ** 3);
      draw();
      if (u < 1) raf = requestAnimationFrame(tick);
    }
    measure();
    if (state.p === +open && state.t === +valid && state.check === target)
      draw();
    else tick(start);
    const resize = new ResizeObserver(() => {
      measure();
      draw();
    });
    resize.observe(node.parentElement!);
    words.forEach((w) => resize.observe(w));
    return () => {
      cancelAnimationFrame(raf);
      resize.disconnect();
    };
  }, [open, valid, speed, done, width]);
  useEffect(() => {
    if (!editing) return;
    function away(e: PointerEvent) {
      if (!form.current?.contains(e.target as Node)) {
        input.current?.blur();
        setPhase("closed");
        setError("");
      }
    }
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [editing]);
  useEffect(() => {
    if (!done) return;
    const settle = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 420 / speed;
    const timer = setTimeout(() => setPhase("closed"), HOLD + settle);
    return () => clearTimeout(timer);
  }, [done, speed]);
  // Screen readers must see a part before it takes the focus: React says so a moment later.
  function focus(node: HTMLElement) {
    node.closest("[aria-hidden=true]")?.removeAttribute("aria-hidden");
    node.focus({ preventScroll: true });
  }
  // Focus given back after a click shows no ring: it comes with the first key.
  function release(quiet: boolean) {
    form.current!.toggleAttribute("data-quiet", quiet);
    focus(trigger.current!);
  }
  function close(quiet: boolean) {
    if (!editing) return;
    setPhase("closed");
    setError("");
    release(quiet);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const field = input.current!;
    field.focus({ preventScroll: true });
    if (!field.validity.valid) {
      setError("Enter a valid email address");
      return;
    }
    setPhase("pending");
    try {
      await onSubscribe(field.value.trim());
      if (!form.current) return;
      field.value = "";
      setValid(false);
      if (form.current.contains(document.activeElement)) release(true);
      setPhase("done");
    } catch {
      if (!form.current) return;
      setError("Couldn’t subscribe. Try again.");
      setPhase("edit");
    }
  }
  return (
    <div className="ufd-stage" style={{ "--tint": tint } as CSSProperties}>
      <style>{`
 .ufd-stage{display:grid;place-items:center;width:100%;height:100%;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;--ink:light-dark(#17181a,#fff);--slab:light-dark(#fff,#262626);--soft:color-mix(in srgb,var(--ink) 72%,var(--slab));--base:light-dark(#17181a,var(--slab));--hide:1;--reveal:0;--lift:5px}
 .ufd-stage form{position:relative;margin:0;padding:0;width:max-content;max-width:100%;height:52px;background:var(--base);color:white;border-radius:999px;transition:scale 160ms cubic-bezier(.22,1,.36,1)}
 .ufd-stage form:has(.ufd-start:active){scale:.96}
 .ufd-stage button,.ufd-stage input{appearance:none;box-sizing:border-box;font:inherit;letter-spacing:-.01em;border:none;background:none;color:inherit;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
 .ufd-stage button{position:absolute;cursor:pointer;display:grid;place-items:center;border-radius:999px;touch-action:manipulation;transition:scale 160ms,color 160ms,background-color 160ms}
 .ufd-stage button:focus{outline:none}
 .ufd-stage form:not([data-quiet]) button:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:3px}
 .ufd-stage .ufd-start{position:relative;width:100%;height:100%;padding:0 16px 0 60px;white-space:nowrap;opacity:var(--hide)}
 .ufd-stage .ufd-start span{grid-area:1/1;opacity:var(--ready,1)}
 .ufd-stage .ufd-start span:last-child{opacity:var(--confirmed,0)}
 .ufd-stage .ufd-chain{pointer-events:none;position:absolute;inset:0;overflow:visible;width:100%;height:100%}
 .ufd-stage .ufd-controls{position:absolute;inset:0;opacity:var(--reveal);transform:translateY(var(--lift));display:flex;align-items:center}
 .ufd-stage [aria-hidden=true]:is(.ufd-start,.ufd-controls){pointer-events:none}
 .ufd-stage input{width:calc(100% - 108px);height:36px;margin:0 62px 4px 46px;outline:none;text-overflow:ellipsis;font-size:16px;font-weight:400;caret-color:var(--tint)}
 .ufd-stage input::placeholder{color:#aaa;opacity:1}
 .ufd-stage input:autofill{-webkit-text-fill-color:white;transition:background-color 99999s}
 .ufd-stage .ufd-close{left:4px;width:40px;height:40px;color:#aaa}
 .ufd-stage .ufd-send{right:6px;width:44px;height:44px;background:#414141;color:white}
 .ufd-stage .ufd-send[data-ready=true]{background:var(--tint);color:oklch(from var(--tint) clamp(.18,(.57 - l)*999,1) 0 0)}
 .ufd-stage .ufd-controls button:active{scale:.92}
 .ufd-reader{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
 .ufd-stage .ufd-spin{transform-origin:center;animation:ufd-spin 760ms linear infinite}
 @keyframes ufd-spin{to{transform:rotate(360deg)}}
 .ufd-stage .ufd-note{position:absolute;top:calc(100% + 8px);width:max-content;max-width:90vw;left:50%;transform:translateX(-50%);text-align:center;color:var(--soft);font-size:13px;font-weight:400}
 @media(hover:hover){.ufd-stage form:has(.ufd-start:hover:not(:active)){scale:1.03}.ufd-stage .ufd-close:hover{color:white}.ufd-stage .ufd-send:hover:not(:active){scale:1.035}}
 @media(prefers-reduced-motion:reduce){.ufd-stage *{transition:none!important;scale:none!important;animation:none!important}}
 `}</style>
      <form
        ref={form}
        noValidate
        aria-label="Email updates"
        onSubmit={submit}
        onKeyDown={(e) => {
          e.currentTarget.removeAttribute("data-quiet");
          if (e.key === "Escape") close(false);
        }}
      >
        <svg
          className="ufd-chain"
          aria-hidden="true"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <defs>
            {turns.map((_, i) => (
              <linearGradient
                key={i}
                id={id + i}
                gradientUnits="userSpaceOnUse"
                x1={folded[i][0]}
                x2={folded[i][6]}
                y1={folded[i][1]}
                y2={folded[i][7]}
              >
                {(i < 5
                  ? i % 2
                    ? [-0.16, -0.67, -0.16]
                    : [0.06, 0.6, 0.08]
                  : i === 6 || i === 8
                    ? [0.46, 0.08, -0.14]
                    : [-0.12, 0.04, 0.16]
                ).map((v, k) => (
                  <stop
                    key={k}
                    offset={k / 2}
                    stopColor={`color-mix(in srgb,var(--tint),${v < 0 ? "black" : "white"} calc(${Math.abs(v) * 100}% * var(--depth,1)))`}
                  />
                ))}
              </linearGradient>
            ))}
          </defs>
          {turns.map((_, i) => (
            <path
              key={i}
              data-strand=""
              strokeWidth={thickness[i]}
              d={strand(i, 0, 0, 300, 0)}
              stroke={`url(#${id + i})`}
            />
          ))}
          {[6, 8].map((i) => (
            <path
              key={i}
              data-sheet=""
              d={sheet(i, 0, 300)}
              fill={`url(#${id + i})`}
            />
          ))}
        </svg>
        <button
          type="button"
          className="ufd-start"
          ref={trigger}
          aria-expanded={open}
          aria-label={done ? `${doneLabel}. Subscribe another address` : label}
          aria-controls={id + "email"}
          tabIndex={open ? -1 : 0}
          aria-hidden={open}
          onClick={() => {
            setPhase("edit");
            focus(input.current!);
          }}
        >
          <span aria-hidden="true">{label}</span>
          <span aria-hidden="true">{doneLabel}</span>
        </button>
        <div className="ufd-controls" aria-hidden={!open}>
          <button
            className="ufd-close"
            type="button"
            aria-label="Close"
            disabled={!editing}
            onClick={(e) => close(e.detail > 0)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6L18 18M6 18L18 6" />
            </svg>
          </button>
          <input
            id={id + "email"}
            type="email"
            name="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Email address"
            aria-invalid={!!error}
            aria-describedby={id + "note"}
            required
            ref={input}
            tabIndex={open ? 0 : -1}
            readOnly={phase === "pending"}
            placeholder={placeholder}
            onInput={(e) => {
              const { validity, value } = e.currentTarget;
              setValid(validity.valid && COMPLETE.test(value));
              setError("");
            }}
          />
          <button
            type="submit"
            className="ufd-send"
            aria-busy={phase === "pending"}
            data-ready={valid}
            disabled={!editing}
            aria-label={phase === "pending" ? "Subscribing" : "Subscribe"}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {phase === "pending" ? (
                <circle
                  className="ufd-spin"
                  cx="12"
                  cy="12"
                  r="8"
                  strokeDasharray="34 51"
                />
              ) : (
                <path d="M4 12H20M13 5L20 12L13 19" />
              )}
            </svg>
          </button>
        </div>
        <span className="ufd-note" role="status" id={id + "note"}>
          {error || (phase === "pending" ? "Subscribing…" : "")}
          {done && <span className="ufd-reader">{doneLabel}</span>}
        </span>
      </form>
    </div>
  );
}
