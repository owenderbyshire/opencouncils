import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import type { RegulatorsState } from "../../pipeline/jobs/regulators";
import type { Rating } from "../../pipeline/sources/regulators";
import { one, sql } from "./db";

export type { Rating } from "../../pipeline/sources/regulators";

export interface CouncilRegulators {
  cqc: { rating: Rating; url: string; readAt: string } | null;
  notices: { title: string; url: string; updated: string }[];
  /** A statutory intervention or inspection by the Government in force now. */
  intervention: { kind: "intervention" | "inspection"; title: string; url: string; updated: string } | null;
}

async function state(): Promise<RegulatorsState | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("reference");
  const r = await one<{ value: RegulatorsState }>(sql`select value from pipeline_state where key = 'regulators'`).catch(() => null);
  return r?.value ?? null;
}

/** What the regulators and the Government have published about one council (pipeline/jobs/regulators.ts): null when nothing is held. */
export async function councilRegulators(councilId: string): Promise<CouncilRegulators | null> {
  const s = await state();
  const cqc = s?.cqc?.councils[councilId];
  const notices = s?.bestValue?.councils[councilId] ?? [];
  const intervention = s?.interventions?.councils[councilId] ?? null;
  if (!cqc && !notices.length && !intervention) return null;
  return { cqc: cqc && s?.cqc ? { ...cqc, readAt: s.cqc.readAt } : null, notices, intervention };
}

export interface RegulatorsOverview {
  /** Council ids under statutory intervention, and under inspection, now. */
  interventions: { id: string; kind: "intervention" | "inspection"; url: string; updated: string }[];
  /** Council ids with a Best Value Notice in force. */
  notices: { id: string; url: string; updated: string }[];
  /** Council ids by the care regulator's rating. */
  cqc: Record<Rating, string[]>;
  readAt: string | null;
}

/** Everything held, for the page about all councils: null until the job has run. */
export async function regulatorsOverview(): Promise<RegulatorsOverview | null> {
  const s = await state();
  if (!s) return null;
  const cqc: Record<Rating, string[]> = { outstanding: [], good: [], "requires improvement": [], inadequate: [] };
  for (const [id, v] of Object.entries(s.cqc?.councils ?? {})) cqc[v.rating]?.push(id);
  return {
    interventions: Object.entries(s.interventions?.councils ?? {}).map(([id, v]) => ({ id, kind: v.kind, url: v.url, updated: v.updated })),
    notices: Object.entries(s.bestValue?.councils ?? {}).flatMap(([id, v]) => (v[0] ? [{ id, url: v[0].url, updated: v[0].updated }] : [])),
    cqc,
    readAt: s.cqc?.readAt ?? s.interventions?.readAt ?? s.bestValue?.readAt ?? null,
  };
}
