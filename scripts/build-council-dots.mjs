// Places one dot per current council for the home page's map of who has the most seats.
//   node scripts/build-council-dots.mjs
// Each council starts at its own latitude and longitude (data/curated/register.json) and is nudged until no two
// dots overlap, so London's 33 boroughs and the other crowded areas stay readable. Orkney and Shetland are drawn nearer the mainland. The result is fixed for a given
// register: the nudging uses no random numbers. Writes data/curated/council-dots.json. Run again when the register changes.
import { readFileSync, writeFileSync } from "node:fs";

const register = JSON.parse(readFileSync("data/curated/register.json", "utf8"));
const rows = (Array.isArray(register) ? register : register.councils).filter((c) => c.current && c.kind !== "combined" && c.lat != null && c.lng != null);

const R = 5.2; // dot radius in the drawing's units
const GAP = 1.6; // clear space between dots
const W = 400;
const MID_LAT = 54.5;
const k = Math.cos((MID_LAT * Math.PI) / 180);
const xs = rows.map((c) => c.lng * k);
// Orkney and Shetland are drawn nearer the mainland than they are, as most maps of the UK do, to keep the drawing compact.
const NORTH = 58.6;
const ys = rows.map((c) => -(c.lat > NORTH ? NORTH + (c.lat - NORTH) * 0.3 : c.lat));
const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys);
const scale = (W - 4 * R) / (maxX - minX);
const dots = rows
  .map((c, i) => ({ id: c.id, nation: c.nation, hx: 2 * R + (xs[i] - minX) * scale, hy: 2 * R + (ys[i] - minY) * scale }))
  .sort((a, b) => a.id.localeCompare(b.id))
  .map((d) => ({ ...d, x: d.hx, y: d.hy }));

const need = 2 * R + GAP;
for (let pass = 0; pass < 600; pass++) {
  let moved = 0;
  for (let i = 0; i < dots.length; i++) {
    for (let j = i + 1; j < dots.length; j++) {
      const a = dots[i], b = dots[j];
      let dx = b.x - a.x, dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= need) continue;
      if (d < 1e-6) { dx = ((i * 7 + j * 13) % 11) - 5 || 1; dy = ((i * 5 + j * 3) % 7) - 3 || 1; d = Math.hypot(dx, dy); }
      const push = (need - d) / 2;
      a.x -= (dx / d) * push; a.y -= (dy / d) * push;
      b.x += (dx / d) * push; b.y += (dy / d) * push;
      moved++;
    }
  }
  // A gentle pull home keeps each dot as near its place as its neighbours allow.
  for (const d of dots) { d.x += (d.hx - d.x) * 0.02; d.y += (d.hy - d.y) * 0.02; }
  if (!moved) break;
}
// One last pass with no pull, so nothing overlaps.
for (let pass = 0; pass < 200; pass++) {
  let moved = 0;
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
    const a = dots[i], b = dots[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= need - 0.01) continue;
    const push = (need - d) / 2;
    a.x -= (dx / d) * push; a.y -= (dy / d) * push; b.x += (dx / d) * push; b.y += (dy / d) * push; moved++;
  }
  if (!moved) break;
}
const x0 = Math.min(...dots.map((d) => d.x)) - R - 2, y0 = Math.min(...dots.map((d) => d.y)) - R - 2;
const out = {
  note: "Built by scripts/build-council-dots.mjs from data/curated/register.json. Do not edit by hand.",
  radius: R,
  width: Math.ceil(Math.max(...dots.map((d) => d.x)) - x0 + R + 2),
  height: Math.ceil(Math.max(...dots.map((d) => d.y)) - y0 + R + 2),
  dots: Object.fromEntries(dots.map((d) => [d.id, [Math.round((d.x - x0) * 10) / 10, Math.round((d.y - y0) * 10) / 10]])),
};
writeFileSync("data/curated/council-dots.json", JSON.stringify(out) + "\n");
console.log(`${dots.length} councils, ${out.width} by ${out.height}`);
