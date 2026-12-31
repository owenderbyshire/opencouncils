/**
 * The daily update as a reader would know it: a few parts of the site, each with the jobs that keep it up to date. The
 * jobs' own names ("cmis", "past-decisions") mean nothing to anyone else, and the rest are our own housekeeping.
 */
export const PARTS = {
  meetings: ["meetings", "meeting-details", "vale", "past-decisions", "cmis", "cmis-papers"],
  people: ["committees", "councillors", "executive-posts"],
  planned: ["forward-plans"],
  elections: ["election-day", "ward-results", "ward-by-elections"],
  watchdogs: ["regulators", "ombudsman-wales", "watchdogs"],
  authorities: ["authorities"],
  tax: ["council-tax"],
  summaries: ["summaries"],
  overviews: ["topic-briefs", "council-briefs"],
  search: ["index"],
} as const satisfies Record<string, readonly string[]>;

export type Part = keyof typeof PARTS;
/** "stopped" is a job that was cut short, and never said how it went (`pipelineStatus`). */
export type Result = "ok" | "partial" | "failed" | "running" | "stopped";

interface Run {
  job: string;
  finishedAt: string | null;
  status: string;
}

/** Each part with the day by which all its jobs had last run, and how they went together. A part whose jobs have never run is left out. */
export function partsOf(runs: Run[]): Array<{ part: Part; on: string | null; result: Result }> {
  return (Object.keys(PARTS) as Part[]).flatMap((part) => {
    const mine = runs.filter((r) => (PARTS[part] as readonly string[]).includes(r.job));
    if (!mine.length) return [];
    const is = (status: string) => mine.filter((r) => r.status === status).length;
    const result: Result = is("running") ? "running" : is("stopped") ? "stopped" : is("failed") === mine.length ? "failed" : is("ok") === mine.length ? "ok" : "partial";
    return [{ part, on: mine.map((r) => r.finishedAt).sort((a, b) => (a ?? "").localeCompare(b ?? ""))[0], result }];
  });
}
