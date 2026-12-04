import { createField } from "./field.js?v=7";
import { poster, posterURL, preparePosters, COLOURS } from "./posters.js?v=6";

const S = window.SITE;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s = "") => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// storage can be blocked (private modes, strict cookie settings): never let that stop the site
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmtDate = d => { const [y, m] = d.split("-"); return m ? `${MONTHS[+m - 1]} ${y}` : y; };
const media = id => `media/${id}`;

/* ---------- One list of everything ---------- */
const WORK_SORT = { mmh: "2026-08", bartlett: "2026-06", brooks: "2026-05", maple: "2025-10", aakash: "2025-06" };
const SECTIONS = { work: "Work", fiction: "Fiction", ideas: "Ideas" };
// a cover that reads at thumbnail size, where the first frame doesn't
const COVER = { mmh: "mmh_DO1GOtSDOZD" };
const dot = d => (d || "").replace("-", ".");
const count = n => String(n).padStart(2, "0");

const pieces = [
  ...S.work.map(w => ({
    section: "work", id: w.id, title: w.client, kind: w.kind, sub: w.show, sort: WORK_SORT[w.id] || "2025-01",
    meta: [w.kind, w.years].filter(Boolean).join(" · "), star: ["bartlett", "maple"].includes(w.id), data: w,
    cover: w.reels?.[0]?.id || w.posts?.[0]?.id || (w.id === "maple" ? null : w.beforeAfter?.[1]?.[0]),
    stat: w.hero
  })),
  ...S.fiction.map(f => ({ section: "fiction", id: f.id, title: f.title, kind: f.kind, sub: f.line, sort: f.date, meta: `${f.kind} · ${fmtDate(f.date)}`, data: f })),
  ...S.ideas.map(f => ({ section: "ideas", id: f.id, title: f.title, kind: f.kind, sub: f.line, sort: f.date, meta: `${f.kind} · ${fmtDate(f.date)}`, data: f }))
];
// one order everywhere (menu, grid, labels): newest first within each section
const SEC_I = { work: 0, fiction: 1, ideas: 2 };
pieces.sort((a, b) => SEC_I[a.section] - SEC_I[b.section] || b.sort.localeCompare(a.sort));
const order = p => { const l = pieces.filter(x => x.section === p.section); return `${count(l.indexOf(p) + 1)}/${count(l.length)}`; };
const byKey = new Map(pieces.map(p => [`${p.section}/${p.id}`, p]));

// The pictures of a piece, in order: reels, posts, before and after, or its poster
function picturesOf(p) {
  const d = p.data;
  if (p.section !== "work") return [{ kind: "poster", p, cap: d.line }];
  const out = [];
  (d.reels || []).forEach(r => out.push({ kind: "reel", id: r.id, cap: r.cap, num: r.num, ig: r.ig }));
  (d.posts || []).forEach(r => out.push({ kind: "post", id: r.id, cap: r.cap, num: r.num, ig: r.ig }));
  (d.beforeAfter || []).forEach(([id, cap]) => out.push({ kind: "post", id, cap }));
  if (!out.length) out.push({ kind: "poster", p, cap: d.lede });
  return out;
}

// Maple has no pictures of its own: give it a code-made cover like the fiction and ideas
const maple = pieces.find(p => p.id === "maple");
if (maple) maple.data.poster = { words: ["$300", "TO", "$63."], mark: "target" };

function coverEl(p, opts = {}) {
  const pics = picturesOf(p);
  const first = pics[0];
  if (first.kind === "poster") {
    const img = new Image(); img.alt = ""; img.src = posterURL(p.data, p.section === "work" ? "work" : p.section); img.decoding = "async";
    return img;
  }
  const img = new Image(); img.alt = ""; img.loading = "lazy"; img.decoding = "async"; img.src = media((COVER[p.id] || first.id) + ".jpg");
  img.className = "mono";
  return img;
}

