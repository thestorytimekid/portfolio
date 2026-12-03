// The field: every picture of every piece, floating in space all round you, and you drift through it for ever.
// Drag (or a finger, or the arrows) looks round, turning on a little when let go; the wheel, a trackpad or a pinch
// flies forwards and back, gliding back to the drift; >> speeds you on for a moment; a click opens a picture.
//
// The space: a cube of cells, one picture to a cell (shaken about in it), and the cube repeats every way, so
// there is no end to it. Each picture is drawn where it is nearest you, within half a cube. Far off a picture
// sits under the ground's colour and comes through it as it nears; it melts back as you fly through it.
// Everything is opaque, so nothing needs sorting and nothing is see-through. The whole view sits under a
// slight fish-eye. Plain WebGL 2, one draw per picture, small mipmapped textures put on the GPU one a frame.

const PIC_W = 200;            // every picture's size (the side of a square of the same area), in world units
const CELL = 600;             // the room each picture has, every way
const SHAKE = 0.32;           // how far a picture sits off its cell's middle, of a cell
const FILL = 1000;            // about how many pictures the cube holds (the work repeats to fill it)
const FOV = 62 * Math.PI / 180;
const LENS = -0.1;            // the fish-eye: less than 0, the edges stretch a little
const FAR_FADE = 0.15;        // of half a cube: closer than this, full colour; out to half a cube, under the ground
const NEAR = [60, 220];       // this close a picture goes under the ground too (gone at the first)
const DRIFT = 45;             // units a second, left alone
const WARP = 2600, WARP_MS = 1800, WARP_FOV = 14 * Math.PI / 180;
const GLIDE = 2.2, WARP_RISE = 3, PUSH_IN = 20, WHEEL = 9, MAX_SPEED = 5000, STEP_FLY = 1400;
const SPIN_SLOW = 3.2, KEY_TURN = 0.12, CLICK_PX = 6;
const TEX_W = 512;            // textures are made this wide at most: sharp at field size, quick to upload

