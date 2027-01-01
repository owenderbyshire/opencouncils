import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { councilGuide, GUIDE_COUNCILS, GUIDE_FROM, type CouncilGuide, type GuideApp, type GuideMore, type Reasons } from "@/lib/planning-guide";
import { councilPlanning, countsOf, type CouncilPlanning, type FrontFacts, type PlaceFacts } from "@/lib/planning-pages";
import { guidePlaces, inEngland, type GuidePlace, type OwnRegisters } from "@/lib/planning-places";
import type { PlanningFigures } from "../../pipeline/jobs/planning-figures";
import type { PlanningAppeals } from "../../pipeline/jobs/planning-appeals";
import type { PlanningPlans } from "../../pipeline/jobs/planning-plans";
import { one, rows, sql } from "./db";

const state = async <T>(key: string): Promise<T | null> => (await one<{ value: T }>(sql`select value from pipeline_state where key = ${key}`))?.value ?? null;

/** The councils whose own register we read, or one of them. Some registers list no decision notices, and so give no reasons. */
async function ownRegisters(id?: string): Promise<OwnRegisters> {
  const [read, told] = await Promise.all([
    rows<{ id: string; day: string }>(sql`select authority as id, max(updated_at)::date::text as day from planning_applications where ${id ? sql`authority = ${id} and` : sql``} start_date >= ${GUIDE_FROM}::date group by authority`),
    rows<{ key: string }>(sql`select key from pipeline_state where ${id ? sql`key = ${`planning-reasons:${id}`}` : sql`key like 'planning-reasons:%'`} and jsonb_path_exists(value, '$.*.reasons[0]')`),
  ]);
  const reasons = new Set(told.map((r) => r.key.replace("planning-reasons:", "")));
  return Object.fromEntries(read.filter((r) => (GUIDE_COUNCILS as readonly string[]).includes(r.id)).map((r) => [r.id, { day: r.day, reasons: reasons.has(r.id) }]));
}

/** The councils and parks read from UK PlanIt or opencouncil.wales whose records are fit to show (pipeline/lib/planning-ready.ts). */
const others = async (): Promise<GuideMore> => (await state<GuideMore>("planning-guide-more")) ?? {};

/** One council's decisions, sorted and counted. Null where none are held. */
async function read(id: string, own: OwnRegisters): Promise<CouncilGuide | null> {
  const [apps, reasons] = await Promise.all([
    rows<GuideApp & { read: string }>(sql`
      select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, address, url,
        (max(updated_at) over ())::date::text as read
      from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`),
    own[id] ? state<Reasons>(`planning-reasons:${id}`) : null,
  ]);
  return apps.length ? councilGuide(apps, own[id] ? (reasons ?? {}) : null, apps[0].read, undefined, inEngland(id)) : null;
}

/** The councils whose decisions the guide shows. */
async function shown() {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const [own, more] = await Promise.all([ownRegisters(), others()]);
  return { own, more };
}

/** One council's figures and examples, addresses included, for a reader who opens them. Null where the guide has no decisions of its. */
export async function planningCouncil(id: string): Promise<CouncilGuide | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("planning");
  const { own, more } = await shown();
  return own[id] || more[id] ? read(id, own) : null;
}

/*
 * What this site's pages are made from: counts alone, kept for a day under a tag that the councils' pages carry already.
 * Nothing here may use what is kept under "planning". That tag is sent several times a day, and each time Vercel would
 * save every council's page again.
 */

/** What the guide holds about every authority. */
async function held() {
  "use cache";
  cacheLife("days");
  cacheTag("reference");
  const [figures, appeals, plans, more, own] = await Promise.all([state<PlanningFigures>("planning-figures"), state<PlanningAppeals>("planning-appeals"), state<PlanningPlans>("planning-plans"), others(), ownRegisters()]);
  return { figures: figures ?? {}, appeals, plans, more, own };
}

/** Every council and park with a page in the guide, by name. */
export async function planningPlaces(): Promise<GuidePlace[]> {
  "use cache";
  cacheLife("days");
  cacheTag("reference");
  const { figures, more, own } = await held();
  return guidePlaces(figures, more, own);
}

/** What the guide's front page shows: official figures, and why the councils it reads refuse. Null when it holds none. */
export async function planningFront(): Promise<FrontFacts | null> {
  "use cache";
  cacheLife("days");
  cacheTag("reference");
  const { figures, appeals, own } = await held();
  if (!figures.england) return null;
  const told = await Promise.all(Object.keys(own).filter((id) => own[id].reasons).map((id) => read(id, own)));
  return { figures, appeals, reasons: told.flatMap((c) => (c ? [{ homes: c.homes, others: c.others }] : [])) };
}

/** What the guide holds about one place, for its page. */
export async function planningPlace(place: GuidePlace): Promise<PlaceFacts> {
  "use cache";
  cacheLife("days");
  cacheTag("reference");
  const { figures, appeals, plans, own } = await held();
  const f = place.nation === "scotland" ? undefined : figures[place.nation];
  const decisions = place.decisions ? await read(place.id, own) : null;
  return {
    figures: f ? { from: f.from, to: f.to, page: f.page, total: f.total, own: f.authorities.find((x) => x.id === place.id) ?? null } : null,
    appeals: appeals && { from: appeals.from, to: appeals.to, page: appeals.page, england: appeals.england, own: appeals.councils[place.id] ?? null },
    plans: plans && { page: plans.page, readAt: plans.readAt, own: plans.councils[place.id] ?? null },
    decisions: decisions && countsOf(decisions),
  };
}

/** What a council's own page on this site says of its planning, with its page in the guide. Null where the guide has none. */
export async function planningOf(councilId: string): Promise<CouncilPlanning | null> {
  "use cache";
  cacheLife("days");
  cacheTag("reference");
  const [figures, more, own] = await Promise.all([state<PlanningFigures>("planning-figures"), others(), ownRegisters(councilId)]);
  const place = guidePlaces(figures ?? {}, more, own).find((p) => p.id === councilId);
  return place ? councilPlanning(place, figures ?? {}) : null;
}
