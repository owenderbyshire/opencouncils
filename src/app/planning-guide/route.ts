/**
 * The public planning guide's front page, served at planning.edau.uk (src/proxy.ts), with none of this site's menus.
 * Each council and national park has a page of its own: ./council/[id]/route.ts.
 */
import { planningFront, planningPlaces } from "@/data/planning-guide";
import { frontPage } from "@/lib/planning-pages";
import { guideFile, HTML, KEEP } from "./files";

export async function GET(): Promise<Response> {
  const [page, css, facts, places] = await Promise.all([guideFile("front.html"), guideFile("style.css"), planningFront(), planningPlaces()]);
  if (!facts) return new Response("The planning guide has no records to show at the moment. Please try again later.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(frontPage(page, css, facts, places), { headers: { "content-type": HTML, "cache-control": KEEP } });
}
