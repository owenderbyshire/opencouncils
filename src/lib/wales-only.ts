/**
 * Sections copied from opencouncil.wales that only make sense for Wales
 * (its lists and maps of planning applications, LDPs, consultations,
 * StatsWales performance, 2027 Welsh elections, and the one-decision tables
 * under /compare, which hold only Welsh councils). Their pages stay in the
 * code, unrouted: the proxy answers "not found" for them, and for the data
 * behind the planning map, and the sitemap leaves them out. The planning
 * guide (/planning and /planning/<council>) and the topic page
 * /topics/planning are for every council, so they are not among them, and nor
 * is /elections, which has a share picture under its address.
 */
export const WALES_ONLY =
  /^\/(consultations|performance|issues)(\/|$)|^\/planning\/(application|league|map|plans)(\/|$)|^\/api\/planning\/live(\/|$)|^\/elections\/(?!opengraph-image$)|^\/compare\/[^/]+|^\/(?!api\/|topics\/|planning\/)[a-z0-9-]+\/(planning|performance|money|area|issues)(\/|$)/;
