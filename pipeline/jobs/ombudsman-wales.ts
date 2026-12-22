/**
 * Complaints about each Welsh council that reached the Public Services Ombudsman for Wales, read by rule from the
 * Ombudsman's yearly letter to the council (pipeline/sources/ombudsman-letters.ts) and kept as one `pipeline_state`
 * entry, "ombudsman-wales". The Ombudsman publishes its complaints data under the Open Government Licence.
 *
 * The letters come out once a year, so the page that lists them is asked for at most once a month, and a letter already
 * read is not fetched again. Requests are ten seconds apart, as the site asks. A part of a letter that fails its checks
 * is left out, and a letter that cannot be read keeps what was held.
 *
 *   pnpm pipeline ombudsman-wales [--force]
 */
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes, fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { PartialFailure } from "../lib/job";
import { pdfText } from "../lib/pdf";
import { mayRead, robotsFor } from "../lib/robots";
import { crossCheck, parseLetterLinks, readLetter, type Counted, type Interventions, type LetterFigures, type Received, type Recommendations } from "../sources/ombudsman-letters";

const SITE = "https://www.ombudsman.wales";
export const LETTERS_PAGE = `${SITE}/annual-letters/`;
const MONTH = 27 * 24 * 60 * 60 * 1000;

export interface WelshLetter {
  /** "2025-26". */
  year: string;
  url: string;
  readAt: string;
  /** The letter marks the council's figures as including complaints about another body. */
  marked: boolean;
  received: { council: Received; wales: Received; walesRates: "agree" | "differ" | "unprinted" } | null;
  interventions: { council: Interventions; wales: Interventions } | null;
  recommendations: Recommendations | null;
  subjects: Counted[] | null;
}

export interface OmbudsmanWalesState {
  /** When the page that lists the letters was last read. */
  listedAt: string;
  councils: Record<string, WelshLetter>;
}

/** What is kept from one letter: the parts that passed their checks and that the year's other letters agree with. */
export function keptFrom(f: LetterFigures, disagree: string[]): Pick<WelshLetter, "marked" | "received" | "interventions" | "recommendations" | "subjects"> {
  return {
    marked: f.marked,
    received: f.received.ok && !disagree.includes("received") ? f.received.value : null,
    interventions: f.interventions.ok && !disagree.includes("interventions") ? f.interventions.value : null,
    recommendations: f.recommendations.ok ? f.recommendations.value : null,
    subjects: f.subjects.ok ? f.subjects.value.rows : null,
  };
}

/** The council a letter is addressed to. The same page lists letters to health boards and housing associations, which match none. */
export function welshCouncil(councils: RegisterEntry[]): (name: string) => RegisterEntry | null {
  const match = councilMatcher(councils);
  return (name) => (/\bCouncil$|^Cyngor /.test(name) ? match(name.replace(/^Cyngor /, "")) : null);
}

export const ombudsmanWalesJob: Job = {
  name: "ombudsman-wales",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ombudsman-wales'", expr: "value::text" }] }],
  description: "Complaints about each Welsh council that reached the ombudsman, from the ombudsman's yearly letters",
  async run(ctx) {
    const before = await ctx.getState<OmbudsmanWalesState>("ombudsman-wales");
    const held = before?.councils ?? {};
    const force = ctx.args.force === true;
    if (!force && before && Date.now() - Date.parse(before.listedAt) < MONTH) {
      ctx.log("the list of letters was read in the last month; nothing asked for");
      return;
    }
    if (!(await mayRead(LETTERS_PAGE))) {
      ctx.warn("the ombudsman's robots file could not be read or closes its letters; keeping what was held");
      return;
    }
    const gap = Math.max(10, (await robotsFor(SITE)).crawlDelay ?? 0) * 1000;
    const pause = () => new Promise((r) => setTimeout(r, gap));

    await pause();
    const list = await fetchText(LETTERS_PAGE, { fresh: true });
    const links = list.ok ? parseLetterLinks(list.text) : [];
    if (!links.length) {
      ctx.warn(`the list of letters was not read${list.ok ? "" : `: ${list.error}`}; keeping what was held`);
      return;
    }
    const wales = REGISTER.filter((c) => c.current && c.nation === "Wales");
    const match = welshCouncil(wales);
    const latest = links.map((l) => l.year).sort().at(-1)!;
    const failed: string[] = [];
    const listed = new Set<string>();
    const read: Array<{ id: string; url: string; year: string; figures: LetterFigures }> = [];
    for (const l of links.filter((x) => x.year === latest)) {
      const c = match(l.council);
      if (!c) continue;
      listed.add(c.id);
      if (!force && held[c.id]?.url === l.url) {
        ctx.count("up to date");
        continue;
      }
      if (!(await mayRead(l.url))) {
        ctx.warn(`${c.id}: the robots file closes the letter; not read`);
        failed.push(c.id);
        continue;
      }
      await pause();
      const pdf = await fetchBytes(l.url);
      const text = pdf.ok ? await pdfText(pdf.bytes).catch((e: Error) => e) : new Error(pdf.error);
      if (typeof text !== "string") {
        ctx.warn(`${c.id}: ${text.message}; ${held[c.id] ? "keeping what was held" : "left as a gap"}`);
        failed.push(c.id);
        continue;
      }
      read.push({ id: c.id, url: l.url, year: l.year, figures: readLetter(text.split("\f"), l.council) });
    }
    // The year's letters may not all come out on one day: a council without one yet keeps the letter it had.
    for (const c of wales) if (!listed.has(c.id)) ctx.warn(`${c.id}: no ${latest} letter listed`);
    const councils = { ...held };
    const cross = crossCheck(read);
    read.forEach((r, i) => {
      const disagree = cross.get(i) ?? [];
      for (const part of ["received", "interventions", "recommendations", "subjects"] as const) {
        const p = r.figures[part];
        if (!p.ok) ctx.warn(`${r.id} ${part}: ${p.problem}; left as a gap`);
      }
      for (const d of disagree) ctx.warn(`${r.id} ${d.part}: ${d.problem}; left as a gap`);
      const kept = keptFrom(r.figures, disagree.map((d) => d.part));
      if (!kept.received && !kept.interventions) {
        failed.push(r.id);
        return;
      }
      councils[r.id] = { year: r.year, url: r.url, readAt: new Date().toISOString(), ...kept };
      ctx.count("read");
    });
    // A letter that failed is asked for again the next night; otherwise nothing more is asked for in a month.
    await ctx.setState("ombudsman-wales", { listedAt: failed.length ? (before?.listedAt ?? new Date(0).toISOString()) : new Date().toISOString(), councils } satisfies OmbudsmanWalesState);
    if (failed.length) throw new PartialFailure(`not read: ${failed.join(", ")}`);
  },
};
