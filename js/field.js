// The field: an endless space of cards, every piece of work repeated at random on all sides,
// drifting on a slow wandering course. Cards wrap round out of sight, so it never runs out.
// Hover slows the world, lifts a card, rules it in blue and plays it.
import * as THREE from "three";

const VERT = /* glsl */`
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform sampler2D map; uniform float duo; uniform vec3 ink; uniform vec3 paper; uniform float cells; uniform float aspect; uniform float alpha; uniform float edge; uniform vec3 accent;
#include <fog_pars_fragment>
varying vec2 vUv;
void main() {
  // rounded corners, and a thin ink rule round the edge
  vec2 hs = vec2(aspect, 1.0) * .5;
  vec2 p = (vUv - .5) * vec2(aspect, 1.0);
  float r = .016;
  vec2 q = abs(p) - hs + r;
  float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; // true signed distance, inside too
  float aa = fwidth(d) * 1.2;
  float inside = 1.0 - smoothstep(-aa, aa, d);
  if (inside < .01) discard;
  vec4 tex = texture2D(map, vUv);
  float l = dot(tex.rgb, vec3(.299, .587, .114));
  // printed as a screen of squares, one ink on the ground colour
  vec2 g = vec2(vUv.x * aspect, vUv.y) * cells;
  vec2 f = fract(g) - .5;
  float side = sqrt(clamp(1.0 - l * 1.05, 0.0, 1.0)) * .5;
  float sq = max(abs(f.x), abs(f.y));
  float w = fwidth(sq) * 1.1;
  float m = 1.0 - smoothstep(side - w, side + w, sq);
  vec3 ht = mix(paper, ink, m);
  vec3 col = mix(tex.rgb, ht, duo);
  float rule = smoothstep(-edge - aa, -edge + aa, d);
  col = mix(col, edge > .01 ? accent : ink, rule);
  gl_FragColor = vec4(col, alpha * inside);
  #include <fog_fragment>
}`;