/* ---------- Left: the folding menu ---------- */
function buildTree() {
  const tree = $("#tree");
  const groups = Object.entries(SECTIONS).map(([key, label]) => {
    const list = pieces.filter(p => p.section === key);
    return `<details ${key !== "ideas" ? "open" : ""} data-sec="${key}">
      <summary class="dots"><span class="box"></span>${label}<span class="count">${count(list.length)}</span></summary>
      <a class="dots" href="#/${key}">All ${label.toLowerCase()}<span class="count">${count(list.length)}</span></a>
      ${list.map(p => `<a class="dots" href="#/${key}/${p.id}">${esc(p.title)}<span class="count">${dot(p.sort)}</span></a>`).join("")}
    </details>`;
  }).join("");
  tree.innerHTML = `<a class="home dots" href="#/">Home</a>${groups}
    <details data-sec="about"><summary class="dots"><span class="box"></span>About</summary>
      <a class="dots" href="#/about">About me</a><a class="dots" href="#/about">CV</a><a class="dots" href="mailto:${S.email}">Email me</a></details>`;
}

/* ---------- Right: contents list ---------- */
const state = { filter: "all", order: "new", q: "" };
function buildFeed() {
  let list = pieces.filter(p => state.filter === "all" || p.section === state.filter);
  if (state.q) { const q = state.q.toLowerCase(); list = list.filter(p => (p.title + p.sub + p.kind).toLowerCase().includes(q)); }
  list.sort((a, b) => state.order === "new" ? ((+!!b.star) - (+!!a.star)) || b.sort.localeCompare(a.sort) : a.sort.localeCompare(b.sort));
  const feed = $("#feed");
  feed.innerHTML = "";
  if (!list.length) { feed.append(h(`<p class="empty">Nothing here with that word in it. Yet.</p>`)); return; }
  list.forEach((p, i) => {
    const big = false;
    const el = h(`<a class="item ${big ? "lead-item" : ""} pop" style="--d:${Math.min(i, 5) * 45}ms" href="#/${p.section}/${p.id}">
      <div class="pic ${picturesOf(p)[0].kind !== "poster" ? "print" : ""}"></div>
      <div><div class="specs"><span>${esc(SECTIONS[p.section])}</span><span>${dot(p.sort)}</span>${p.star ? '<span class="star">*</span>' : ""}</div>
      <h3>${esc(p.title)}</h3>
      <div class="specs"><span>${esc(p.kind)}</span></div>
      ${p.stat ? `<span class="num">${esc(p.stat[0])} ${esc(p.stat[1])}</span>` : ""}</div></a>`);
    $(".pic", el).append(coverEl(p));
    feed.append(el);
  });
}

/* ---------- Centre: section grid ---------- */
function buildGrid(sec, current) {
  const list = pieces.filter(p => p.section === sec).sort((a, b) => b.sort.localeCompare(a.sort));
  const gt = $("#grid-title"), was = gt.dataset.sec;
  gt.innerHTML = `${(SECTIONS[sec] || "About").toLowerCase()}<sup>(${count(list.length)})</sup>`;
  if (was !== sec) { gt.dataset.sec = sec; gt.classList.remove("enter-title"); requestAnimationFrame(() => gt.classList.add("enter-title")); }
  $("#grid-crumbs").innerHTML = `<a href="#/">Home</a> / ${SECTIONS[sec] || "About"}`;
  const grid = $("#grid");
  if (grid.dataset.sec !== sec) {
    grid.innerHTML = ""; grid.dataset.sec = sec;
    list.forEach((p, i) => {
      const el = h(`<a class="card pop" style="--d:${Math.min(i, 5) * 45}ms" href="#/${sec}/${p.id}" data-id="${p.id}">
        <div class="pic ${picturesOf(p)[0].kind !== "poster" ? "print" : ""}">${p.stat ? `<span class="stat">${esc(p.stat[0])}</span>` : ""}</div>
        <div class="row specs"><span>${count(i + 1)}</span><span>${dot(p.sort)}</span></div>
        <h3>${esc(p.title)}</h3><div class="specs kind">${esc(p.kind)}</div></a>`);
      $(".pic", el).prepend(coverEl(p));
      grid.append(el);
    });
  }
  $$(".card", grid).forEach(c => c.setAttribute("aria-current", String(c.dataset.id === current)));
}

/* ---------- Right: reading ---------- */
function facts(rows) {
  return `<dl class="facts">${rows.filter(r => r[1]).map(([k, v]) => `<div><dt>${esc(k)}</dt><span class="lead"></span><dd>${esc(v)}</dd></div>`).join("")}</dl>`;
}

