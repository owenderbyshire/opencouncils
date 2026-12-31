/**
 * Named job sequences. Kept free of imports and side effects: a test checks the
 * about page's "Data status" (src/lib/data-status.ts) against them.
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
  // Finds nothing to do once it has been through every council.
  "past-decisions",
  "cmis",
  "cmis-papers",
  // After every reader of the councils' own sites.
  "read-days",
  // Finds nothing to do once it has been through every council.
  "stray-codes",
  "executive-posts",
  "forward-plans",
  "election-day",
  "ward-results",
  "ward-by-elections",
  "withheld-names",
  "regulators",
  "council-tax",
  "council-services",
  "council-services-england",
  "ombudsman-wales",
  "planning-guide",
  "planning-wales",
  "summaries",
  "index",
  "watchdogs",
  "alerts",
  "digest",
  "briefings",
  // Does nothing until it is switched on.
  "expire-subscribers",
  // The written overviews, a few each night under one monthly cap (pipeline/lib/brief-budget.ts).
  "topic-briefs",
  "council-briefs",
  // The mayors' strategic authorities, in tables and under a summaries cap of their own. After everything readers are
  // sent, so that a slow night here holds up no email.
  "authorities",
  "checks",
] as const;
