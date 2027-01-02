import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

export const meta = {
  title: "Melt",
  gesture: "hover",
  tags: ["dna", "typography", "melting", "hero"],
  caption: "Warm a DNA double helix and it opens first where A and T are dense, later in stretches rich in G and C.",
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  keys: {
    ArrowRight: "warm further right",
    ArrowLeft: "warm further left",
    Escape: "let it cool",
  },
  ground: "dark",
  duration: 8200,
};
export const scene = { width: 640, height: 480 };
export const demo = [
  ["wait", 500],
  ["move", 0.36, 0.62, 700],
  ["move", 0.5, 0.5, 1500],
  ["wait", 1500],
  ["move", 0.62, 0.41, 900],
  ["wait", 500],
  ["move", 0.97, 0.95, 600],
  ["wait", 2000],
];
export const params = {
  tint: { color: "#d4683f" },
  size: { value: 1, min: 0.6, max: 1.6, step: 0.05 },
  heat: { value: 1, min: 0.5, max: 1.6, step: 0.05 },
  speed: { value: 1, min: 0, max: 3, step: 0.1 },
};

// The B form of DNA, in angstroms and radians.
const RADIUS = 10;
const RISE = 3.4;
const TWIST = (2 * Math.PI) / 10.5;
const MINOR = (144 * Math.PI) / 180; // from one strand to the other, across the narrow groove
const OPEN_RISE = 6.7; // an unstacked strand is longer than a paired one
const BUBBLE = [6.5, 15.5]; // distance of an open strand from the axis, at the ends and in the middle

// A closed letter lies on the cylinder: its line follows the strand, its height crosses it.
const RUN = Math.hypot(RISE, RADIUS * TWIST);
const [AXIAL, AROUND] = [RISE / RUN, (RADIUS * TWIST) / RUN];

const EYE = 72; // distance of the viewer
const REACH = 130; // base pairs kept on each side of the center
const PAIRS = Array.from({ length: 2 * REACH + 1 }, (_, i) => i - REACH);
const MIDDLE = 44; // the base set at the center of the frame
const PARTNER: Record<string, string> = { A: "T", T: "A", G: "C", C: "G" };

const CAP = 727; // height of a capital, in the units of LETTERS
const MARGIN = [[40, 0], [-40, 0], [0, 40], [0, -40]];
/**
 * The outlines of Inter, regular then bold, centered. Drawn as shapes: the browser moves small text by
 * fractions of a pixel, so letters that glide would shiver.
 */