function reelHTML(r, i, kind = "reel") {
  return `<div class="reel ${kind === "post" ? "post" : ""}" data-i="${i}" tabindex="0" role="button" aria-label="Open: ${esc(r.cap)}">
    <div class="frame">${kind === "reel" ? `<img loading="lazy" decoding="async" src="${media(r.id + ".jpg")}" alt="" data-video="${media(r.id + ".mp4")}"><span class="play">▶</span>` : `<img loading="lazy" src="${media(r.id + ".jpg")}" alt="">`}</div>
    <div class="cap">${esc(r.cap)}</div>${r.num ? `<span class="num">${esc(r.num)}</span>` : ""}</div>`;
}

const vert = rows => `<div class="vert-specs">${rows.map(r => `<span>${esc(r)}</span>`).join("")}</div>`;
const topSpecs = (crumbs, right) => `<div class="specs top"><span class="crumbs">${crumbs}</span><span>${right}</span></div>`;

function readWork(p) {
  const w = p.data;
  let x = topSpecs(`<a href="#/">Home</a> / <a href="#/work">Work</a> / ${esc(w.client)}`, dot(p.sort)) +
    vert([`Work · ${order(p)}`, w.kind, w.years || dot(p.sort)]) +
    `<h1 class="big">${esc(w.client.toLowerCase())}<sup>(${esc(w.kind)})</sup></h1>
    <div class="specs"><span>${esc(w.show)}</span><span>${esc(w.role || "")}</span><span>${esc(w.years || "")}</span></div>`;
  if (w.hero) x += `<div class="hero-stat"><span class="n big">${esc(w.hero[0])}</span><span class="w">${esc(w.hero[1])}</span></div>`;
  const firstPic = picturesOf(p)[0];
  x += `<p class="lede">${esc(w.lede)}</p>`;
  x += `<div class="m-cover pic print">${firstPic.kind === "poster" ? `<img decoding="async" src="${posterURL(w, "work")}" alt="">` : `<img class="mono" decoding="async" src="${media((COVER[p.id] || firstPic.id) + ".jpg")}" alt="">`}</div><div class="rule"></div>`;
  if (w.id === "maple" && w.curve) {
    const max = Math.max(...w.curve.map(c => c[1]));
    x += `<div class="curve">${w.curve.map(([l, v]) => `<div><span class="v big">$${v}</span><div class="bar-b" style="height:${(v / max) * 150}px;background:${(COLOURS[w.id] || [])[0] || "var(--ink)"}"></div><span class="lab">${esc(l)}</span></div>`).join("")}</div>`;
  }
  x += `<h2 class="big">what i did</h2><div class="did">${w.did.map(([a, b]) => `<div><b>${esc(a)}</b><span>${esc(b)}</span></div>`).join("")}</div>`;
  if (w.reels?.length) x += `<h2 class="big">the ${w.reels.length > 1 ? "clips" : "reel"}</h2><div class="reels">${w.reels.map((r, i) => reelHTML(r, i)).join("")}</div>`;
  if (w.posts?.length) x += `<h2 class="big">the posts</h2><div class="reels">${w.posts.map((r, i) => reelHTML(r, (w.reels?.length || 0) + i, "post")).join("")}</div>`;
  if (w.beforeAfter) x += `<h2 class="big">day one, day sixty</h2><div class="ba">${w.beforeAfter.map(([id, cap]) => `<figure><img loading="lazy" decoding="async" src="${media(id + ".jpg")}" alt="${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>`).join("")}</div>`;
  if (w.stats?.length) x += `<h2 class="big">in numbers</h2><div class="stats">${w.stats.map(([n, l]) => `<div><span class="n big">${esc(n)}</span><span class="w">${esc(l)}</span></div>`).join("")}</div>`;
  if (w.aside) x += `<div class="note"><span class="stars">* * *</span><p>${esc(w.aside)}</p></div>`;
  x += facts([["Client", w.client], ["Role", w.role], ["Kind", w.kind], ["When", w.years]]);
  const links = [...(w.ads || []).map(([l, u]) => [l, u])];
  if (links.length) x += `<div class="btns">${links.map(([l, u]) => `<a class="btn dots" href="${u}" target="_blank" rel="noopener">${esc(l)} <span class="arr">↗</span></a>`).join("")}</div>`;
  if (S.dated && (w.reels?.length || w.posts?.length)) x += `<p class="spec" style="margin-top:18px">${esc(S.dated)}</p>`;
  return x;
}

