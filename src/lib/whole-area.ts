import { ELECTED_MAYORS } from "@data/curated/elected-mayors";

/*
 * "Wards" that aren't wards. ModernGov lists people who have none under "No Ward", and councils write the whole area as
 * the ward of a mayor elected by everyone in it: "All" (Watford), "Citywide" (Leicester), the council's own name
 * (Middlesbrough). Until 24 December 2026 each had a ward page here ("The councillors who represent No Ward"), and ten
 * elected mayors were counted among the councillors, though a mayor holds no seat.
 */

/** Written so that JavaScript and Postgres read it the same way: src/lib/seats-query.ts uses it in SQL. */
export const WHOLE_AREA = "^(no-ward|all|all-wards(-.*)?|(city|borough|district)-?wide|(.*-)?elected-mayor(-.*)?)$";
const wholeArea = new RegExp(WHOLE_AREA);

/** Whether a ward's slug is a ward that elects councillors. */
export function isWard(slug: string | null | undefined, councilId: string): slug is string {
  return Boolean(slug) && !wholeArea.test(slug!) && !(ELECTED_MAYORS.has(councilId) && slug === councilId);
}
