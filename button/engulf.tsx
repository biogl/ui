import { useLayoutEffect, useRef, useState } from "react";

export const meta = {
  title: "Engulf",
  gesture: "drag",
  keys: {
    Enter: "toggle",
    Space: "toggle",
    ArrowDown: "save",
    ArrowUp: "remove",
  },
  tags: ["endocytosis", "membrane"],
  author: {
    name: "Pierre Natiez",
    url: "https://x.com/tieepie",
    avatar: "https://unavatar.io/x/tieepie",
  },
  ground: "dark",
  duration: 4500,
  caption:
    "Endocytosis in replay, with a bookmark as cargo, illustrative scale, colors and timing, and machinery omitted.",
};
export const scene = { width: 458, height: 350 };
export const params = {
  cargo: { value: "graphite", options: ["graphite", "ivory"] },
  speed: { value: 1, min: 0.5, max: 2, step: 0.1 },
  size: { value: 44, min: 32, max: 48, step: 2 },
};
export const demo = [
  ["move", 0.5, 0.41],
  ["down"],
  ["move", 0.5, 0.54, 650],
  ["move", 0.5, 0.59, 310],
  ["wait", 310],
  ["up"],
  ["wait", 1060],
  ["click", 0.5, 0.54],
  ["wait", 990],
];

const width = 268,
  height = 160,
  resolution = 4;
const radius = 36,
  offset = 2.5,
  threshold = 0.78,
  pinch = 0.63,
  split = 0.68;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
function smooth(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}
function drawToken(
  ctx: CanvasRenderingContext2D,
  finish: string,
  size: number,
  dark: boolean,
  fill: number,
) {
  const ivory = finish === "ivory";
  ctx.scale(size / 44, size / 44);
  const surface = ctx.createLinearGradient(0, -22, 0, 22);
  const rim = ctx.createLinearGradient(0, -22, 0, 22);
  surface.addColorStop(0, ivory ? "#ffffff" : "#666666");
  surface.addColorStop(0.4, ivory ? "#fff1c9" : "#565656");
  surface.addColorStop(1, ivory ? "#f6cf84" : "#171717");
  rim.addColorStop(0, ivory ? "#ffffff" : "#a6a6a6");
  rim.addColorStop(0.45, ivory ? "#ffdc90" : dark ? "#515151" : "#313131");
  rim.addColorStop(1, ivory ? "#be8b45" : "#2a2a2a");

  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -0.55, 20.9, 0, Math.PI * 2);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-7, 7.25);
  ctx.lineTo(-7, -6.5);
  ctx.arcTo(-7, -9, -4.5, -9, 2.5);
  ctx.lineTo(4.5, -9);
  ctx.arcTo(7, -9, 7, -6.5, 2.5);
  ctx.lineTo(7, 7.25);
  ctx.quadraticCurveTo(7, 8.5, 5.9, 7.86);
  ctx.lineTo(0, 4.35);
  ctx.lineTo(-5.9, 7.86);
  ctx.quadraticCurveTo(-7, 8.5, -7, 7.25);
  ctx.closePath();
  ctx.lineWidth = 2;
  ctx.lineJoin = "round";
  const silver = ctx.createLinearGradient(0, -5, 0, 6);
  silver.addColorStop(0, "#ffffff");
  silver.addColorStop(0.39, "#adadad");
  silver.addColorStop(1, "#a9a9a9");
  ctx.strokeStyle = ctx.fillStyle = ivory ? "#242424" : silver;
  ctx.stroke();
  if (fill > 0) {
    ctx.clip();
    ctx.fillRect(-8, 9 - 19 * fill, 16, 19);
  }
}

// At scission the two lips of the neck are 0.1 px apart: they fuse there, at their innermost point, into one
// continuous membrane (no free edge), and the small U they make opens into a shallow dip that flattens.
const curl = 5.2,
  neckAtScission = 3.55;
// Gap between the midlines of the U floor and the vesicle top at scission. Two bilayers touch at 7 px.
const gapAtScission =
  Math.sqrt((radius + curl) ** 2 - (curl + neckAtScission) ** 2) -
  radius -
  neckAtScission;
const snap = 7 - gapAtScission;
// Where the neck starts to stretch: the lips are already curled past vertical here.
const stretch = 0.55,
  // Tube speed at scission, relative to its mean: the vesicle hands over to the membrane at full speed.
  exit = 2;
