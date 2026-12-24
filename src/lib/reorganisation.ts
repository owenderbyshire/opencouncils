import data from "@data/curated/reorganisation.json";
import { registerEntry } from "@data/curated/councils";

/** How far an area has got: confirmed in law, proposed by the government but not decided, or still under review. */
export type ReorgStage = "confirmed" | "proposed" | "review";

/** A council that a new one would cover, or the part of it the new one would cover. */
export interface Covered {
  id: string;
  part?: string;
  places?: string;
}

export interface NewCouncil {
  /** Only a confirmed council is in the register, so only it has an id and a page. */
  id?: string;
  name: string;
  covers: Covered[];
}

export interface ReorgArea {
  id: string;
  /** The county's name, for a sentence that has no room for the whole area's. */
  short: string;
  area: string;
  stage: ReorgStage;
  /** Every council there now. */
  councils: string[];
  /** Those a proposal would leave as they are. */
  unchanged: string[];
  /** The county council, which goes with all the others. */
  county: string;
  /** Empty while the area is under review. */
  new: NewCouncil[];
  /** The names are only descriptions so far. */
  workingNames: boolean;
  /** The day the new councils take over. */
  start: string;
  announced: string | null;
  views: { by: string; url: string } | null;
  shadowElection: string | null;
  /** A decision made before the review, and the day it was withdrawn. */
  earlier: { decided: string; withdrawn: string } | null;
  sources: Array<{ title: string; url: string }>;
}

type Written = Pick<ReorgArea, "id" | "area" | "councils" | "sources"> & Partial<ReorgArea> & { status: "proposed" | "review" };

const isCounty = (id: string) => registerEntry(id)?.kind === "county";
const shortName = (id: string) => id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** The areas confirmed in law are under `changes`, which also puts their new councils in the register. */
const confirmed: ReorgArea[] = data.changes.map((c) => {
  const councils = [...new Set(c.new.flatMap((n) => n.replaces))];
  return {
    id: c.area.toLowerCase().replace(/ /g, "-"),
    short: c.area,
    area: c.area,
    stage: "confirmed",
    councils,
    unchanged: [],
    county: councils.find(isCounty)!,
    new: c.new.map((n) => ({ id: n.id, name: n.name, covers: n.replaces.filter((id) => !isCounty(id)).map((id) => ({ id })) })),
    workingNames: false,
    start: c.vestingDate,
    announced: null,
    views: null,
    shadowElection: c.shadowElection,
    earlier: null,
    sources: c.sources,
  };
});

const undecided: ReorgArea[] = (data.areas as Written[]).map(({ status, ...a }) => ({
  short: shortName(a.id),
  unchanged: [],
  county: a.councils.find(isCounty)!,
  new: [],
  workingNames: false,
  announced: null,
  views: null,
  shadowElection: null,
  earlier: null,
  ...a,
  stage: status,
  start: data.vestingDate,
}));

/** Every area of England being reorganised. */
export const REORG_AREAS: ReorgArea[] = [...confirmed, ...undecided];

/** The programme's own dates, and the government's list of what it has announced. */
export const REORG = {
  lastAnnouncement: data.lastAnnouncement,
  announcements: data.announcements,
  electionsMonth: data.electionsMonth,
  start: data.vestingDate,
};

export const areasAt = (stage: ReorgStage) => REORG_AREAS.filter((a) => a.stage === stage);

/** The councils in an area that are to go, or could. */
export const going = (a: ReorgArea) => a.councils.filter((id) => !a.unchanged.includes(id));

/** How many councils go, and how many replace them, across some areas. */
export function tally(areas: ReorgArea[]): { now: number; then: number } {
  return { now: areas.reduce((n, a) => n + going(a).length, 0), then: areas.reduce((n, a) => n + a.new.length, 0) };
}

const byCouncil = new Map(REORG_AREAS.flatMap((a) => a.councils.map((id) => [id, a] as const)));

/** The area a council is in, if that area is being reorganised. */
export const reorgAreaOf = (councilId: string): ReorgArea | null => byCouncil.get(councilId) ?? null;

/** The new councils that take over from this one: all of its area's for a county council. */
export const successorsOf = (a: ReorgArea, councilId: string) => (councilId === a.county ? a.new : a.new.filter((n) => n.covers.some((c) => c.id === councilId)));