function readPiece(p) {
  const d = p.data, sec = SECTIONS[p.section];
  return topSpecs(`<a href="#/">Home</a> / <a href="#/${p.section}">${sec}</a> / ${esc(d.title)}`, dot(d.date)) +
    vert([`${sec} · ${order(p)}`, d.kind, dot(d.date)]) +
    `<h1 class="big ${d.title.length > 18 ? "long" : ""}">${esc(d.title.toLowerCase())}<sup>(${esc(d.kind)})</sup></h1>
    <div class="specs"><span>${esc(sec)}</span><span>${esc(d.kind)}</span><span>${dot(d.date)}</span><span>${Math.max(1, Math.round(d.body.join(" ").split(/\s+/).length / 200))} min read</span></div>
    <div class="cover-big poster-big" data-i="0" tabindex="0" role="button" aria-label="Open the poster"></div>
    <p class="lede">${esc(d.line)}</p>
    ${facts(d.facts)}<div class="rule"></div>
    <div class="cols">${d.body.map(b => `<p>${esc(b)}</p>`).join("")}</div>`;
}

function readAbout() {
  return topSpecs(`<a href="#/">Home</a> / About`, "2026.12") +
    vert(["About", S.line, "2026"]) +
    `<h1 class="big">${esc(S.name.toLowerCase())}<sup>(about)</sup></h1>
    <div class="specs"><span>${esc(S.line)}</span></div>
    <p class="lede">${esc(S.bio)}</p><div class="rule"></div>
    <p>${esc(S.cvIntro)}</p>
    <h2 class="big">what i do</h2><div class="chips">${S.skills.map(s => `<span>${esc(s)}</span>`).join("")}</div>
    <h2 class="big">who i've made things for</h2><div class="chips">${S.clients.map(s => `<span>${esc(s)}</span>`).join("")}</div>
    <h2 class="big">tools</h2><div class="chips">${S.tools.map(s => `<span>${esc(s)}</span>`).join("")}</div>
    <h2 class="big">beyond work</h2><p>${esc(S.beyond)}</p><p>${esc(S.learned)}</p>
    <div class="note"><span class="stars">* * *</span><p>${esc(S.contact)}</p></div>
    <div class="btns"><a class="btn dots" href="mailto:${S.email}">${esc(S.email)} <span class="arr">↗</span></a></div>`;
}

function showRead(p) {
  const box = $("#read-in");
  box.innerHTML = p === "about" ? readAbout() : p.section === "work" ? readWork(p) : readPiece(p);
  $("#read").scrollTop = 0;
  // restart the entrance on the next frame, not by forcing a layout now
  box.classList.remove("enter"); requestAnimationFrame(() => box.classList.add("enter"));
  if (p !== "about" && p.section !== "work") {
    const pb = $(".poster-big", box); pb.append(clonePoster(p));
    pb.addEventListener("click", () => openViewer(p, 0));
    pb.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openViewer(p, 0); } });
  }
  if (p !== "about" && p.section === "work") wireReels(box, p);
}
function clonePoster(p) { const img = new Image(); img.decoding = "async"; img.src = posterURL(p.data, p.section); img.alt = p.data.title; return img; }

function wireReels(box, p) {
  $$(".reel", box).forEach(el => {
    // a still until you point at it: the video element is only made then (six of them up front cost a dropped frame)
    const still = $("img[data-video]", el);
    if (still) {
      let v = null;
      el.addEventListener("mouseenter", () => {
        if (!v) { v = Object.assign(document.createElement("video"), { muted: true, loop: true, playsInline: true, poster: still.src, src: still.dataset.video }); v.style.cssText = "position:absolute;inset:0"; still.after(v); }
        v.play().catch(() => {});
      });
      el.addEventListener("mouseleave", () => v?.pause());
    }
    el.addEventListener("click", () => openViewer(p, +el.dataset.i));
    el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openViewer(p, +el.dataset.i); } });
  });
}

