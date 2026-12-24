// Places one dot per current council for the site's maps.
//   node scripts/build-council-dots.mjs
// Each council starts at its own latitude and longitude (data/curated/register.json) and is nudged until no two
// dots overlap, so London's 33 boroughs and the other crowded areas stay readable. Orkney and Shetland are drawn nearer the mainland. The result is fixed for a given
// register: the nudging uses no random numbers. Run again when the register changes. Writes:
//   data/curated/council-dots.json  every council in the UK
//   data/curated/england-dots.json  England without London's boroughs, which push their neighbours far from their places;
//                                   for the reorganisation map, as nothing is planned in London
import { readFileSync, writeFileSync } from "node:fs";

const register = JSON.parse(readFileSync("data/curated/register.json", "utf8"));
const rows = (Array.isArray(register) ? register : register.councils).filter((c) => c.current && c.kind !== "combined" && c.lat != null && c.lng != null);

const R = 5.2; // dot radius in the drawing's units
const GAP = 1.6; // clear space between dots
const W = 400;
const MID_LAT = 54.5;
const k = Math.cos((MID_LAT * Math.PI) / 180);
// Orkney and Shetland are drawn nearer the mainland than they are, as most maps of the UK do, to keep the drawing compact.
const NORTH = 58.6;
const across = (c) => c.lng * k;
const down = (c) => -(c.lat > NORTH ? NORTH + (c.lat - NORTH) * 0.3 : c.lat);

/** Places these councils' dots. `gap` is a group left out of the drawing: its place is kept clear, for its name. */
function place(rows, gap = null) {
  const xs = rows.map(across);
  const ys = rows.map(down);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys);
  const scale = (W - 4 * R) / (maxX - minX);
  const home = (x, y) => ({ hx: 2 * R + (x - minX) * scale, hy: 2 * R + (y - minY) * scale });
  const dots = rows
    .map((c, i) => ({ id: c.id, nation: c.nation, ...home(xs[i], ys[i]) }))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((d) => ({ ...d, x: d.hx, y: d.hy }));

  const need = 2 * R + GAP;
  const mean = (of) => gap.councils.reduce((n, c) => n + of(c), 0) / gap.councils.length;
  const middle = gap ? home(mean(across), mean(down)) : null;
  /** Moves any dot out of the space kept clear, and says how many it moved. */
  const clear = () => {
    let moved = 0;
    for (const d of gap ? dots : []) {
      const dx = d.x - middle.hx, dy = d.y - middle.hy, away = Math.hypot(dx, dy) || 1;
      if (away >= gap.radius + R - 0.01) continue;
      d.x = middle.hx + (dx / away) * (gap.radius + R);
      d.y = middle.hy + (dy / away) * (gap.radius + R);
      moved++;
    }
    return moved;
  };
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
    moved += clear();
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
    moved += clear();
    if (!moved) break;
  }
  const x0 = Math.min(...dots.map((d) => d.x)) - R - 2, y0 = Math.min(...dots.map((d) => d.y)) - R - 2;
  const at = (x, y) => [Math.round((x - x0) * 10) / 10, Math.round((y - y0) * 10) / 10];
  const far = dots.map((d) => Math.hypot(d.x - d.hx, d.y - d.hy)).sort((a, b) => a - b);
  return {
    out: {
      note: "Built by scripts/build-council-dots.mjs from data/curated/register.json. Do not edit by hand.",
      radius: R,
      width: Math.ceil(Math.max(...dots.map((d) => d.x)) - x0 + R + 2),
      height: Math.ceil(Math.max(...dots.map((d) => d.y)) - y0 + R + 2),
      ...(gap ? { gap: at(middle.hx, middle.hy) } : {}),
      dots: Object.fromEntries(dots.map((d) => [d.id, at(d.x, d.y)])),
    },
    moved: { half: far[Math.floor(far.length / 2)], most: far[far.length - 1] },
  };
}

function write(file, { out, moved }) {
  writeFileSync(file, JSON.stringify(out) + "\n");
  console.log(`${file}: ${Object.keys(out.dots).length} councils, ${out.width} by ${out.height}; half moved less than ${moved.half.toFixed(1)}, the furthest ${moved.most.toFixed(1)}`);
}

const london = rows.filter((c) => c.kind === "london-borough" || c.kind === "city-corporation");
write("data/curated/council-dots.json", place(rows));
write("data/curated/england-dots.json", place(rows.filter((c) => c.nation === "England" && !london.includes(c)), { councils: london, radius: 20 }));