function relaxed(base: number, e: number) {
  const a = (Math.PI / 2) * (1 - e),
    sin = Math.sin(a);
  const w = neckAtScission + (6 - neckAtScission) * e;
  const py = base + curl - curl * Math.cos(a);
  const n = sin > 1e-3 ? w / sin : 0;
  return { a, w, py, n, yc: py - n * Math.cos(a), sh: w + curl * sin };
}
// The right half of the relaxed membrane, from its middle outward, as points along its midline.
function relaxedPoints(g: ReturnType<typeof relaxed>, base: number) {
  const points: [number, number][] = [];
  if (g.n > 0)
    for (let i = 0; i <= 24; i++) {
      const t = (g.a * i) / 24;
      points.push([g.n * Math.sin(t), g.yc + g.n * Math.cos(t)]);
    }
  else points.push([0, g.py], [g.w, g.py]);
  for (let i = 1; i <= 24; i++) {
    const f = -Math.PI / 2 - g.a + (g.a * i) / 24;
    points.push([g.sh + curl * Math.cos(f), base + curl + curl * Math.sin(f)]);
  }
  points.push([width / 2, base]);
  return points;
}

function draw(
  ctx: CanvasRenderingContext2D,
  p: number,
  cargo: string,
  size: number,
  dark: boolean,
) {
  const closed = p >= split;
  const squeeze = smooth((p - pinch) / (split - pinch));
  // One continuous move, no stop between phases: while the neck tightens it stretches into a short tube and the
  // pocket keeps sinking, and the vesicle leaves at the speed it had (cubic Hermite blends, slopes matched).
  const v = clamp((p - split) / (1 - split));
  const release = smooth(v);
  const u = clamp((p - stretch) / (split - stretch));
  const tube = snap * (3 * u * u - 2 * u * u * u + exit * (u * u * u - u * u));
  const leave =
    (32 - snap) * (3 * v * v - 2 * v * v * v) +
    ((exit * snap * (1 - split)) / (split - stretch)) *
      (v * v * v - 2 * v * v + v);
  // Slow the shoulders before the two sides touch.
  const pull = clamp(p / pinch);
  const end = clamp((pull - 0.67) / 0.33);
  const reach = pull + 0.33 * end * end * (1 - end);
  const bend = 5.2 + 46.8 * (1 - reach) ** 2;
  const neck = neckAtScission + 1 - squeeze;
  const depthAtNeck = 5.2 + Math.sqrt((radius + 5.2) ** 2 - (5.2 + neck) ** 2);
  const depth = reach * (depthAtNeck + 15) - 15;
  const angle = Math.acos((bend - depth) / (radius + bend));
  const shoulder = (radius + bend) * Math.sin(angle);
  const base = 77 - 25 * reach - 0.18 * squeeze - 20 * release;
  const cy = base + depth + tube + leave;
  ctx.setTransform(resolution, 0, 0, resolution, (width * resolution) / 2, 0);
  ctx.clearRect(-width / 2, 0, width, height);
  const midline = new Path2D();
  midline.moveTo(-width / 2, base);
  const top = relaxed(base, smooth(release / 0.75));
  if (closed) {
    midline.lineTo(-top.sh, base);
    midline.arc(-top.sh, base + curl, curl, -Math.PI / 2, top.a - Math.PI / 2);
    if (top.n > 0)
      midline.arc(
        0,
        top.yc,
        top.n,
        Math.PI / 2 + top.a,
        Math.PI / 2 - top.a,
        true,
      );
    else midline.lineTo(top.w, top.py);
    midline.arc(top.sh, base + curl, curl, -Math.PI / 2 - top.a, -Math.PI / 2);
    midline.lineTo(width / 2, base);
  } else {
    // The tube is a straight stretch inserted at the lips' innermost point, once they curl past vertical.
    const lip = Math.max(0, angle - Math.PI / 2);
    midline.arc(
      -shoulder,
      base + bend,
      bend,
      -Math.PI / 2,
      angle - Math.PI / 2 - lip,
    );
    if (lip > 0) midline.arc(-shoulder, base + bend + tube, bend, 0, lip);
    midline.arc(0, cy, radius, Math.PI / 2 + angle, Math.PI / 2 - angle, true);
    if (lip > 0)
      midline.arc(
        shoulder,
        base + bend + tube,
        bend,
        -Math.PI / 2 - angle,
        -Math.PI,
      );
    midline.arc(
      shoulder,
      base + bend,
      bend,
      -Math.PI / 2 - angle + lip,
      -Math.PI / 2,
    );
    midline.lineTo(width / 2, base);
  }
  const pitch = 2.15;
  // One pass per membrane: after scission the vesicle is painted over the plasma membrane it just left.
  function paint(
    path: Path2D,
    place: (lipid: typeof addLipid, k: number) => void,
  ) {
    ctx.lineWidth = 7;
    ctx.strokeStyle = dark ? "#979797" : "#898989";
    ctx.stroke(path);
    ctx.lineWidth = 3.1;
    ctx.strokeStyle = dark ? "#333333" : "#dedede";
    ctx.stroke(path);
    ctx.lineCap = "round";
    ctx.lineWidth = 0.52;
    ctx.strokeStyle = dark ? "#414141" : "#d0d0d0";
    ctx.fillStyle = dark ? "#a1a1a1" : "#797979";
    heads = new Path2D();
    ctx.beginPath();
    for (const k of [-1, 1]) place(addLipid, k);
    ctx.stroke();
    ctx.fill(heads);
  }
  let heads = new Path2D();
  function addLipid(x: number, y: number, nx: number, ny: number) {
    const hx = x + nx * offset,
      hy = y + ny * offset;
    heads.moveTo(hx + 0.94, hy);
    heads.arc(hx, hy, 0.94, 0, Math.PI * 2);
    for (const side of [-1, 1]) {
      ctx.moveTo(hx + ny * side * 0.4, hy - nx * side * 0.4);
      ctx.lineTo(
        x + nx * 0.3 + ny * side * 0.48,
        y + ny * 0.3 - nx * side * 0.48,
      );
    }
  }
  // Keep the angular spacing through scission, with the origin at the pocket floor.
  const spacing = (k: number) => {
    const arc = radius + k * offset;
    return (2 * Math.PI * arc) / Math.round((2 * Math.PI * arc) / pitch);
  };
  // The relaxed midline and its normals, shared by both leaflets.
  const mid = closed
    ? relaxedPoints(top, base).filter(
        (q, i, all) =>
          i === 0 ||
          Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 1e-6,
      )
    : [];
  const normals = mid.map((_, i) => {
    const a = mid[Math.max(0, i - 1)],
      b = mid[Math.min(mid.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  });
  paint(midline, (lipid, k) => {
    const step = spacing(k);
    if (closed) {
      // Walk this leaflet's own line, so the spacing stays even through the curls.
      const line = mid.map((q, i) => [
        q[0] + normals[i][0] * k * offset,
        q[1] + normals[i][1] * k * offset,
      ]);
      let next = step / 2;
      for (let i = 1, at = 0; i < line.length; i++) {
        const l = Math.hypot(
          line[i][0] - line[i - 1][0],
          line[i][1] - line[i - 1][1],
        );
        for (; next <= at + l && l > 0; next += step) {
          const f = (next - at) / l,
            px = mid[i - 1][0] + (mid[i][0] - mid[i - 1][0]) * f,
            py = mid[i - 1][1] + (mid[i][1] - mid[i - 1][1]) * f,
            nx = normals[i - 1][0] + (normals[i][0] - normals[i - 1][0]) * f,
            ny = normals[i - 1][1] + (normals[i][1] - normals[i - 1][1]) * f,
            nl = Math.hypot(nx, ny) || 1;
          for (const sign of [-1, 1])
            lipid(px * sign, py, (k * sign * nx) / nl, (k * ny) / nl);
        }
        at += l;
      }
      return;
    }
    const arc = radius + k * offset,
      fillet = bend - k * offset;
    const length = (radius + bend) * angle + tube;
    const total = length + width / 2 - shoulder;
    for (let i = 0; i < Math.ceil(total / step); i++) {
      const s = (i + 0.5) * step;
      let x = width / 2 - total + s,
        y = base,
        a = 0;
      if (s < length) {
        if (s < arc * angle) {
          a = s / arc;
          x = radius * Math.sin(a);
          y = cy + radius * Math.cos(a);
        } else {
          // Down from the top of the lip: upper curl, tube, lower curl.
          const r = length - s,
            upper = (fillet * Math.PI) / 2;
          a =
            r < upper
              ? r / fillet
              : r < upper + tube
                ? Math.PI / 2
                : (r - tube) / fillet;
          const drop = r < upper ? 0 : r < upper + tube ? r - upper : tube;
          x = shoulder - bend * Math.sin(a);
          y = base + bend + drop - bend * Math.cos(a);
        }
      }
      for (const sign of [-1, 1])
        lipid(x * sign, y, k * sign * Math.sin(a), k * Math.cos(a));
    }
  });
  if (closed) {
    const vesicle = new Path2D();
    vesicle.arc(0, cy, radius, 0, Math.PI * 2);
    paint(vesicle, (lipid, k) => {
      const count = Math.round((2 * Math.PI * (radius + k * offset)) / pitch);
      for (let i = 0; i < count; i++) {
        const a = ((i + 0.5) * 2 * Math.PI) / count,
          x = Math.sin(a),
          y = Math.cos(a);
        lipid(radius * x, cy + radius * y, x * k, y * k);
      }
    });
  }

  ctx.save();
  ctx.translate(0, cy);
  drawToken(ctx, cargo, size, dark, smooth((p - 0.25) / 0.67));
  ctx.restore();
  const mask = ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
  for (const [u, opacity] of [
    [0, 0],
    [0.12, 0.32],
    [0.36, 1],
    [0.64, 1],
    [0.88, 0.32],
    [1, 0],
  ]) {
    mask.addColorStop(u, "rgba(0,0,0," + opacity + ")");
  }
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = mask;
  ctx.fillRect(-width / 2, 0, width, height);
  ctx.globalCompositeOperation = "source-over";
  return cy;
}

type Props = {
  cargo?: string;
  speed?: number;
  size?: number;
  defaultSaved?: boolean;
  onChange?: (saved: boolean) => void;
};
export default function Engulf({
  cargo = "graphite",
  speed = 1,
  size = 44,
  defaultSaved = false,
  onChange,
}: Props) {
  const [saved, setSaved] = useState(defaultSaved);
  const canvas = useRef<HTMLCanvasElement>(null);
  const progress = useRef(Number(defaultSaved));
  const render = useRef((p: number) => {});
  const frame = useRef(0);
  const motion = useRef({
    velocity: 0,
    target: Number(defaultSaved),
    last: 0,
  });
  const drag = useRef<{
    id: number;
    y: number;
    x: number;
    start: number;
    moved: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    const node = canvas.current!;
    const output = node.getContext("2d")!;
    const buffer = document.createElement("canvas");
    buffer.width = width * resolution;
    buffer.height = height * resolution;
    const ctx = buffer.getContext("2d")!;
    // Two 2:1 passes retain all sixteen samples on standard-density displays.
    const half = document.createElement("canvas");
    half.width = width * 2;
    half.height = height * 2;
    const downsample = half.getContext("2d")!;
    downsample.globalCompositeOperation = "copy";

    let dark = false;
    const label = node.nextElementSibling as HTMLElement;
    const grip = label.nextElementSibling as HTMLElement;

    render.current = (p) => {
      progress.current = p;
      const center = draw(
        ctx,
        p,
        cargo,
        Math.max(32, Math.min(48, size)),
        dark,
      );
      label.style.transform = "translate3d(0," + (center - 62) * 0.91 + "px,0)";
      grip.style.transform = "translate3d(0," + center + "px,0)";
      const twoPass = node.width < half.width;
      if (twoPass) downsample.drawImage(buffer, 0, 0, half.width, half.height);
      output.drawImage(twoPass ? half : buffer, 0, 0, node.width, node.height);
    };
    const refresh = () => {
      dark = getComputedStyle(node).color === "rgb(255, 255, 255)";
      const ratio = Math.min(4, window.devicePixelRatio || 1);
      if (node.width !== Math.round(width * ratio)) {
        node.width = Math.round(width * ratio);
        node.height = Math.round(height * ratio);
      }
      output.globalCompositeOperation = "copy";
      render.current(progress.current);
    };
    window.addEventListener("resize", refresh);
    refresh();
    const media = matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", refresh);
    const watcher = new MutationObserver(refresh);
    for (
      let owner: HTMLElement | null = node.parentElement;
      owner;
      owner = owner.parentElement
    )
      watcher.observe(owner, {
        attributes: true,
        attributeFilter: ["class", "style", "data-theme"],
      });
    return () => {
      watcher.disconnect();
      window.removeEventListener("resize", refresh);
      media.removeEventListener("change", refresh);
    };
  }, [cargo, size]);
  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);
  // A critically damped follower keeps the same response across frame rates.
  function follow(target: number) {
    const m = motion.current;
    m.target = target;
    const rate = 62;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      m.velocity = 0;
      render.current(target);
      return;
    }
    if (frame.current) return;
    function tick(now: number) {
      const dt = Math.max(0, Math.min(0.04, (now - m.last) / 1000));
      m.last = now;
      const x = progress.current - m.target;
      const c = m.velocity + rate * x;
      const decay = Math.exp(-rate * dt);
      let next = m.target + (x + c * dt) * decay;
      m.velocity = (m.velocity - rate * c * dt) * decay;
      if (
        drag.current &&
        drag.current.start <= pinch &&
        next > pinch &&
        m.target <= pinch
      ) {
        next = pinch;
        m.velocity = 0;
      }
      if (Math.abs(next - m.target) < 0.00025 && Math.abs(m.velocity) < 0.008) {
        frame.current = 0;
        m.velocity = 0;
        render.current(m.target);
        return;
      }
      render.current(clamp(next));
      frame.current = requestAnimationFrame(tick);
    }
    m.last = performance.now() - 8;
    tick(performance.now());
  }
  function settle(next: boolean) {
    drag.current = null;
    if (next !== saved) {
      setSaved(next);
      onChange?.(next);
    }
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    const m = motion.current;
    const start = progress.current;
    const target = Number(next);
    const travel = target - start;
    if (
      Math.abs(travel) < 0.00025 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      m.velocity = 0;
      render.current(target);
      return;
    }
    // Reserve enough time for the neck even on a short release.
    const seconds = (0.34 + 0.44 * Math.abs(travel)) / Math.max(0.5, speed);
    const initial = Math.min(
      2.4,
      Math.max(-0.25, (m.velocity * seconds) / travel),
    );
    const began = performance.now();
    function settleFrame(now: number) {
      const t = clamp((now - began) / (1000 * seconds));
      const remaining = 1 - t;
      const ease = smooth(t) + initial * t * remaining * remaining;
      m.velocity =
        (travel * (6 * t * remaining + initial * remaining * (1 - 3 * t))) /
        seconds;
      render.current(clamp(start + travel * ease));
      frame.current = t < 1 ? requestAnimationFrame(settleFrame) : 0;
    }
    frame.current = requestAnimationFrame(settleFrame);
  }
  function cancel() {
    if (drag.current) settle(saved);
  }
  return (
    <div className="eng-root">
      <style>{`
 .eng-root{display:grid;place-items:center;width:100%;height:100%}
 .eng-action{position:relative;display:grid;justify-items:center;align-content:start;width:min(268px,100%);height:186px;border:0;padding:0;background:none;color:inherit;font:500 14px/20px Inter,"Helvetica Neue",Helvetica,Arial,sans-serif;letter-spacing:-0.03em;cursor:grab;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;-webkit-font-smoothing:antialiased}
 .eng-action:active{cursor:grabbing}
 .eng-action[data-pointer]:focus{outline:none}
 .eng-action:focus-visible:not([data-pointer]){outline:2px solid currentColor;outline-offset:4px;border-radius:12px}
 .eng-action canvas{display:block;width:100%;height:auto;aspect-ratio:268/160;color:light-dark(black,white)}
 .eng-grip{position:absolute;top:-32px;width:64px;height:64px;border-radius:50%;touch-action:none}
 .eng-action span{position:absolute;top:117px;color:light-dark(#565656,#bcbcbc);white-space:nowrap}
 `}</style>
      <button
        type="button"
        className="eng-action"
        aria-label="Pull down to save"
        aria-pressed={saved}
        onClick={(e) => {
          if (e.detail === 0) settle(!saved);
        }}
        onKeyDown={(e) => {
          delete e.currentTarget.dataset.pointer;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            settle(e.key === "ArrowDown");
          }
          if (e.key === "Escape") cancel();
        }}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || drag.current) return;
          cancelAnimationFrame(frame.current);
          frame.current = 0;
          motion.current.velocity = 0;
          e.preventDefault();
          e.currentTarget.dataset.pointer = "";
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            start: progress.current,
            moved: false,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(e.clientX - d.x, dy) < 4) return;
          d.moved = true;
          const origin =
            d.start <= pinch
              ? (threshold * d.start) / pinch
              : threshold + ((1 - threshold) * (d.start - pinch)) / (1 - pinch);
          const distance = clamp(origin + dy / 66);
          const p =
            distance <= threshold
              ? (pinch * distance) / threshold
              : pinch +
                ((1 - pinch) * (distance - threshold)) / (1 - threshold);
          // Crossing the pinch commits at once: no release step to learn.
          if (saved ? p < pinch : p >= pinch) settle(!saved);
          else follow(p);
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          settle(d.moved ? saved : !saved);
        }}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onBlur={(e) => {
          delete e.currentTarget.dataset.pointer;
          cancel();
        }}
      >
        <canvas ref={canvas} width={width} height={height} aria-hidden="true" />
        <span>{saved ? "Saved" : "Pull down to save"}</span>
        {/* Only the cargo keeps a finger that pulls: around it, the page scrolls. */}
        <i className="eng-grip" />
      </button>
    </div>
  );
}
