"use client";

import { Analytics } from "@vercel/analytics/next";

/**
 * Parts of an address that belong to one person: the signed links in our emails (/follow?u=…&t=…) let whoever holds one
 * change what that reader gets, and /find?postcode=… says where someone lives.
 */
const PRIVATE = ["u", "t", "postcode"];

function withoutPrivateParts<T extends { url: string }>(event: T): T {
  const url = new URL(event.url);
  for (const key of PRIVATE) url.searchParams.delete(key);
  return { ...event, url: url.toString() };
}

/** Counts page views with Vercel Web Analytics, which never sees those parts. */
export function VisitCounter() {
  return <Analytics beforeSend={withoutPrivateParts} />;
}
