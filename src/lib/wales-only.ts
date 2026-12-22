/**
 * Sections copied from opencouncil.wales that only make sense for Wales
 * (planning, LDPs, consultations, StatsWales performance, 2027 Welsh
 * elections, and the one-decision tables under /compare, which hold only Welsh
 * councils). Their pages stay in the code, unrouted: the proxy answers "not
 * found" for them, and the sitemap leaves them out. The topic page
 * /topics/planning is for every council, so it is not one of them.
 */
export const WALES_ONLY = /^\/(planning|consultations|performance|issues)(\/|$)|^\/elections\/|^\/compare\/[^/]+|^\/(?!topics\/)[a-z0-9-]+\/(planning|performance|money|area|issues)(\/|$)/;