/* ---------- Viewer ---------- */
const viewer = { p: null, i: 0 };
function openViewer(p, i = 0) {
  viewer.p = p; viewer.i = i;
  const dlg = $("#viewer");
  const pics = picturesOf(p);
  $("#v-strip").innerHTML = pics.map((x, k) => `<button class="${x.kind === "reel" ? "" : "wide"}" data-k="${k}" aria-label="Picture ${k + 1}"></button>`).join("");
  $$("#v-strip button").forEach((b, k) => { const x = pics[k]; b.append(x.kind === "poster" ? clonePoster(p) : Object.assign(new Image(), { src: media(x.id + ".jpg"), alt: "" })); b.onclick = () => showPic(k); });
  if (!dlg.open) dlg.showModal();
  showPic(i);
}
function showPic(k) {
  const p = viewer.p, pics = picturesOf(p); k = (k + pics.length) % pics.length; viewer.i = k;
  const x = pics[k], box = $("#v-pic");
  $$(".v-nav", box).forEach(b => b.style.visibility = pics.length < 2 ? "hidden" : "");
  $$("video", box).forEach(v => v.pause());
  $$(".v-media", box).forEach(n => n.remove());
  let m;
  if (x.kind === "reel") {
    m = h(`<div class="v-media v-video"><video autoplay playsinline loop poster="${media(x.id + ".jpg")}" src="${media(x.id + ".mp4")}"></video><span class="v-prog"><i></i></span><button class="v-play pill" aria-label="Play or pause">Pause</button></div>`);
    const v = $("video", m), bar = $(".v-prog i", m), btn = $(".v-play", m);
    const toggle = () => { v.paused ? v.play() : v.pause(); };
    v.onclick = toggle; btn.onclick = toggle;
    v.onplay = () => btn.textContent = "Pause"; v.onpause = () => btn.textContent = "Play";
    v.ontimeupdate = () => { bar.style.width = (v.currentTime / v.duration * 100 || 0) + "%"; };
  }
  else if (x.kind === "poster") { m = clonePoster(p); m.className = "v-media"; }
  else { m = h(`<img class="v-media" src="${media(x.id + ".jpg")}" alt="">`); }
  box.prepend(m);
  $$("#v-strip button").forEach((b, j) => b.setAttribute("aria-current", String(j === k)));
  $$("#v-strip button")[k]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  const d = p.data;
  const rows = p.section === "work"
    ? [["Client", d.client], ["Kind", d.kind], ["Numbers", x.num], ["Picture", `${k + 1} of ${pics.length}`]]
    : [["Kind", d.kind], ["When", fmtDate(d.date)], ...d.facts.filter(f => !["Kind", "When"].includes(f[0])).slice(0, 2)];
  if (p.section === "work") rows[2][0] = "This clip";
  $("#v-side").innerHTML = `<div class="specs"><span>${esc(SECTIONS[p.section])}</span><span>${dot(p.sort)}</span></div>
    <h2 class="big">${esc(p.title.toLowerCase())}</h2>
    <div class="specs"><span>${esc(p.meta)}</span></div>
    ${p.stat ? `<div class="v-stat big">${esc(p.stat[0])}</div><div class="v-stat-w">${esc(p.stat[1])}</div>` : ""}
    <p class="cap">${esc(x.cap || "")}</p>${facts(rows)}
    <div class="btns">${x.ig ? `<a class="btn dots" href="${x.ig}" target="_blank" rel="noopener">Watch on Instagram <span class="arr">↗</span></a>` : ""}
      <a class="btn dots" href="#/${p.section}/${p.id}">The whole story <span class="arr">→</span></a></div>
    <div class="count">${k + 1} of ${pics.length}</div>`;
}

