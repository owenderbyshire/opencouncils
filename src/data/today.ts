import "server-only";
import { cacheLife } from "next/cache";
import { ukToday } from "@/i18n/format";

/** Today's date in the UK, for a page made ahead of time that only needs to know which dates have passed. */
export async function today(): Promise<string> {
  "use cache";
  cacheLife("days");
  return ukToday();
}
