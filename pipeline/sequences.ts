/**
 * Named job sequences. Kept free of imports and side effects so the website
 * can show the nightly order without loading the CLI.
 */
export const DAILY_SEQUENCE = [
  // OpenCouncils (UK): the meetings core only. The Welsh site's extra jobs
  // (planning, LDPs, StatsWales figures, consultations, Welsh fixes, by-elections
  // from Open Council Data) stay in the code but out of the nightly run.
  "seed",
  "committees",
  "councillors",
  "meetings",
  "meeting-details",
  "vale",
  "cmis",
  "executive-posts",
  "forward-plans",
  // Planning applications from the English councils' own registers (about two minutes). England only unless asked.
  "arcus",
  "election-day",
  "ward-results",
  "regulators",
  "council-tax",
  "summaries",
  "index",
  "watchdogs",
  "alerts",
  "digest",
  "briefings",
  // The written overviews, a few each night under one monthly cap (pipeline/lib/brief-budget.ts).
  "topic-briefs",
  "council-briefs",
  "checks",
] as const;