const LETTERS: Record<string, [string, string]> = {
  A: [
    "M-317 364L-48 -364L51 -364L317 364L223 364L70 -75Q55 -118 37 -174Q18 -230 -11 -321L14 -321Q-14 -230 -33 -174Q-52 -118 -68 -75L-225 364ZM-178 159L-178 81L178 81L178 159Z",
    "M-352 364L-97 -364L97 -364L352 364L186 364L71 9Q50 -60 28 -134Q6 -208 -20 -302L21 -302Q-5 -208 -28 -134Q-50 -60 -72 9L-190 364ZM-190 205L-190 85L190 85L190 205Z",
  ],
  T: [
    "M-281 -286L-281 -364L281 -364L281 -286L45 -286L45 364L-43 364L-43 -286Z",
    "M-296 -235L-296 -364L296 -364L296 -235L75 -235L75 364L-75 364L-75 -235Z",
  ],
  G: [
    "M11 375Q-85 375 -160 327Q-235 279 -278 194Q-321 110 -321 0Q-321 -110 -278 -195Q-236 -280 -160 -328Q-85 -376 11 -376Q70 -376 120 -358Q171 -340 211 -307Q251 -274 278 -229Q305 -183 314 -129L225 -129Q217 -165 198 -196Q178 -226 150 -248Q122 -270 87 -282Q52 -294 11 -294Q-61 -294 -116 -256Q-172 -219 -202 -153Q-233 -87 -233 0Q-233 87 -202 153Q-172 218 -116 256Q-61 293 11 293Q73 293 122 266Q172 238 202 190Q232 141 232 76L260 78L41 78L41 0L319 0L319 78Q319 163 278 230Q237 298 168 336Q98 375 11 375Z",
    "M9 375Q-94 375 -172 328Q-250 281 -294 197Q-337 112 -337 0Q-337 -116 -292 -201Q-247 -285 -169 -330Q-91 -376 7 -376Q69 -376 124 -357Q179 -339 222 -305Q265 -271 292 -224Q320 -178 326 -120L174 -120Q168 -148 154 -171Q140 -193 119 -210Q98 -226 71 -234Q44 -243 11 -243Q-50 -243 -94 -213Q-139 -184 -162 -129Q-186 -75 -186 0Q-186 75 -162 129Q-138 183 -94 213Q-49 243 13 243Q64 243 102 223Q141 204 163 169Q184 134 184 88L220 91L26 91L26 -23L331 -23L331 70Q331 160 290 229Q249 298 176 336Q103 375 9 375Z",
  ],
  C: [
    "M19 375Q-81 375 -157 327Q-233 279 -275 194Q-317 110 -317 0Q-317 -110 -275 -195Q-233 -280 -157 -328Q-81 -376 19 -376Q77 -376 127 -359Q177 -342 216 -309Q256 -277 283 -231Q309 -186 319 -129L229 -129Q221 -168 202 -199Q182 -230 155 -251Q128 -272 93 -283Q59 -294 19 -294Q-57 -294 -113 -256Q-169 -219 -199 -153Q-229 -87 -229 0Q-229 87 -199 153Q-169 218 -113 256Q-57 293 19 293Q59 293 93 282Q127 272 155 251Q182 230 201 199Q221 169 230 129L319 129Q309 186 283 231Q256 277 216 309Q177 341 127 358Q77 375 19 375Z",
    "M13 375Q-86 375 -165 330Q-243 284 -287 200Q-332 116 -332 0Q-332 -116 -288 -201Q-243 -285 -165 -330Q-86 -376 13 -376Q77 -376 132 -357Q187 -338 229 -303Q271 -267 298 -218Q325 -169 334 -108L182 -108Q176 -140 161 -165Q146 -190 125 -208Q103 -225 76 -234Q48 -243 16 -243Q-46 -243 -90 -213Q-134 -183 -158 -129Q-181 -74 -181 0Q-181 74 -158 129Q-134 183 -90 213Q-46 243 16 243Q48 243 75 234Q103 225 124 207Q146 190 160 165Q175 140 182 108L334 108Q325 169 298 218Q271 267 229 302Q186 338 132 356Q77 375 13 375Z",
  ],
};

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
/** The base at any place of a sequence that repeats. */
const baseAt = (bases: string, i: number) => bases.at(i % bases.length)!;

/** A letter at any weight between the two outlines, with the margin that a front letter clears around itself. */
function shape(base: string, weight: number) {
  const [regular, bold] = LETTERS[base];
  const ends = bold.match(/-?\d+/g)!;
  let k = 0;
  const letter = new Path2D(regular.replace(/-?\d+/g, (v) => mix(+v, +ends[k++], (weight - 400) / 300).toFixed(1)));
  const margin = new Path2D();
  for (const [e, f] of MARGIN) margin.addPath(letter, { e, f });
  return { letter, margin };
}

/** Temperature at which each base opens: lower among A and T, and shared with its neighbors. */
function thresholds(bases: string) {
  return Array.from(bases, (_, i) => {
    let [strong, total] = [0, 0];
    for (let j = -4; j <= 4; j++) {
      const weight = Math.exp((-j * j) / 7);
      total += weight;
      if ("GC".includes(baseAt(bases, i + j))) strong += weight;
    }
    return 0.14 + 1.08 * (strong / total);
  });
}

/** Slope of the axis: close to the diagonal of the frame. */
const slope = (w: number, h: number) => -clamp(Math.atan2(h, w) * 0.87, 0.2, 0.9);

type Props = {
  /** One strand, read 5′ to 3′. Only A, T, G and C are kept. It repeats to fill the frame; the partner strand is worked out. */
  sequence?: string;
  /** Color of the bases that have come apart. */
  tint?: string;
  size?: number;
  /** How hot the pointer gets. Low values open A and T only. */
  heat?: number;
  /** Pace of the slow turn at rest. 0 holds still. */
  speed?: number;
  label?: string;
};

