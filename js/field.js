// The field: every piece of work, in full colour, drifting towards you out of the white.
// Hover lifts a card, rules it in blue and plays it.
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

const FPS = 12, FRAME = 1 / FPS;
const BOX = { near: -11, far: -34, gone: -8.5 };
// an even spread with no clumps: each new card takes the next point of a low-discrepancy sequence
function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
const TAN = Math.tan((48 / 2) * Math.PI / 180);

export function createField(canvas, items, opts = {}) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 80);
  const group = new THREE.Group(); scene.add(group);
  const loader = new THREE.TextureLoader();
  const texCache = new Map();
  let theme = opts.theme;
  scene.fog = new THREE.Fog(theme.bg, 400, 500); // effectively off: depth reads through size, never through fading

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

  const cards = [];
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  let spawn = 1;
  function place(c, z) {
    // a fixed spot on screen (u, v in -1..1); the card flies straight at the camera from there
    c.u = halton(spawn, 2) * 2 - 1; c.v = halton(spawn, 3) * 2 - 1; spawn++;
    c.g.position.z = z ?? (BOX.far + rnd() * (BOX.near - BOX.far));
    const s = (0.8 + rnd() * 0.5) * (c.it.weight || 1);
    c.base = s; c.rot = (rnd() - .5) * .22;
    // Swiss: everything sits square to the grid. No tilt.
    c.rot = 0; c.g.rotation.set(0, 0, 0);
    setInk(c);
  }

  function setInk(c) {
    const u = c.pic.material.uniforms;
    u.paper.value.set(theme.bg); u.ink.value.set(theme.ink); if (theme.blue) u.accent.value.set(theme.blue);
  }

  const copies = opts.copies || 3;
  items.forEach((it, idx) => {
    for (let k = 0; k < copies; k++) {
      const ar = it.ar || .5625;
      const h = it.canvas ? 1.5 : 1.6, w = h * ar;
      const g = new THREE.Group();
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true,
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          map: { value: null }, duo: { value: 0 }, ink: { value: new THREE.Color("#111") },
          paper: { value: new THREE.Color("#fff") }, cells: { value: 34 }, aspect: { value: ar }, alpha: { value: 1 }, edge: { value: .006 }, accent: { value: new THREE.Color("#0A5CFF") }
        }])
      });
      mat.uniforms.map.value = texFor(it);
      const pic = new THREE.Mesh(plane, mat);
      pic.scale.set(w, h, 1);
      g.add(pic);
      group.add(g);
      const c = { it, g, pic, w, h, lift: 0, liftT: 0, born: 0, idx: cards.length, copy: k };
      pic.userData.card = c;
      place(c);
      cards.push(c);
    }
  });

  // ---------- interaction ----------
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(-9, -9);
  let hovered = null, pointerIn = false, drag = null;
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let speed = reduce ? 0 : .55, speedT = speed, fast = false;
  const pickables = cards.map(c => c.pic);

  canvas.addEventListener("pointermove", e => {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerIn = true;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      look.tx = THREE.MathUtils.clamp(drag.lx + dx * .0016, -.45, .45);
      look.ty = THREE.MathUtils.clamp(drag.ly + dy * .0012, -.3, .3);
    }
    opts.onMove?.(e.clientX - r.left, e.clientY - r.top);
  });
  canvas.addEventListener("pointerleave", () => { pointerIn = false; setHover(null); });
  canvas.addEventListener("pointerdown", e => { drag = { x: e.clientX, y: e.clientY, lx: look.tx, ly: look.ty, moved: false }; canvas.classList.add("dragging"); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointerup", e => {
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
  let running = false, last = performance.now(), acc = 0, frameNo = 0, start = performance.now();
  cards.forEach(c => { c.born = 0.1 + (Math.abs(c.g.position.z) / 42) * .9 + rnd() * .25; });

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  function tick(now) {
    if (!running) return;
    requestAnimationFrame(tick);
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const t = (now - start) / 1000;
    speed += (speedT - speed) * Math.min(1, dt * 3);

    // smooth: the camera and the drift
    look.x += (look.tx - look.x) * Math.min(1, dt * 5);
    look.y += (look.ty - look.y) * Math.min(1, dt * 5);
    camera.rotation.set(-look.y, -look.x, 0);
    for (const c of cards) {
      c.g.position.z += speed * dt * (c === hovered ? .15 : 1);
      if (c.g.position.z > BOX.gone) { place(c, BOX.far); c.born = t; }
      // fade out as it passes the camera, so nothing swamps the screen
      const near = Math.min(1, Math.max(0, (BOX.gone - c.g.position.z) / .6));
      // keep the whole card inside the frame at its depth
      const d = -c.g.position.z, hh = d * TAN, hw = hh * camera.aspect, sc = c.g.scale.x || c.base;
      const grow = 1.12 * 1.32; // room for the pop and the hover lift
      c.g.position.x = c.u * Math.max(0, hw * .94 - c.w * sc * grow / 2);
      c.g.position.y = c.v * Math.max(0, hh * .84 - c.h * sc * grow / 2) - hh * .02;
      // a card about to pass the camera cuts out on a frame, never fades into a ghost
      c.pic.material.uniforms.alpha.value = near >= 1 ? 1 : 0;
    }

    // stepped: everything that is a "move" of the paper happens on whole 12 fps frames
    acc += dt;
    if (acc >= FRAME) {
      acc %= FRAME; frameNo++;
      if (pointerIn && !drag) {
        ray.setFromCamera(ptr, camera);
        const hit = ray.intersectObjects(pickables, false).find(h => h.object.userData.card && h.object.parent.visible);
        setHover(hit ? hit.object.userData.card : null);
      }
      for (const c of cards) {
        // lift steps a third at a time
        if (c.lift !== c.liftT) c.lift = Math.max(0, Math.min(1, c.lift + (c.liftT > c.lift ? 1 / 3 : -1 / 3)));
        // staging: while one card is the hero, the rest step back a little (72%) in two frames, and come back in one
        const dimT = 1; // critics: see-through dimming muddied the pile, so other cards stay solid
        c.dim = c.dim ?? 1;
        if (c.dim !== dimT) c.dim = dimT < c.dim ? Math.max(dimT, c.dim - .22) : Math.min(dimT, c.dim + .33);
        // pop in out of the fog: 0, 112%, 100%
        const age = t - c.born;
        const pop = age < 0 ? 0 : age < FRAME ? 1.12 : 1;
        const s = c.base * pop * (1 + c.lift * .32);
        c.g.scale.set(s, s, 1);
        const u = c.pic.material.uniforms;
        u.edge.value = c.lift > .5 ? .028 : .006;
        c.lz = c.lift * 1.1;
      }
    }

    // a lifted card comes forward without breaking the drift
    for (const c of cards) c.g.translateZ(c.lz || 0);
    renderer.render(scene, camera);
    for (const c of cards) c.g.translateZ(-(c.lz || 0));
  }

  return {
    start() { if (running) return; running = true; last = performance.now(); resize(); requestAnimationFrame(tick); },
    stop() { running = false; setHover(null); },
    get running() { return running; },
    toggleSpeed() { fast = !fast; speedT = reduce ? 0 : fast ? 5.5 : .55; return fast; },
    newSky() {
      seed = Math.floor(Math.random() * 1e6) + 1; spawn = 1 + Math.floor(Math.random() * 500); const t = (performance.now() - start) / 1000;
      cards.forEach((c, i) => { place(c); c.born = t + (i % 12) * FRAME * .5 + Math.random() * .4; });
    },
    setTheme(th) {
      theme = th; scene.fog.color.set(th.bg);
      cards.forEach(setInk);
    },
    filter(section) { cards.forEach(c => { c.g.visible = section === "all" || c.it.section === section; }); }
  };
}
