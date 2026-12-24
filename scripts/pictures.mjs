// Pictures of pages as a reader sees them, for review: each page at desktop and phone width, with its text.
// Run by .github/workflows/pictures.yml, which reads .github/pictures-request.txt:
//   a line that is an address sets the site for the lines after it;
//   a line that is a path is pictured;
//   "/path -> pattern" pictures the path, then the first link on it whose address matches the pattern.
//   "/path >> #button" presses a button on the page before the picture.
//   "width 1920" takes the lines after it at that width alone, with no phone picture.
// Only our own sites and their previews are opened, signed out, the way any visitor's browser would.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_FROM || "playwright");

const ALLOWED = [/^(www\.)?opencouncils\.com$/, /^(www\.)?opencouncil\.wales$/, /^(www\.)?open(westminster|holyrood|stormont)\.com$/, /^(opencouncils|localrecord)-[a-z0-9-]+\.vercel\.app$/, /^planning\.edau\.uk$/, /^localhost(:\d+)?$/];
const [requestFile, outDir] = process.argv.slice(2);
const lines = readFileSync(requestFile, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const widths = [
  { tag: "desktop", viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 },
  { tag: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 },
];
const MAX_HEIGHT = 9000;
const report = [];
let base = null;
let site = "";

async function shoot(context, url, name, tag, press) {
  const page = await context.newPage();
  try {
    const res = await page.goto(url, { waitUntil: "networkidle", timeout: 60000 }).catch(async () => page.waitForLoadState("load").then(() => null));
    await page.waitForTimeout(600);
    if (press) await page.click(press);
    const height = Math.min(await page.evaluate(() => document.documentElement.scrollHeight), MAX_HEIGHT);
    const width = page.viewportSize().width;
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, `${name}-${tag}.jpg`), type: "jpeg", quality: 80 });
    if (tag !== "phone") writeFileSync(path.join(outDir, `${name}.txt`), `${url}\n\n` + (await page.evaluate(() => document.body.innerText)));
    const links = await page.evaluate(() => [...document.querySelectorAll("a[href]")].map((a) => a.href));
    report.push(`${res?.status() ?? "?"} ${url} -> ${name}-${tag}.jpg (${height}px, ${await page.evaluate(() => document.documentElement.scrollWidth)} wide${res?.headers()["x-robots-tag"] ? `, robots: ${res.headers()["x-robots-tag"]}` : ""})`);
    return links;
  } catch (e) {
    report.push(`failed ${url}: ${String(e).slice(0, 200)}`);
    return [];
  } finally {
    await page.close();
  }
}

const slug = (s) => s.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home";

for (const line of lines) {
  if (/^https?:\/\//.test(line)) {
    const u = new URL(line);
    if (!ALLOWED.some((re) => re.test(u.host))) throw new Error(`Not one of our sites: ${u.host}`);
    base = u.origin;
    site = slug(u.host.replace(/^www\./, ""));
    continue;
  }
  const wide = line.match(/^width (\d{3,4})$/)?.[1];
  if (wide) {
    widths.splice(0, 2, { tag: `width-${wide}`, viewport: { width: Number(wide), height: 900 }, deviceScaleFactor: 1 });
    continue;
  }
  if (!base) throw new Error("The request needs a site address before its paths");
  const [pressed, follow] = line.split("->").map((s) => s.trim());
  const [p, press] = pressed.split(">>").map((s) => s.trim());
  let next = null;
  for (const w of widths) {
    const context = await browser.newContext({ viewport: w.viewport, deviceScaleFactor: w.deviceScaleFactor });
    const links = await shoot(context, base + p, `${site}__${slug(p)}${press ? `_${slug(press)}` : ""}`, w.tag, press);
    if (follow && !next) {
      const re = new RegExp(follow);
      next = links.find((l) => l.startsWith(base) && re.test(new URL(l).pathname)) ?? null;
      if (!next) report.push(`no link matching ${follow} on ${p}`);
    }
    if (next) await shoot(context, next, `${site}__${slug(new URL(next).pathname)}`, w.tag);
    await context.close();
  }
}
await browser.close();
writeFileSync(path.join(outDir, "report.txt"), report.join("\n") + "\n");
console.log(report.join("\n"));