export default function Melt({
  // The first 24 codons of green fluorescent protein.
  sequence = "ATGAGTAAAGGAGAAGAACTTTTCACTGGAGTTGTCCCAATTCTTGTTGAATTAGATGGTGATGTTAATGGG",
  tint = "#d4683f",
  size = 1,
  heat = 1,
  speed = 1,
  label = "Warm the DNA",
}: Props) {
  const bases = sequence.toUpperCase().replace(/[^ATGC]/g, "") || "ATGC";
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ bases, melts: [] as number[], tint, size, heat, speed, wake: () => {} });
  const hand = useRef<{ x: number; y: number } | null>(null);
  const [spot, setSpot] = useState(50); // where the keyboard warms, in percent of the frame
  const [heard, setHeard] = useState("closed");

  useEffect(() => {
    Object.assign(live.current, { bases, melts: thresholds(bases), tint, size, heat, speed });
    live.current.wake();
  }, [bases, tint, size, heat, speed]);

  useEffect(() => {
    const node = canvas.current!;
    const ink = node.getContext("2d")!;
    const state = live.current;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const warmth = new Float32Array(PAIRS.length);
    const open = new Float32Array(PAIRS.length);
    const pace = new Float32Array(PAIRS.length);
    const upright = new Float32Array(PAIRS.length); // the angle each pair unwinds to
    const along = new Float32Array(PAIRS.length); // its place on the axis
    const shapes = new Map<string, ReturnType<typeof shape>>();
    let [frame, last, turn, time, seen] = [0, 0, 0.5, 0, true];

    const zoom = () => 4.8 * state.size * (Math.sqrt(node.clientWidth * node.clientHeight) / 290) ** 0.75;

    /** Distance of an open strand from the axis. It grows with the number of open neighbors, so a stretch bulges. */
    function bulge(i: number) {
      let [sum, total] = [0, 0];
      for (let j = -6; j <= 6; j++) {
        const weight = Math.exp((-j * j) / 16);
        total += weight;
        sum += weight * (open[i + j] ?? 0);
      }
      return mix(BUBBLE[0], BUBBLE[1], sum / total);
    }

    /** Open stretches are longer: they push the closed helix away on both sides. */
    function layOut() {
      let [x, drift, total] = [0, 0, 0];
      PAIRS.forEach((n, i) => {
        const rise = mix(RISE, OPEN_RISE, smooth(open[i] / 0.7));
        x += rise / 2;
        along[i] = x;
        x += rise / 2;
        drift += open[i] * (along[i] - n * RISE);
        total += open[i];
      });
      const shift = total > 1e-3 ? drift / total : along[REACH];
      for (let i = 0; i < along.length; i++) along[i] -= shift;
    }

    /** Warms the pairs under the hand, then lets each one open or close. True once nothing moves. */
    function melt(dt: number) {
      const { clientWidth: w, clientHeight: h } = node;
      let [center, near] = [0, 0];
      if (hand.current) {
        const [x, y] = [hand.current.x - w / 2, hand.current.y - h / 2];
        const [scale, tilt] = [zoom(), slope(w, h)];
        center = (x * Math.cos(tilt) + y * Math.sin(tilt)) / scale;
        const off = (y * Math.cos(tilt) - x * Math.sin(tilt)) / scale;
        near = Math.exp(-((off / 24) ** 4));
      }
      let rest = !hand.current;
      PAIRS.forEach((n, i) => {
        const received = near * Math.exp(-(((along[i] - center) / 22) ** 2)) * state.heat;
        const rate = received > warmth[i] ? 3.2 : 1.1;
        warmth[i] += (received - warmth[i]) * (calm.matches ? 1 : 1 - Math.exp(-rate * dt));
        // All or nothing, and an open pair closes a little later than it opened: none waits halfway.
        const melts = state.melts.at((n + MIDDLE) % state.melts.length)! - (open[i] > 0.5 ? 0.03 : -0.03);
        const goal = warmth[i] > melts ? 1 : 0;
        if (calm.matches) [open[i], pace[i]] = [goal, 0];
        else {
          pace[i] += ((goal - open[i]) * 30 - pace[i] * 9) * dt;
          open[i] = clamp(open[i] + pace[i] * dt, 0, 1.06);
        }
        if (Math.abs(goal - open[i]) > 0.002 || Math.abs(pace[i]) > 0.002 || warmth[i] > 0.01) rest = false;
      });
      return rest;
    }

    function draw() {
      const { clientWidth: w, clientHeight: h } = node;
      if (!w || !h) return;
      const density = Math.min(Math.max(2, devicePixelRatio), 3);
      const [pw, ph] = [Math.round(w * density), Math.round(h * density)];
      if (node.width !== pw || node.height !== ph) [node.width, node.height] = [pw, ph];
      ink.setTransform(1, 0, 0, 1, 0, 0);
      ink.clearRect(0, 0, pw, ph);
      const cold = getComputedStyle(node).color;
      const ghost = parseInt(cold.slice(4)) > 128 ? 0.24 : 0.2; // "rgb(255, 255, 255)" on a dark ground
      const scale = zoom() * density;
      const [cos, sin] = [Math.cos(slope(w, h)), Math.sin(slope(w, h))];
      const edge = Math.hypot(w, h) / 2 / zoom() + 12;
      const letters: { base: string; at: number[]; z: number; loose: number; shown: number }[] = [];

      PAIRS.forEach((n, i) => {
        const natural = turn + n * TWIST;
        const loose = open[i];
        const unwound = smooth(loose / 0.62);
        const faced = smooth((loose - 0.36) / 0.64);
        if (loose < 0.01 || unwound === 1) upright[i] = Math.round(natural / (2 * Math.PI)) * 2 * Math.PI;
        if (Math.abs(along[i]) > edge) return;
        const angle = mix(natural, upright[i], unwound);
        const radius = unwound ? mix(RADIUS, bulge(i), unwound) : RADIUS;
        const lean = faced ? Math.atan2(bulge(i + 1) - bulge(i - 1), 2 * OPEN_RISE) : 0;
        const base = baseAt(state.bases, n + MIDDLE);
        // A pair that has far to turn would cross the others alone: it fades on the way.
        const travel = Math.abs(natural - upright[i]) / Math.PI;
        const hidden = smooth(travel * 1.6 - 0.2) * smooth(unwound * (1 - unwound) * 8);

        for (const partner of [false, true]) {
          const theta = angle + (partner ? mix(MINOR, Math.PI, unwound) : 0);
          const sway = calm.matches ? 0 : faced;
          const seed = n * 2.4 + (partner ? 1.3 : 0);
          const [y, z] = [Math.cos(theta) * radius + sway * 0.7 * Math.sin(time * 1.7 + seed), Math.sin(theta) * radius * (1 - faced)];
          const x = along[i] + sway * 0.35 * Math.sin(time * 1.3 + seed * 2);
          const near = EYE / (EYE - z);

          const way = partner ? -1 : 1; // the strands run in opposite directions
          const closed = [AXIAL * way, -AROUND * Math.sin(theta) * way, AROUND * way, AXIAL * Math.sin(theta) * way];
          const roll = partner ? Math.PI * (1 - faced) - lean : lean;
          const facing = [Math.cos(roll), Math.sin(roll), -Math.sin(roll), Math.cos(roll)];
          const [ax, ay, bx, by] = closed.map((v, k) => mix(v, facing[k], faced));
          const wide = (mix(7.6, 7.9, faced) / CAP) * 0.8 * near * scale;
          const tall = (mix(8.6, 8.8, faced) / CAP) * near * scale;

          // Screen axes: x to the right and y down, turned by the slope.
          const place = (px: number, py: number) => [px * cos + py * sin, px * sin - py * cos];
          const [ux, uy] = place(ax * wide, ay * wide);
          const [vx, vy] = place(bx * tall, by * tall);
          const [cx, cy] = place(x * near * scale, y * near * scale);
          letters.push({
            base: partner ? PARTNER[base] : base,
            at: [ux, uy, -vx, -vy, pw / 2 + cx, ph / 2 + cy],
            z: z / RADIUS,
            loose,
            // A letter seen from its edge is only a hair: let it go.
            shown: smooth(Math.abs(ux * vy - uy * vx) / (wide * tall) / 0.22) * (1 - hidden),
          });
        }
      });

      letters.sort((a, b) => a.z - b.z);
      for (const { base, at, z, loose, shown } of letters) {
        if (shown < 0.02) continue;
        const front = smooth((z + 1.1) / 1.8);
        const tone = smooth(loose * 1.4);
        const weight = Math.max(400, Math.round(mix(mix(200, 700, front), 560, tone) / 10) * 10);
        const key = base + weight;
        if (!shapes.has(key)) shapes.set(key, shape(base, weight));
        const { letter, margin } = shapes.get(key)!;
        ink.setTransform(at[0], at[1], at[2], at[3], at[4], at[5]);
        const cleared = smooth(shown * 2 - 1);
        if (front > 0.5 && cleared) {
          ink.globalAlpha = cleared;
          ink.globalCompositeOperation = "destination-out";
          ink.fill(margin);
          ink.globalCompositeOperation = "source-over";
        }
        ink.fillStyle = tone ? `color-mix(in srgb, ${state.tint} ${tone * 100}%, ${cold})` : cold;
        ink.globalAlpha = mix(mix(ghost, 1, front), 1, tone) * shown;
        ink.fill(letter);
      }
    }

    function tick(now: number) {
      frame = 0;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let rest = true;
      const steps = calm.matches ? 12 : 3; // without motion, one frame has to reach the end
      for (let k = 0; k < steps; k++) {
        layOut();
        rest = melt(dt / steps);
      }
      layOut();
      if (!calm.matches) {
        time += dt;
        turn += dt * 0.13 * state.speed;
      }
      draw();
      const still = calm.matches || (rest && !state.speed);
      if (seen && !still) frame = requestAnimationFrame(tick);
    }
    state.wake = () => {
      if (frame || !seen) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };

    const size = new ResizeObserver(() => state.wake());
    size.observe(node);
    const sight = new IntersectionObserver(([entry]) => {
      seen = entry.isIntersecting;
      state.wake();
    });
    sight.observe(node);
    // The ink follows light-dark(): its short transition tells when the ground has changed.
    const wake = () => state.wake();
    node.addEventListener("transitionend", wake);
    calm.addEventListener("change", wake);
    return () => {
      cancelAnimationFrame(frame);
      state.wake = () => {};
      size.disconnect();
      sight.disconnect();
      node.removeEventListener("transitionend", wake);
      calm.removeEventListener("change", wake);
    };
  }, []);

  function warm(place: { x: number; y: number } | null) {
    hand.current = place;
    live.current.wake();
  }
  function warmUnder(e: PointerEvent<HTMLCanvasElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const zoom = e.currentTarget.clientWidth / box.width;
    warm({ x: (e.clientX - box.left) * zoom, y: (e.clientY - box.top) * zoom });
  }
  function onKeyDown(e: KeyboardEvent<HTMLCanvasElement>) {
    const steps: Record<string, number> = { ArrowRight: 4, ArrowUp: 4, ArrowLeft: -4, ArrowDown: -4, Home: -100, End: 100, Enter: 0, " ": 0 };
    if (e.key === "Escape") {
      setHeard("closed");
      return warm(null);
    }
    if (!(e.key in steps)) return;
    e.preventDefault();
    const to = clamp(spot + steps[e.key], 0, 100);
    setSpot(to);
    setHeard(`warm at ${to}%`);
    const { clientWidth: w, clientHeight: h } = e.currentTarget;
    warm({ x: (to / 100) * w, y: h / 2 + (to / 100 - 0.5) * w * Math.tan(slope(w, h)) });
  }

  return (
    <div className="mlt">
      <style>{`
.mlt{position:relative;width:100%;height:100%;overflow:hidden}
.mlt canvas{display:block;width:100%;height:100%;color:light-dark(#17181a,#fff);transition:color 1ms!important;touch-action:pan-y;user-select:none;-webkit-user-select:none;outline:none;-webkit-tap-highlight-color:transparent}
.mlt canvas:focus-visible{outline:2px solid light-dark(#2231dd,#8c9bff);outline-offset:-4px}
.mlt p{position:absolute;width:1px;height:1px;margin:0;overflow:hidden;clip-path:inset(50%)}
`}</style>
      <canvas
        ref={canvas}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={spot}
        aria-valuetext={heard}
        onPointerDown={warmUnder}
        onPointerMove={warmUnder}
        onPointerLeave={() => warm(null)}
        onPointerCancel={() => warm(null)}
        onBlur={() => {
          setHeard("closed");
          warm(null);
        }}
        onKeyDown={onKeyDown}
      />
      <p>{`A DNA double helix written in its own letters. One strand starts with ${[...bases.slice(0, 12)].join(" ")}.`}</p>
    </div>
  );
}
