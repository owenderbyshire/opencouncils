"use client";

import { Analytics } from "@vercel/analytics/next";
import { counted } from "@/lib/page-views";

/** Counts readers' page views with Vercel Web Analytics. */
export function VisitCounter() {
  return <Analytics beforeSend={counted} />;
}
