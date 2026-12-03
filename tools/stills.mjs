// Round stills: fixed shots of the local site, same framing every round.
// node tools/stills.mjs <outDir> [baseUrl]
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const require = createRequire(execSync("npm root -g").toString().trim() + "/");
const { chromium } = require("playwright");

const out = process.argv[2], base = process.argv[3] || "http://127.0.0.1:5195/";
mkdirSync(out, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));

const desk = { width: 1440, height: 900 }, phone = { width: 390, height: 844 };
const shots = [
  { id: "S01-home", vp: desk, hash: "#/", wait: 5000 },
  { id: "S01b-home-hover", vp: desk, hash: "#/", wait: 5000, hover: true },
  { id: "S02-work-bartlett", vp: desk, hash: "#/work/bartlett", wait: 2500 },
  { id: "S02b-work-maple", vp: desk, hash: "#/work/maple", wait: 2500 },
  { id: "S03-fiction-destined", vp: desk, hash: "#/fiction/destined", wait: 2500 },
  { id: "S03b-ideas-jazz", vp: desk, hash: "#/ideas/jazz", wait: 2500 },
  { id: "S04-viewer", vp: desk, hash: "#/work/bartlett", wait: 2500, click: ".reel" },
  { id: "S05-home-grey", vp: desk, hash: "#/", wait: 5000, theme: "grey" },
  { id: "S06-phone-home", vp: phone, hash: "#/", wait: 5000, mobile: true },
  { id: "S06b-phone-work", vp: phone, hash: "#/work/bartlett", wait: 2500, mobile: true },
];

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
for (const s of shots) {
  const ctx = await browser.newContext({ viewport: s.vp, deviceScaleFactor: 2, isMobile: !!s.mobile, hasTouch: !!s.mobile });
  const page = await ctx.newPage();
  const errs = []; page.on("pageerror", e => errs.push(e.message));
  await page.addInitScript(t => localStorage.setItem("theme", t), s.theme || "white");
  await page.goto(base + s.hash, { waitUntil: "networkidle" });
  await wait(s.wait);
  if (s.hover) {
    // walk the pointer across the field until something lifts
    for (let i = 0; i < 40; i++) {
      await page.mouse.move(380 + (i % 8) * 70, 160 + Math.floor(i / 8) * 120);
      await wait(180);
      if (await page.$eval("#tag", el => el.style.display === "block")) break;
    }
    await wait(700);
  }
  if (s.click) { await page.click(s.click); await wait(1500); }
  await page.screenshot({ path: `${out}/${s.id}.png` });
  console.log(s.id, errs.length ? "ERR " + errs.join(" | ") : "ok");
  await ctx.close();
}
await browser.close();