const VERT = `#version 300 es
in vec3 aMid; in vec2 aCorner; in vec2 aUv;
uniform vec3 uCam, uRight, uUp, uFwd; uniform float uL, uF, uNear; uniform vec2 uHalf;
out vec2 vUv; out float vDist;
void main() {
  vec3 rel = mod(aMid - uCam + 0.5 * uL, uL) - 0.5 * uL;
  vDist = length(rel);
  vUv = aUv;
  float zc = dot(rel, uFwd);
  if (zc < uNear) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 xy = vec2(dot(rel, uRight), dot(rel, uUp)) + aCorner;
  gl_Position = vec4(xy * uF / zc / uHalf, clamp(vDist / (0.5 * uL) * 2.0 - 1.0, -1.0, 1.0), 1.0);
}`;
const FRAG = `#version 300 es
precision highp float;
in vec2 vUv; in float vDist;
uniform sampler2D uTex; uniform int uMode; uniform vec3 uWell, uBg; uniform vec4 uFade;
out vec4 o;
void main() {
  float far = clamp((uFade.y - vDist) / (uFade.y - uFade.x), 0.0, 1.0);
  float fade = (1.0 - (1.0 - far) * (1.0 - far)) * clamp((vDist - uFade.z) / (uFade.w - uFade.z), 0.0, 1.0);
  if (fade <= 0.0) discard;
  vec3 c = uMode == 0 ? uWell : texture(uTex, vUv).rgb;
  o = vec4(mix(uBg, c, fade), 1.0);
}`;
const POST_VERT = `#version 300 es
out vec2 vQ;
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vQ = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const POST_FRAG = `#version 300 es
precision highp float;
in vec2 vQ; uniform sampler2D uScene; uniform float uK, uA; out vec4 o;
void main() {
  float r2 = (vQ.x * vQ.x * uA * uA + vQ.y * vQ.y) / (uA * uA + 1.0);
  o = texture(uScene, vQ * (1.0 + uK * r2) * 0.5 + 0.5);
}`;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const n = Math.hypot(...a); return a.map(x => x / n); };
const mod = (a, n) => ((a % n) + n) % n;
const square = (f, u) => { f = unit(f); const r = unit(cross(f, u)); return { r, u: cross(r, f), f }; };

// any CSS colour to [r, g, b] 0-1, by painting it
const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
function rgb(css) {
  paint.fillStyle = "#000"; paint.fillStyle = css || "#000"; paint.fillRect(0, 0, 1, 1);
  return [...paint.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(n => n / 255);
}

export function createField(canvas, items, opts = {}) {
  const CALM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
  if (!gl) throw new Error("no WebGL 2");

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  const prog = program(VERT, FRAG), post = program(POST_VERT, POST_FRAG);
  const U = {}, P = {};
  for (const n of ["uCam", "uRight", "uUp", "uFwd", "uL", "uF", "uNear", "uHalf", "uTex", "uMode", "uWell", "uBg", "uFade"]) U[n] = gl.getUniformLocation(prog, n);
  for (const n of ["uScene", "uK", "uA"]) P[n] = gl.getUniformLocation(post, n);

  // ---------- the sky ----------
  // each picture repeats to fill the cube; all copies of one picture sit together in the buffer, so one draw each
  const copies = Math.max(1, Math.round(FILL / Math.max(1, items.length)));
  // every picture the same area (a tall reel narrower, a wide one shorter), the starred work a little bigger
  const pics = items.map(it => { const s = PIC_W * (it.weight || 1), ar = it.ar || .8; return { it, w: s * Math.sqrt(ar), h: s / Math.sqrt(ar), tex: null, pos: [], show: true }; });
  const total = pics.length * copies;
  const n = Math.ceil(Math.cbrt(total)), L = n * CELL;
  const buf = gl.createBuffer();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const STRIDE = 7 * 4;
  [["aMid", 3, 0], ["aCorner", 2, 12], ["aUv", 2, 20]].forEach(([name, size, off]) => {
    const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE, off);
  });
  const postVao = gl.createVertexArray();

  function scatter() {
    const cells = Array.from({ length: n ** 3 }, (_, i) => i);
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const shake = () => (Math.random() * 2 - 1) * SHAKE * CELL;
    let k = 0;
    for (const p of pics) {
      p.pos = [];
      for (let c = 0; c < copies; c++) {
        const cell = cells[k++];
        p.pos.push([cell % n, Math.floor(cell / n) % n, Math.floor(cell / n / n)].map(x => (x + 0.5) * CELL + shake()));
      }
    }
    const v = new Float32Array(total * 6 * 7);
    let o = 0;
    for (const p of pics) {
      const hw = p.w / 2, hh = p.h / 2;
      for (const m of p.pos) for (const c of [[-hw, hh, 0, 0], [-hw, -hh, 0, 1], [hw, hh, 1, 0], [hw, hh, 1, 0], [-hw, -hh, 0, 1], [hw, -hh, 1, 1]]) { v.set(m, o); v.set(c, o + 3); o += 7; }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  }
  scatter();

  let cam = [Math.random() * L, Math.random() * L, Math.random() * L];
  const a0 = Math.random() * 2 * Math.PI;
  let view = square([Math.sin(a0), 0, -Math.cos(a0)], [0, 1, 0]);

  // ---------- textures: decoded off the main thread, small, put on the GPU one a frame ----------
  const uploads = [];
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");   // looked up once, not per picture
  async function bitmapOf(it) {
    if (it.canvas) return createImageBitmap(it.canvas, { resizeWidth: Math.min(TEX_W, it.canvas.width), resizeQuality: "high" });
    const blob = await (await fetch(it.img)).blob();
    const full = await createImageBitmap(blob);
    if (full.width <= TEX_W) return full;
    const small = await createImageBitmap(full, { resizeWidth: TEX_W, resizeQuality: "high" }); full.close(); return small;
  }
  (async () => {
    const queue = [...pics].sort((a, b) => (b.it.weight || 1) - (a.it.weight || 1));
    const worker = async () => { for (let p; (p = queue.shift());) { try { uploads.push({ p, bm: await bitmapOf(p.it) }); } catch (e) { /* stays a plain card */ } } };
    await Promise.all([worker(), worker(), worker(), worker()]);
  })();
  function upload({ p, bm }) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bm);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    bm.close?.();
    p.tex = t;
  }

  // ---------- the scene, drawn into a texture the fish-eye bends ----------
  let target = null;
  function sceneSize(w, h) {
    if (target?.w === w && target?.h === h) return target;
    if (target) { gl.deleteFramebuffer(target.fb); gl.deleteRenderbuffer(target.depth); gl.deleteTexture(target.tex); }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return (target = { w, h, fb, depth, tex });
  }

  let bg = [1, 1, 1], well = [.94, .94, .94];
  function colours(th) {
    bg = rgb(th.bg);
    const ink = rgb(th.ink);
    well = bg.map((b, i) => b + (ink[i] - b) * .12);
  }
  colours(opts.theme);

  // ---------- moving ----------
  let W = 0, H = 0, F = 1, running = false, raf = 0, last = 0;
  let speed = 0, accel = 0, pushing = 0, spin = [0, 0], warpUntil = 0, drift = !CALM;

  function turn(dx, dy) {
    const a = dx / F, b = dy / F, { r, u, f } = view;
    const f1 = f.map((x, k) => x * Math.cos(a) - r[k] * Math.sin(a));
    const f2 = f1.map((x, k) => x * Math.cos(b) + u[k] * Math.sin(b));
    const u2 = u.map((x, k) => x * Math.cos(b) - f1[k] * Math.sin(b));
    view = square(f2, u2);
  }
  function push(v) {
    if (CALM) cam = cam.map((c, k) => mod(c + view.f[k] * v * 0.25, L));
    else pushing = Math.max(-MAX_SPEED - speed, Math.min(MAX_SPEED - speed, pushing + v));
  }
  function warp() { if (CALM) return push(STEP_FLY * 3); warpUntil = performance.now() + WARP_MS; }

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = r.width; H = r.height;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function draw(t) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(draw);
    if (!W || !H) return;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;

    // speed eases to its aim as a critically damped spring: no kick at a warp's start or end
    const warping = t < warpUntil;
    const aim = warping ? WARP : drift ? DRIFT : 0;
    const w = 2 * (warping ? WARP_RISE : GLIDE);
    accel += (w * w * (aim - speed) - 2 * w * accel) * dt;
    speed += accel * dt;
    if (pushing) {
      const take = Math.abs(pushing) < 1 ? pushing : pushing * (1 - Math.exp(-PUSH_IN * dt));
      pushing -= take; speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, speed + take));
    }
    if (speed) cam = cam.map((c, k) => mod(c + view.f[k] * speed * dt, L));
    if (spin[0] || spin[1]) {
      turn(spin[0] * dt, spin[1] * dt);
      spin = spin.map(v => v * Math.exp(-SPIN_SLOW * dt));
      if (Math.hypot(...spin) < 4) spin = [0, 0];
    }

    const dpr = Math.min(2, devicePixelRatio || 1);
    const cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    F = H / 2 / Math.tan((FOV + WARP_FOV * Math.min(1, Math.max(0, speed / WARP))) / 2);

    const sc = sceneSize(cw, ch);
    gl.bindFramebuffer(gl.FRAMEBUFFER, sc.fb);
    gl.viewport(0, 0, cw, ch);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.clearColor(...bg, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(U.uCam, ...cam);
    gl.uniform3f(U.uRight, ...view.r);
    gl.uniform3f(U.uUp, ...view.u);
    gl.uniform3f(U.uFwd, ...view.f);
    gl.uniform1f(U.uL, L);
    gl.uniform1f(U.uF, F);
    gl.uniform1f(U.uNear, NEAR[0]);
    gl.uniform2f(U.uHalf, W / 2, H / 2);
    gl.uniform3f(U.uWell, ...well);
    gl.uniform3f(U.uBg, ...bg);
    gl.uniform4f(U.uFade, L / 2 * FAR_FADE, L / 2, NEAR[0], NEAR[1]);
    gl.uniform1i(U.uTex, 0);
    gl.activeTexture(gl.TEXTURE0);
    pics.forEach((p, i) => {
      if (!p.show) return;
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.uniform1i(U.uMode, p.tex ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, i * copies * 6, copies * 6);
    });

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(post);
    gl.bindVertexArray(postVao);
    gl.bindTexture(gl.TEXTURE_2D, sc.tex);
    gl.uniform1i(P.uScene, 0);
    gl.uniform1f(P.uK, LENS);
    gl.uniform1f(P.uA, W / H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // one new picture on the GPU a frame, so loading never drops a frame
    if (uploads.length) upload(uploads.shift());
  }

  // ---------- picking ----------
  function unbend(x, y) {
    const qx = (x - W / 2) / (W / 2), qy = (y - H / 2) / (H / 2), a = W / H;
    const k = 1 + LENS * (qx * qx * a * a + qy * qy) / (a * a + 1);
    return [W / 2 + qx * k * W / 2, H / 2 + qy * k * H / 2];
  }
  function pick(x, y) {
    const [sx, sy] = unbend(x, y);
    let best = null, bestZ = Infinity;
    for (const p of pics) {
      if (!p.show) continue;
      for (const pos of p.pos) {
        const rel = [0, 1, 2].map(k => mod(pos[k] - cam[k] + L / 2, L) - L / 2);
        const d = Math.hypot(...rel), zc = dot(rel, view.f);
        if (zc < NEAR[0] || d > L / 2) continue;
        const fade = Math.min(1, (L / 2 - d) / (L / 2 * (1 - FAR_FADE)), (d - NEAR[0]) / (NEAR[1] - NEAR[0]));
        if (fade < .5) continue;
        const px = W / 2 + dot(rel, view.r) * F / zc, py = H / 2 - dot(rel, view.u) * F / zc;
        if (Math.abs(sx - px) <= p.w / 2 * F / zc && Math.abs(sy - py) <= p.h / 2 * F / zc && zc < bestZ) { best = p; bestZ = zc; }
      }
    }
    return best;
  }

  // ---------- input ----------
  const points = new Map();
  let moved = 0, dragging = false, pinch = null, track = [];
  const at = e => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  canvas.addEventListener("pointerdown", e => {
    if (e.button) return;
    points.set(e.pointerId, at(e));
    moved = 0; spin = [0, 0];
    track = [{ ...at(e), t: e.timeStamp }];
    if (points.size === 2) { const [a, b] = [...points.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); dragging = true; }
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", e => {
    const was = points.get(e.pointerId);
    if (!was) { if (e.pointerType === "mouse") { const p = at(e); canvas.classList.toggle("over", !!pick(p.x, p.y)); } return; }
    const now = at(e);
    if (points.size === 1) {
      moved += Math.hypot(now.x - was.x, now.y - was.y);
      if (!dragging && moved > CLICK_PX) { dragging = true; canvas.classList.add("dragging"); }
      if (dragging) turn(now.x - was.x, now.y - was.y);
      track.push({ ...now, t: e.timeStamp });
      while (track.length > 2 && e.timeStamp - track[0].t > 80) track.shift();
    } else if (pinch) {
      const [a, b] = [...points.entries()].map(([id, p]) => (id === e.pointerId ? now : p));
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      push((d - pinch) * WHEEL * 0.6); pinch = d;
    }
    points.set(e.pointerId, now);
  });
  const up = e => {
    if (!points.has(e.pointerId)) return;
    points.delete(e.pointerId);
    if (points.size === 1) { pinch = null; track = []; return; }
    if (points.size) return;
    canvas.classList.remove("dragging");
    pinch = null;
    if (!dragging && e.type === "pointerup") { const p = pick(...Object.values(at(e))); if (p) opts.onPick?.(p.it); }
    if (dragging && !CALM && track.length > 1 && e.timeStamp - track.at(-1).t < 60) {
      const a = track[0], z = track.at(-1), dt = Math.max(16, z.t - a.t) / 1000;
      spin = [(z.x - a.x) / dt, (z.y - a.y) / dt];
    }
    dragging = false;
  };
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", () => canvas.classList.remove("over"));
  canvas.addEventListener("wheel", e => {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : 1;
    push(-e.deltaY * k * (e.ctrlKey ? 4 : 1) * WHEEL);
    if (e.deltaX && !e.ctrlKey) turn(-e.deltaX * k, 0);
  }, { passive: false });
  addEventListener("keydown", e => {
    if (!running || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select")) return;
    const look = { ArrowLeft: [KEY_TURN, 0], ArrowRight: [-KEY_TURN, 0], ArrowUp: [0, KEY_TURN], ArrowDown: [0, -KEY_TURN] }[e.code];
    const free = e.target === document.body || e.target === canvas || e.target === document.documentElement;
    if (look && free) { e.preventDefault(); turn(look[0] * F, look[1] * F); }
    else if (e.key === "+" || e.key === "=" || e.code === "KeyW") push(STEP_FLY);
    else if (e.key === "-" || e.key === "_") push(-STEP_FLY);
    else if (e.code === "Space" && free) { e.preventDefault(); drift = !drift && !CALM; }
  });

  return {
    start() { if (running) return; running = true; last = 0; resize(); raf = requestAnimationFrame(draw); },
    stop() { running = false; cancelAnimationFrame(raf); raf = 0; },
    get running() { return running; },
    toggleSpeed() { warp(); return false; },
    // a new sky: a jump through space, the pictures moving while it's at full speed
    newSky() { if (CALM) { scatter(); return; } warp(); setTimeout(scatter, WARP_MS * 0.4); },
    setTheme(th) { colours(th); },
    filter(section) { pics.forEach(p => { p.show = section === "all" || p.it.section === section; }); }
  };
}
