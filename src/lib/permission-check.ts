/**
 * Whether a home project in England is likely to need planning permission: a first check of the main limits on what may
 * be built without it (permitted development rights), from the Government's technical guidance, read on 24 December 2026.
 */
import { permissionCheckMessages } from "@/i18n/messages/permission-check";
import { fill } from "./fill";

const t = permissionCheckMessages.en;

export type House = keyof typeof t.houses;
export type Work = keyof typeof t.works;
export type Size = keyof typeof t.sizes;
export type Tick = keyof typeof t.ticks;
/** Sizes in metres, but for `width`, a share of the original house's in per cent, and `volume`, in cubic metres. A size not filled in is not a number. */
export type Project = { house: House; work: Work } & Record<Size, number> & Record<Tick, boolean>;

/** What is asked about each kind of work. The rest is asked about all of them. */
export const ASKED: Record<Size | "near", Work[]> = {
  depth: ["rear", "rear-two"],
  back: ["rear-two"],
  width: ["side"],
  volume: ["loft"],
  height: ["rear", "side", "outbuilding"],
  near: ["rear", "side", "outbuilding"],
};

export type Answer = {
  title: string;
  text: string;
  /** Why it needs permission, or what else applies when it doesn't. */
  points: string[];
  /** The main limit on its size: metres back for a rear extension, cubic metres for a loft. Nought where there is none. */
  limit: number;
};

/** `council` is what to call whoever decides: "council", or "park authority" in a national park. */
export function permissionCheck(p: Project, council = "council"): Answer {
  const why: string[] = [];
  const also: string[] = [];
  let limit = 0;
  let neighbours = false;

  if (p.house === "flat") why.push(t.why.flat);
  if (p.removed) why.push(t.why.removed);
  if (p.front) why.push(p.work === "side" ? t.why.frontSide : p.work === "loft" ? t.why.frontLoft : t.why.front);

  if (p.work === "rear") {
    limit = p.house === "detached" ? 4 : 3;
    // Beyond the limit, and up to twice as far, the council asks the neighbours first.
    const furthest = p.house === "detached" ? 8 : 6;
    if (p.depth > furthest) why.push(fill(t.why.deep, { n: furthest }));
    else if (p.depth > limit && p.protected) why.push(fill(t.why.deepProtected, { n: limit }));
    else if (p.depth > limit) neighbours = true;
    if (p.height > 4) why.push(t.why.high);
    if (p.near) also.push(t.also.eaves);
  }
  if (p.work === "rear-two") {
    limit = 3;
    if (p.depth > limit) why.push(fill(t.why.deep, { n: limit }));
    if (p.back < 7) why.push(t.why.back);
    if (p.protected) why.push(t.why.twoProtected);
    also.push(t.also.sideWindowsUpper, t.also.roofSlope);
  }
  if (p.work === "side") {
    if (p.width > 50) why.push(t.why.wide);
    if (p.height > 4) why.push(t.why.high);
    if (p.protected) why.push(t.why.sideProtected);
    if (p.near) also.push(t.also.eaves);
  }
  if (p.work === "loft") {
    limit = p.house === "terraced" ? 40 : 50;
    if (p.volume > limit) why.push(fill(t.why.volume, { n: limit }));
    if (p.protected) why.push(t.why.loftProtected);
    also.push(t.also.earlierRoof, t.also.setBack, t.also.sideWindows, t.also.roofHeight);
  }
  if (p.work === "outbuilding") {
    if (p.near && p.height > 2.5) why.push(t.why.highNear);
    else if (p.height > 4) why.push(t.why.high);
    else if (p.height > 3) also.push(t.also.twoSlopes);
    if (p.listed) why.push(t.why.listedGrounds);
    if (p.protected) also.push(t.also.atTheSide, t.also.farFromHouse);
    also.push(t.also.oneStorey, t.also.notAHome);
  }

  if (p.work !== "loft") also.push(t.also.halfTheLand);
  if (p.listed && p.work !== "outbuilding") also.unshift(t.also.listedConsent);
  if (p.work !== "outbuilding") also.push(t.also.materials);
  also.push(t.also.regulations);

  const missing = (Object.keys(t.sizes) as Size[]).some((k) => ASKED[k].includes(p.work) && !(p[k] >= 0));
  const say = (sentence: string) => fill(sentence, { council, n: limit });
  const answer = (x: { title: string; text: string }, points: string[]): Answer => ({ title: say(x.title), text: say(x.text), points: points.map(say), limit });
  if (missing) return answer(t.answers.sizes, []);
  if (why.length) return answer(t.answers.permission, why);
  if (neighbours) return answer(t.answers.neighbours, also);
  return answer(p.listed ? t.answers.listed : t.answers.free, also);
}

/** The national fee for a full application to build new homes, from 8 December 2026. */
export function applicationFee(homes: number): number {
  if (homes < 10) return homes * 752;
  if (homes < 50) return homes * 818;
  return Math.min(49 * 818 + (homes - 49) * 236, 513_512);
}
