/** planning.edau.uk/sitemap.xml: the guide's front page and every council's. */
import { planningPlaces } from "@/data/planning-guide";
import { sitemap } from "@/lib/planning-pages";

export async function GET(): Promise<Response> {
  return new Response(sitemap(await planningPlaces()), { headers: { "content-type": "application/xml; charset=utf-8" } });
}