/* ---------- Routes ---------- */
let field;
function route() {
  let [, sec, id] = (location.hash.replace(/^#/, "") || "/").split("/");
  if (sec && sec !== "about" && !Object.hasOwn(SECTIONS, sec)) { history.replaceState(null, "", "#/"); sec = id = undefined; }
  const app = $("#app");
  $("#viewer").open && $("#viewer").close();
  let marked = false;
  $$("#tree a").forEach(a => { const on = !marked && a.getAttribute("href") === (location.hash || "#/"); if (on) marked = true; a.setAttribute("aria-current", on ? "page" : "false"); });
  if (!sec) {
    app.classList.remove("is-section", "is-reading");
    field?.start();
    document.title = `${S.name} · writer and director`;
    return;
  }
  app.classList.add("is-section");
  if (sec === "about") {
    buildGrid("work", null); $("#grid-title").textContent = "About"; $("#grid-crumbs").innerHTML = `<a href="#/">Home</a> / About`; showRead("about");
    document.title = `About · ${S.name}`;
  } else {
    const list = pieces.filter(p => p.section === sec);
    const p = byKey.get(`${sec}/${id}`) || list.sort((a, b) => b.sort.localeCompare(a.sort))[0];
    buildGrid(sec, p.id); showRead(p);
    $(`#tree details[data-sec="${sec}"]`)?.setAttribute("open", "");
    document.title = `${id ? p.title : SECTIONS[sec]} · ${S.name}`;
  }
  app.classList.toggle("is-reading", !!id || sec === "about");
  field?.stop();
}

/* ---------- Themes ---------- */
const THEMES = [["white", "White"], ["grey", "Grey"], ["black", "Black"]];
function themeMeta() { const m = $('meta[name="theme-color"]'); if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim(); }
function themeColours() {
  const cs = getComputedStyle(document.documentElement);
  const v = n => cs.getPropertyValue(n).trim();
  return { bg: v("--bg"), ink: v("--ink"), blue: v("--blue"), print: v("--print") };
}
function setTheme(name, from) {
  const root = document.documentElement;
  if (root.dataset.theme === name) return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const apply = () => { root.dataset.theme = name; store.set("theme", name); themeMeta(); field?.setTheme(themeColours()); $("#theme-label").textContent = THEMES.find(t => t[0] === name)[1]; };
  if (reduce || !from) return apply();
  // the new colour spreads out of the button in one smooth decelerating wipe
  const r = from.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const probe = document.createElement("div"); probe.dataset.theme = name; probe.style.display = "none"; document.body.append(probe);
  const bg = getComputedStyle(probe).getPropertyValue("--bg"); probe.remove();
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const wipe = h(`<div class="wipe"></div>`);
  Object.assign(wipe.style, { background: bg, left: x - R + "px", top: y - R + "px", width: 2 * R + "px", height: 2 * R + "px" });
  document.body.append(wipe);
  let done = false; const end = () => { if (done) return; done = true; apply(); requestAnimationFrame(() => wipe.remove()); };
  wipe.addEventListener("transitionend", end, { once: true }); setTimeout(end, 900);
  requestAnimationFrame(() => requestAnimationFrame(() => wipe.classList.add("go")));
}

/* ---------- Panes you can resize ---------- */
// Drag the border of either side panel; double-click it to put it back; arrows move it when it has focus.
// Widths are kept per panel (the right one separately for home and for reading pages).
function panes() {
  const app = $("#app");
  let saved = {}; try { saved = JSON.parse(store.get("panes") || "{}") || {}; } catch {}
  for (const [k, v] of Object.entries(saved)) app.style.setProperty(`--${k}`, v + "px");
  const width = sel => $(sel).getBoundingClientRect().width;
  const fit = (k, w) => {
    const others = k === "left-w" ? width(".side.right") : width(".side.left");
    const [lo, hi] = k === "left-w" ? [200, 520] : [280, 1000];
    return Math.round(Math.max(lo, Math.min(hi, innerWidth - others - 260, w)));   // the middle keeps at least 260px
  };
  const save = () => store.set("panes", JSON.stringify(saved));
  [[".side.left", 1], [".side.right", -1]].forEach(([sel, dir]) => {
    const side = $(sel);
    const key = () => dir > 0 ? "left-w" : app.classList.contains("is-section") ? "right-sec" : "right-home";
    const set = w => { const k = key(); saved[k] = fit(k, w); app.style.setProperty(`--${k}`, saved[k] + "px"); };
    const r = h(`<div class="resizer ${dir > 0 ? "l" : "r"}" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Resize this panel: drag, or use the arrow keys; double-click to reset" title="Drag to resize · double-click to reset"></div>`);
    app.append(r);
    r.addEventListener("pointerdown", e => {
      if (e.button) return;
      e.preventDefault(); r.setPointerCapture(e.pointerId);
      const x0 = e.clientX, w0 = side.getBoundingClientRect().width;
      document.body.classList.add("resizing"); r.classList.add("on");
      const move = ev => set(w0 + (ev.clientX - x0) * dir);
      const end = () => { r.removeEventListener("pointermove", move); document.body.classList.remove("resizing"); r.classList.remove("on"); save(); };
      r.addEventListener("pointermove", move);
      r.addEventListener("pointerup", end, { once: true });
      r.addEventListener("pointercancel", end, { once: true });
    });
    r.addEventListener("dblclick", () => { const k = key(); delete saved[k]; app.style.removeProperty(`--${k}`); save(); });
    r.addEventListener("keydown", e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
      e.preventDefault(); e.stopPropagation(); set(side.getBoundingClientRect().width + d * dir * (e.shiftKey ? 64 : 16)); save();
    });
  });
}

/* ---------- Pickers ---------- */
function picker(root, options, current, onPick) {
  const btn = $("button", root), menu = $(".pick-menu", root);
  menu.innerHTML = options.map(([v, l], i) => `<button class="dots" data-v="${v}" aria-pressed="${v === current}">${l}<span class="key">${root.dataset.keys ? `[${i + 1}]` : ""}</span></button>`).join("");
  btn.setAttribute("aria-haspopup", "true"); btn.setAttribute("aria-expanded", "false");
  btn.onclick = e => { e.stopPropagation(); shutMenus(menu); btn.setAttribute("aria-expanded", String(menu.classList.toggle("open"))); };
  $$("button", menu).forEach(b => b.onclick = e => {
    e.stopPropagation(); shutMenus();
    $$("button", menu).forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    onPick(b.dataset.v, btn);
  });
}
function shutMenus(keep) { $$(".pick-menu.open").forEach(m => { if (m === keep) return; m.classList.remove("open"); m.parentElement.querySelector(":scope > button")?.setAttribute("aria-expanded", "false"); }); }
document.addEventListener("click", () => shutMenus());
document.addEventListener("keydown", e => { if (e.key === "Escape" && $(".pick-menu.open")) { const b = $(".pick-menu.open").parentElement.querySelector(":scope > button"); shutMenus(); b?.focus(); } });

/* ---------- Boot ---------- */
async function boot() {
  const saved = store.get("theme");
  if (saved && THEMES.some(t => t[0] === saved)) document.documentElement.dataset.theme = saved;
  $("#theme-label").textContent = THEMES.find(t => t[0] === document.documentElement.dataset.theme)[1];
  themeMeta();
  panes();
  try { await Promise.all([document.fonts.load("700 100px 'Inter Tight'"), document.fonts.load("600 100px 'Inter Tight'"), document.fonts.load("500 20px 'Inter Tight'")]); } catch {}

  buildTree();
  const postersReady = preparePosters(pieces.filter(p => picturesOf(p)[0].kind === "poster").map(p => [p.data, p.section]));
  $("#bio").innerHTML = `<b>${esc(S.line.replace(/\.$/, ""))}.</b> ${esc(S.bio)}`;
  const live = () => { const d = new Date(); $("#clock").textContent = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`; };
  live();
  $("#stage-count").textContent = `${count(pieces.length)} pieces`;
  $("#email").href = `mailto:${S.email}`;
  $("#m-line").textContent = S.line;

  picker($("#pick-filter"), [["all", "All"], ["work", "Work"], ["fiction", "Fiction"], ["ideas", "Ideas"]], "all", v => {
    state.filter = v; $("#pick-filter > button").firstChild.textContent = { all: "All", work: "Work", fiction: "Fiction", ideas: "Ideas" }[v]; buildFeed(); field?.filter(v);
  });
  picker($("#pick-order"), [["new", "Newest first"], ["old", "Oldest first"]], "new", v => {
    state.order = v; $("#pick-order > button").firstChild.textContent = v === "new" ? "Newest first" : "Oldest first"; buildFeed();
  });
  picker($("#pick-theme"), THEMES, document.documentElement.dataset.theme, (v, btn) => setTheme(v, btn));

  // field items: every picture of every piece
  const items = [];
  // frames that read as a blur at field size stay on their page but leave the field
  // analytics screenshots read as dashboards, not covers, so they stay on their page
  const FIELD_SKIP = new Set(["mmh_DOvSTHYiFup", ...((S.work.find(w => w.id === "aakash") || {}).beforeAfter || []).map(b => b[0])]);
  pieces.forEach(p => picturesOf(p).forEach((x, k) => {
    if (FIELD_SKIP.has(x.id)) return;
    if (x.kind === "poster") items.push({ id: p.id, section: p.section, title: p.title, kind: p.meta, canvas: poster(p.data, p.section), ar: .8, p, k, weight: 1.15 });
    else items.push({ id: `${p.id}-${k}`, section: p.section, title: p.title, kind: x.cap, img: media(x.id + ".jpg"), video: x.kind === "reel" ? media(x.id + ".mp4") : null, ar: x.kind === "reel" ? .5625 : (x.id.includes("aakash") ? .97 : .8), p, k, weight: p.star && k === 0 ? 1.3 : 1 });
  }));
  const makeField = canvas => {
    // parallax noise: paper grain by default; ?noise=dust or ?noise=off to compare, &amt=0.2 to 1 for strength
    const q = new URLSearchParams(location.search);
    field = createField(canvas, items, { theme: themeColours(), onPick: it => openViewer(it.p, it.k), noise: q.get("noise") || "grain", noiseAmt: q.has("amt") ? +q.get("amt") : undefined });
    if (state.filter !== "all") field.filter(state.filter);
    const home = !location.hash || location.hash === "#/";
    if (home && !document.hidden) field.start();
    // a phone or laptop can drop the graphics memory (sleep, switching apps): build the field again when it comes back
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); field?.stop(); }, { once: true });
    canvas.addEventListener("webglcontextrestored", () => {
      field?.stop();   // the old field may have been restarted while the graphics were gone
      const fresh = canvas.cloneNode(); fresh.classList.remove("over", "dragging"); canvas.replaceWith(fresh);
      try { makeField(fresh); if ($("#app").classList.contains("is-section")) field.stop(); } catch (e) { console.warn("No 3D field:", e); }
    }, { once: true });
  };
  try {
    makeField($("#field"));
  } catch (e) { console.warn("No 3D field:", e); $("#field").replaceWith(h(`<p class="hint">The floating field needs WebGL. Everything else is in the menu.</p>`)); }

  // tools and bar
  $("#btn-sides").onclick = () => $("#app").classList.toggle("no-sides");
  $("#btn-open").onclick = () => $$("#tree details").forEach(d => d.open = true);
  $("#btn-shut").onclick = () => $$("#tree details").forEach(d => d.open = false);
  $("#btn-speed").onclick = e => e.currentTarget.setAttribute("aria-pressed", String(field?.toggleSpeed()));
  $("#btn-sky").onclick = () => field?.newSky();
  $("#btn-full").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
  $("#btn-search").onclick = () => { const q = prompt("Search everything:", state.q); if (q !== null) { state.q = q.trim(); location.hash = "#/"; buildFeed(); } };
  $("#v-close").onclick = () => $("#viewer").close();
  $("#v-prev").onclick = () => showPic(viewer.i - 1);
  $("#v-next").onclick = () => showPic(viewer.i + 1);
  $("#viewer").addEventListener("close", () => $$("#viewer video").forEach(v => v.pause()));
  $("#v-side").addEventListener("click", e => { const a = e.target.closest('a[href^="#/"]'); if (a && a.getAttribute("href") === location.hash) $("#viewer").close(); });
  const phoneMenu = open => { $(".side.left").classList.toggle("open", open); $("#m-menu").setAttribute("aria-expanded", String(open)); $("#m-menu").textContent = open ? "Close ▾" : "Menu ▴"; };
  $("#m-menu").setAttribute("aria-expanded", "false");
  $("#m-menu").onclick = e => { e.stopPropagation(); phoneMenu(!$(".side.left").classList.contains("open")); };
  // a tap outside the open menu only shuts it: it doesn't also follow a link or pick a picture
  let swallow = 0;
  document.addEventListener("pointerdown", e => {
    if (!$(".side.left").classList.contains("open") || e.target.closest(".side.left, #m-menu")) return;
    e.preventDefault(); e.stopPropagation(); phoneMenu(false); swallow = e.timeStamp;
  }, true);
  document.addEventListener("click", e => { if (swallow && e.timeStamp - swallow < 800) { e.preventDefault(); e.stopPropagation(); } swallow = 0; }, true);
  $(".side.left").addEventListener("click", e => { if (e.target.closest("a")) phoneMenu(false); });

  addEventListener("keydown", e => {
    if (e.target.closest?.("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
    if ($("#viewer").open) { if (e.key === "ArrowLeft") showPic(viewer.i - 1); if (e.key === "ArrowRight") showPic(viewer.i + 1); return; }
    const k = e.key.toLowerCase();
    if (k === "t") $("#btn-speed").click();
    else if (k === "r") field?.newSky();
    else if (k === "s") $("#app").classList.toggle("no-sides");
    else if (/^[1-3]$/.test(k)) setTheme(THEMES[+k - 1][0], $("#pick-theme > button"));
  });

  addEventListener("hashchange", route);
  await postersReady; buildFeed();
  route();
  document.addEventListener("visibilitychange", () => { if (document.hidden) field?.stop(); else if (!$("#app").classList.contains("is-section")) field?.start(); });
}
boot();
