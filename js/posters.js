// Code-made covers for fiction and ideas, in the Swiss poster language:
// pure white or electric blue ground, one ink, a shape printed as a grid of squares,
// huge tight type that breaks mid-word and runs to the edge, small spec rows, black registration squares.
// Drawn once into a canvas and reused by the DOM thumbnails, the viewer and the 3D field.

const cache = new Map();
export const BLUE = "#0A5CFF", WHITE = "#FFFFFF", BLACK = "#0A0A0A", ORANGE = "#FF5F1F";
// one strong ground per piece, with the ink that reads best on it
const INKY = "#161616";
export const COLOURS = {
  destined: [INKY, WHITE], paperman: ["#FFD60A", INKY], nightin: [BLUE, WHITE], merchant: ["#E8261C", WHITE],
  altar: [INKY, WHITE], picture: [WHITE, BLUE], aim: ["#FF4FA3", INKY], jazz: ["#00B8D9", INKY],
  zoning: ["#FFD60A", INKY], grape: ["#7A2BD9", WHITE], lead: ["#B8BCC2", INKY], journey: [BLUE, WHITE], maple: ["#0B8F4D", WHITE]
};
const FONT = `"Inter Tight", "Helvetica Neue", Helvetica, Arial, sans-serif`;

function rng(seed) {
  let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Shapes, drawn in black on white into a mask; ink = full, hi = half tone, ground = cut out
const marks = {
  eye(ctx, W, H, c) { const cx = W * .6, cy = H * .5, r = W * .42;
    ctx.fillStyle = c.ink; ctx.beginPath(); ctx.ellipse(cx, cy, r, r * .56, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.ground; ctx.beginPath(); ctx.arc(cx, cy, r * .46, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.hi; ctx.beginPath(); ctx.arc(cx, cy, r * .3, 0, Math.PI * 2); ctx.fill(); },
  bulb(ctx, W, H, c) { const cx = W * .62, cy = H * .46;
    ctx.fillStyle = c.ink; ctx.fillRect(cx - 5, 0, 10, cy - 120);
    ctx.fillStyle = c.hi; ctx.beginPath(); ctx.arc(cx, cy, 150, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.ink; ctx.fillRect(cx - 50, cy - 200, 100, 70); },
  bag(ctx, W, H, c) { const x = W * .3, y = H * .36, w = W * .6, h = H * .44;
    ctx.fillStyle = c.ink; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w * .92, y + h); ctx.lineTo(x + w * .08, y + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = c.ink; ctx.lineWidth = 22; ctx.strokeRect(x + w * .3, y - 90, w * .4, 90);
    ctx.fillStyle = c.hi; ctx.fillRect(x + w * .1, y + 40, w * .8, 40); },
  coin(ctx, W, H, c) { const cx = W * .62, cy = H * .48, r = W * .36;
    ctx.fillStyle = c.ink; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.hi; ctx.beginPath(); ctx.arc(cx, cy, r * .74, 0, Math.PI * 2); ctx.fill(); },
  rings(ctx, W, H, c) { const cx = W * .58, cy = H * .48;
    for (let i = 7; i > 0; i--) { ctx.fillStyle = i % 2 ? c.ink : c.ground; ctx.beginPath(); ctx.arc(cx, cy, i * W * .062, 0, Math.PI * 2); ctx.fill(); } },
  frame(ctx, W, H, c) { const x = W * .22, y = H * .24, w = W * .66, h = H * .5;
    ctx.fillStyle = c.ink; ctx.fillRect(x, y, w, h); ctx.fillStyle = c.ground; ctx.fillRect(x + 34, y + 34, w - 68, h - 68);
    ctx.fillStyle = c.hi; ctx.beginPath(); ctx.moveTo(x + 34, y + h - 34); ctx.lineTo(x + w * .45, y + h * .4); ctx.lineTo(x + w * .7, y + h * .65); ctx.lineTo(x + w - 34, y + h * .3); ctx.lineTo(x + w - 34, y + h - 34); ctx.fill(); },
  target(ctx, W, H, c) { const cx = W * .6, cy = H * .48;
    for (let i = 5; i > 0; i--) { ctx.fillStyle = i % 2 ? c.ink : c.ground; ctx.beginPath(); ctx.arc(cx, cy, i * W * .075, 0, Math.PI * 2); ctx.fill(); } },
  note(ctx, W, H, c) { const x = W * .46, y = H * .3; ctx.fillStyle = c.ink;
    ctx.beginPath(); ctx.ellipse(x, y + 300, 100, 72, -.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x + 76, y - 60, 26, 360); ctx.beginPath(); ctx.moveTo(x + 102, y - 60); ctx.quadraticCurveTo(x + 260, y + 20, x + 200, y + 150); ctx.lineTo(x + 186, y + 136); ctx.quadraticCurveTo(x + 214, y + 40, x + 102, y + 20); ctx.fill(); },
  steps(ctx, W, H, c) { [[.16, .5, c.hi], [.34, .32, c.ink], [.52, .18, c.ink], [.7, .38, c.hi]].forEach(([x, t, col]) => { ctx.fillStyle = col; ctx.fillRect(W * x, H * t, W * .16, H * .9); }); },
  grapes(ctx, W, H, c) { const cx = W * .58, cy = H * .38; ctx.fillStyle = c.ink;
    [[0,0],[-1,0],[1,0],[-.5,1],[.5,1],[0,2],[-1.5,-1],[-.5,-1],[.5,-1],[1.5,-1]].forEach(([i, j], k) => { ctx.fillStyle = k % 3 ? c.ink : c.hi; ctx.beginPath(); ctx.arc(cx + i * 92, cy + j * 84 + 60, 48, 0, Math.PI * 2); ctx.fill(); }); },
  drop(ctx, W, H, c) { const cx = W * .6, cy = H * .48; ctx.fillStyle = c.ink;
    ctx.beginPath(); ctx.moveTo(cx, cy - 280); ctx.bezierCurveTo(cx + 70, cy - 120, cx + 170, cy - 20, cx + 170, cy + 70); ctx.arc(cx, cy + 70, 170, 0, Math.PI); ctx.bezierCurveTo(cx - 170, cy - 20, cx - 70, cy - 120, cx, cy - 280); ctx.fill();
    ctx.fillStyle = c.ground; ctx.font = `700 120px ${FONT}`; ctx.textAlign = "center"; ctx.fillText("Pb", cx, cy + 120); ctx.textAlign = "left"; },
  road(ctx, W, H, c) { ctx.strokeStyle = c.ink; ctx.lineWidth = 90; ctx.lineCap = "butt"; ctx.beginPath();
    ctx.moveTo(W * 1.05, H * .1); ctx.bezierCurveTo(W * .1, H * .3, W * 1.1, H * .6, W * .3, H * 1.05); ctx.stroke();
    ctx.strokeStyle = c.ground; ctx.lineWidth = 10; ctx.setLineDash([34, 30]); ctx.stroke(); ctx.setLineDash([]); }
};

// Print a mask as a screen of squares: each cell's square grows with how much shape is under it
function squares(ctx, mask, W, H, cell, colour) {
  const m = mask.getContext("2d").getImageData(0, 0, W, H).data;
  ctx.fillStyle = colour;
  for (let y = 0; y < H; y += cell) for (let x = 0; x < W; x += cell) {
    let sum = 0, n = 0;
    for (let j = 2; j < cell; j += 4) for (let i = 2; i < cell; i += 4) {
      const px = Math.min(W - 1, x + i), py = Math.min(H - 1, y + j);
      sum += 255 - m[(py * W + px) * 4]; n++;
    }
    const cov = sum / n / 255; if (cov < .04) continue;
    const s = Math.round(cell * Math.sqrt(Math.min(1, cov)) * .96);
    const o = (cell - s) / 2; ctx.fillRect(x + o, y + o, s, s);
  }
}

function spec(ctx, text, x, y, align = "left", size = 21, weight = 500) {
  ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = align;
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
  ctx.fillText(text, x, y); ctx.textAlign = "left";
}

export function poster(item, section) {
  const key = item.id;
  if (cache.has(key)) return cache.get(key);
  const W = 800, H = 1000, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d"), p = item.poster || { words: [item.title || ""], mark: "rings" }, r = rng(item.id);
  // every poster gets its own colour; orange is kept for the small asterisk only
  const [ground, ink] = COLOURS[item.id] || ["#161616", WHITE];
  const screen = ink;
  ctx.fillStyle = ground; ctx.fillRect(0, 0, W, H);

  // thin grid
  ctx.globalAlpha = .2; ctx.fillStyle = ink;
  for (let x = 100; x < W; x += 100) ctx.fillRect(x, 0, 1.5, H);
  for (let y = 100; y < H; y += 100) ctx.fillRect(0, y, W, 1.5);
  ctx.globalAlpha = 1;

  // the shape, screened into squares
  const mask = document.createElement("canvas"); mask.width = W; mask.height = H;
  const mx = mask.getContext("2d"); mx.fillStyle = "#fff"; mx.fillRect(0, 0, W, H);
  (marks[p.mark] || marks.rings)(mx, W, H, { ink: "#000", hi: "#8a8a8a", ground: "#fff" });
  squares(ctx, mask, W, H, 20, screen);

  // top spec row and rule
  const pad = 34, top = 50;
  ctx.fillStyle = ink;
  const date = (item.date || item.sort || "").replace("-", ".");
  const label = ({ fiction: "Fiction", ideas: "Idea", work: "Work" })[section] || "";
  spec(ctx, label, pad, top);
  spec(ctx, item.kind || "", W * .38, top);
  spec(ctx, date, W - pad, top, "right");
  ctx.fillRect(pad, top + 14, W - pad * 2, 2);

  // the words: huge, tight, flush left, allowed to kiss the right edge
  const lower = r() > .5;
  const lines = lower ? p.words.map(w => w.toLowerCase()) : p.words;
  let size = 300;
  const track = s => ("letterSpacing" in ctx) ? (ctx.letterSpacing = `${-s * .06}px`) : 0;
  for (; size > 70; size -= 4) {
    ctx.font = `${lower ? 600 : 700} ${size}px ${FONT}`; track(size);
    const widest = Math.max(...lines.map(w => ctx.measureText(w).width));
    if (widest <= W - pad * 1.2 && lines.length * size * .8 <= H * .66) break;
  }
  const lh = size * (lower ? .8 : .82);
  let y = H - 120 - (lines.length - 1) * lh;
  ctx.font = `${lower ? 600 : 700} ${size}px ${FONT}`; track(size);
  // a knock-out block behind the words so the screen never muddies them
  lines.forEach((w, i) => {
    const tw = ctx.measureText(w).width;
    ctx.fillStyle = ground; ctx.fillRect(pad - 8, y - size * .74, tw + 16, lh);
    ctx.fillStyle = ink; ctx.fillText(w, pad - size * .04, y);
    y += lh;
  });
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";

  // bottom spec row
  ctx.fillStyle = ink;
  ctx.fillRect(pad, H - 74, W - pad * 2, 2);
  const title = item.title || item.client || "";
  spec(ctx, title, pad, H - 44, "left", 21, 600);
  spec(ctx, ground.toUpperCase(), W * .5, H - 44);
  ctx.fillStyle = ["#E8261C", "#FFD60A", "#FF4FA3"].includes(ground) ? ink : ORANGE;
  spec(ctx, "*", W - pad, H - 38, "right", 44, 700);
  ctx.fillStyle = ink;

  // vertical colour codes on the right edge
  ctx.save(); ctx.translate(W - 14, 130); ctx.rotate(Math.PI / 2);
  spec(ctx, `${ground.toUpperCase()}      ${label.toUpperCase()}      ${date}`, 0, 0, "left", 16, 600);
  ctx.restore();

  // registration squares
  ctx.fillStyle = ink;
  ctx.fillRect(pad, 76, 14, 14); ctx.fillRect(W - pad - 14, H - 110, 14, 14);

  cache.set(key, cv);
  return cv;
}

// Blob URLs, made once at boot, keep the page light (no megabytes of inline data)
export async function preparePosters(list) {
  await Promise.all(list.map(([item, section]) => new Promise(res => {
    const cv = poster(item, section);
    if (cv._url) return res();
    cv.toBlob(b => { cv._url = URL.createObjectURL(b); res(); }, "image/jpeg", .9);
  })));
}
export function posterURL(item, section) {
  const cv = poster(item, section);
  return cv._url || (cv._url = cv.toDataURL("image/jpeg", .88));
}
