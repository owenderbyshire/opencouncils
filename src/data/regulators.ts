import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { RegulatorsState } from "../../pipeline/jobs/regulators";
import type { Rating } from "../../pipeline/sources/regulators";
import { leftOut, one, sql } from "./db";

export type { Rating } from "../../pipeline/sources/regulators";

export interface CouncilRegulators {
  /** The care regulator's rating, the day its report came out where we know it, and the day we last saw it there. */
  cqc: { rating: Rating; url: string; published: string | null; seen: string } | null;
  /** Ofsted's judgement of children's services, in its words, with the day inspected and the day its list is "as at". */
  ofsted: { judgement: string; rating: Rating; inspected: string; url: string; asAt: string | null } | null;
  notices: { title: string; url: string; updated: string }[];
  /** A statutory intervention or inspection by the Government in force now. */
  intervention: { kind: "intervention" | "inspection"; title: string; url: string; updated: string } | null;
}

async function state(): Promise<RegulatorsState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: RegulatorsState }>(sql`select value from pipeline_state where key = 'regulators'`).catch(leftOut(null));
  return r?.value ?? null;
}

/** What the regulators and the Government have published about one council (pipeline/jobs/regulators.ts): null when nothing is held. */
export async function councilRegulators(councilId: string): Promise<CouncilRegulators | null> {
  const s = await state();
  const cqc = s?.cqc?.councils[councilId];
  const notices = s?.bestValue?.councils[councilId] ?? [];
  const intervention = s?.interventions?.councils[councilId] ?? null;
  const o = s?.ofsted?.councils[councilId];
  const ofsted = o && s?.ofsted ? { judgement: o.judgement, rating: o.rating, inspected: o.inspected, url: o.url ?? s.ofsted.page, asAt: s.ofsted.asAt } : null;
  if (!cqc && !ofsted && !notices.length && !intervention) return null;
  return { cqc: cqc && s?.cqc ? { rating: cqc.rating, url: cqc.url, published: cqc.published ?? null, seen: cqc.seen ?? s.cqc.readAt.slice(0, 10) } : null, ofsted, notices, intervention };
}

export interface RegulatorsOverview {
  /** Council ids under statutory intervention, and under inspection, now. */
  interventions: { id: string; kind: "intervention" | "inspection"; url: string; updated: string }[];
  /** Council ids with a Best Value Notice in force. */
  notices: { id: string; url: string; updated: string }[];
  /** Council ids by the care regulator's rating. */
  cqc: Record<Rating, string[]>;
  /** Council ids by Ofsted's judgement of children's services, and the day its list is "as at". */
  ofsted: Record<Rating, string[]>;
  ofstedAsAt: string | null;
  readAt: string | null;
}

/** Everything held, for the page about all councils: null until the job has run. */
export async function regulatorsOverview(): Promise<RegulatorsOverview | null> {
  const s = await state();
  if (!s) return null;
  const cqc: Record<Rating, string[]> = { outstanding: [], good: [], "requires improvement": [], inadequate: [] };
  for (const [id, v] of Object.entries(s.cqc?.councils ?? {})) cqc[v.rating]?.push(id);
  const ofsted: Record<Rating, string[]> = { outstanding: [], good: [], "requires improvement": [], inadequate: [] };
  for (const [id, v] of Object.entries(s.ofsted?.councils ?? {})) ofsted[v.rating]?.push(id);
  return {
    interventions: Object.entries(s.interventions?.councils ?? {}).map(([id, v]) => ({ id, kind: v.kind, url: v.url, updated: v.updated })),
    notices: Object.entries(s.bestValue?.councils ?? {}).flatMap(([id, v]) => (v[0] ? [{ id, url: v[0].url, updated: v[0].updated }] : [])),
    cqc,
    ofsted,
    ofstedAsAt: s.ofsted?.asAt ?? null,
    readAt: s.cqc?.readAt ?? s.interventions?.readAt ?? s.bestValue?.readAt ?? null,
  };
}