const FAR = 34;          // how deep the space runs in front of the camera
const BACK = 3;          // a little room behind, so wrapped cards are born out of sight
const NEAR_IN = 7.5, NEAR_OUT = 3.2; // cards fade out between these distances as they pass you
const FOV = 50, TAN = Math.tan((FOV / 2) * Math.PI / 180);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function createField(canvas, items, opts = {}) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
  const loader = new THREE.TextureLoader();
  const texCache = new Map();
  let theme = opts.theme;
  scene.fog = new THREE.Fog(theme.bg, 400, 500); // off: depth reads through size and the soft fade at the far end

  const plane = new THREE.PlaneGeometry(1, 1);
  function texFor(it) {
    const key = it.canvas ? "c:" + it.id : it.img;
    if (texCache.has(key)) return texCache.get(key);
    let t;
    if (it.canvas) t = new THREE.CanvasTexture(it.canvas);
    else t = loader.load(it.img, tx => { tx.needsUpdate = true; });
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
    texCache.set(key, t); return t;
  }

  // the box of space around the camera; it widens with the screen so the edges are always full
  const box = { x: 20, y: 14 };
  function sizeBox() {
    const hh = FAR * TAN, hw = hh * camera.aspect;
    box.x = hw * 1.25 + 3; box.y = hh * 1.25 + 3;
  }

  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  const cards = [];
  // enough copies that the space always feels full, each one placed on its own
  const copies = opts.copies || Math.max(2, Math.ceil(150 / Math.max(1, items.length)));
  items.forEach(it => {
    for (let k = 0; k < copies; k++) {
      const ar = it.ar || .5625;
      const h = it.canvas ? 1.5 : 1.6, w = h * ar;
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true,
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          map: { value: null }, duo: { value: 0 }, ink: { value: new THREE.Color("#111") },
          paper: { value: new THREE.Color("#fff") }, cells: { value: 34 }, aspect: { value: ar }, alpha: { value: 1 }, edge: { value: .006 }, accent: { value: new THREE.Color("#0A5CFF") }
        }])
      });
      mat.uniforms.map.value = texFor(it);
      const pic = new THREE.Mesh(plane, mat);
      scene.add(pic);
      const c = { it, pic, w, h, x: 0, y: 0, z: 0, lift: 0, liftT: 0, show: 1, showT: 1, appear: 1, vis: 1 };
      pic.userData.card = c;
      cards.push(c);
    }
  });

  function scatter(c, zRange) {
    c.x = (rnd() * 2 - 1) * box.x;
    c.y = (rnd() * 2 - 1) * box.y;
    c.z = zRange ? zRange[0] + rnd() * (zRange[1] - zRange[0]) : -FAR + rnd() * (FAR + BACK);
    c.base = (0.85 + rnd() * 0.55) * (c.it.weight || 1);
    // each card has a little drift of its own, so the space never moves as one sheet
    c.vx = (rnd() - .5) * .16; c.vy = (rnd() - .5) * .12; c.vz = (rnd() - .5) * .25;
  }
  function setInk(c) {
    const u = c.pic.material.uniforms;
    u.paper.value.set(theme.bg); u.ink.value.set(theme.ink); if (theme.blue) u.accent.value.set(theme.blue);
  }
  cards.forEach(c => { scatter(c); setInk(c); });

  // ---------- interaction ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(-9, -9);
  let hovered = null, pointerIn = false, drag = null;
  const look = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0 };
  const BASE = reduce ? 0 : 1.15;
  let speed = BASE, speedT = BASE, fast = false, calm = 1;

  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerIn = true;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      look.tx = THREE.MathUtils.clamp(drag.lx + dx * .0018, -.6, .6);
      look.ty = THREE.MathUtils.clamp(drag.ly + dy * .0014, -.4, .4);
    }
    opts.onMove?.(e.clientX - r.left, e.clientY - r.top);
  });
  canvas.addEventListener("pointerleave", () => { pointerIn = false; setHover(null); });
  canvas.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, lx: look.tx, ly: look.ty, moved: false }; canvas.classList.add("dragging"); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointerup", () => {
    canvas.classList.remove("dragging");
    const wasDrag = drag?.moved; drag = null;
    if (!wasDrag && hovered) opts.onPick?.(hovered.it);
  });

  function setHover(c) {
    if (c === hovered) return;
    if (hovered) { hovered.liftT = 0; stopVideo(hovered); }
    hovered = c;
    if (c) { c.liftT = 1; startVideo(c); }
    canvas.style.cursor = c ? "pointer" : "";
    opts.onHover?.(c ? c.it : null);
  }
  function startVideo(c) {
    if (!c.it.video || reduce) return;
    const v = document.createElement("video");
    Object.assign(v, { src: c.it.video, muted: true, loop: true, playsInline: true, crossOrigin: "anonymous" });
    v.play().then(() => {
      if (hovered !== c) { v.pause(); return; }
      const vt = new THREE.VideoTexture(v); vt.colorSpace = THREE.SRGBColorSpace;
      c.video = { v, vt }; c.pic.material.uniforms.map.value = vt;
    }).catch(() => {});
  }
  function stopVideo(c) {
    if (!c.video) return;
    c.video.v.pause(); c.video.v.removeAttribute("src"); c.video.v.load(); c.video.vt.dispose();
    c.pic.material.uniforms.map.value = texFor(c.it); c.video = null;
  }

  // ---------- loop ----------
  let running = false, last = performance.now(), t = 0;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); sizeBox();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  const pickables = () => cards.filter(c => c.pic.visible && c.vis > .6).map(c => c.pic);

  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;

    // the world eases to a near stop while you look at something
    calm += ((hovered ? .1 : 1) - calm) * damp(4, dt);
    speed += (speedT - speed) * damp(2.5, dt);
    const s = speed * calm;
    // a slow wandering course: forward, with a sideways and vertical sway made of unrelated sines
    const wx = (Math.sin(t * .071) + .6 * Math.sin(t * .043 + 1.3)) * .38;
    const wy = (Math.sin(t * .053 + 2.1) + .5 * Math.sin(t * .031 + .4)) * .22;

    // camera: drag to look, plus a whisper of the pointer and the course
    if (pointerIn && !drag) { look.px = ptr.x * .05; look.py = ptr.y * .035; } else { look.px *= .96; look.py *= .96; }
    const k = damp(5, dt);
    look.x += (look.tx + look.px - look.x) * k;
    look.y += (look.ty - look.py - look.y) * k;
    camera.rotation.set(-look.y, -look.x, wx * .04, "YXZ");

    const W = box.x * 2, H = box.y * 2, D = FAR + BACK;
    for (const c of cards) {
      const mine = c === hovered ? .15 : 1;
      c.x += (c.vx * calm - wx * s) * dt * mine;
      c.y += (c.vy * calm - wy * s) * dt * mine;
      c.z += (c.vz * calm + s) * dt * mine;
      // wrap round out of sight; a card that passes you is reborn far away somewhere new
      if (c.z > BACK) { c.z -= D; c.x = (rnd() * 2 - 1) * box.x; c.y = (rnd() * 2 - 1) * box.y; }
      else if (c.z < -FAR) c.z += D;
      if (c.x > box.x) c.x -= W; else if (c.x < -box.x) c.x += W;
      if (c.y > box.y) c.y -= H; else if (c.y < -box.y) c.y += H;

      c.lift += (c.liftT - c.lift) * damp(c.liftT > c.lift ? 14 : 9, dt);
      c.vis += (c.show - c.vis) * damp(6, dt);
      c.appear = Math.min(1, c.appear + dt * 1.6);
      const ap = 1 - Math.pow(1 - Math.max(0, c.appear), 3);

      // soft at every edge of the space, so nothing ever pops in or out
      const d = -c.z;
      const a = smooth(-FAR, -FAR + FAR * .1, c.z)           // far end: a short fade, so few cards are ever half there
              * smooth(NEAR_OUT, NEAR_IN, d)                    // passing the camera
              * smooth(box.x, box.x * .82, Math.abs(c.x))       // left and right
              * smooth(box.y, box.y * .82, Math.abs(c.y))       // top and bottom
              * c.vis * ap;
      const u = c.pic.material.uniforms;
      u.alpha.value = Math.max(a, c.lift * .999);
      u.edge.value = .006 + c.lift * .022;
      c.pic.visible = u.alpha.value > .003;

      const sc = c.base * (1 + c.lift * .22) * (.92 + .08 * ap);
      c.pic.scale.set(c.w * sc, c.h * sc, 1);
      // a lifted card comes forward towards you without leaving its place in the drift
      const f = c.lift * 1.0 / Math.max(1, d) ;
      c.pic.position.set(c.x * (1 - f), c.y * (1 - f), c.z + c.lift * 1.0);
      // the card you're looking at always sits on top, even if another drifts in front of it
      const top = c.lift > .02;
      c.pic.renderOrder = top ? 10 : 0;
      if (c.pic.material.depthTest === top) c.pic.material.depthTest = !top;
    }

    if (pointerIn && !drag) {
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(pickables(), false)[0];
      setHover(hit ? hit.object.userData.card : null);
    }
    renderer.render(scene, camera);
  }

  return {
    start() { if (running) return; running = true; last = performance.now(); resize(); requestAnimationFrame(tick); },
    stop() { running = false; setHover(null); },
    get running() { return running; },
    toggleSpeed() { fast = !fast; speedT = reduce ? 0 : fast ? 7 : BASE; return fast; },
    newSky() {
      seed = Math.floor(Math.random() * 1e6) + 1;
      cards.forEach(c => { scatter(c); c.appear = -rnd() * .5; });
    },
    setTheme(th) { theme = th; scene.fog.color.set(th.bg); cards.forEach(setInk); },
    filter(section) { cards.forEach(c => { c.show = section === "all" || c.it.section === section ? 1 : 0; }); }
  };
}
