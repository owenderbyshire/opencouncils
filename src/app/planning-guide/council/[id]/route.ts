/** One council's or national park's page in the planning guide: planning.edau.uk/<id>. */
import { planningPlace, planningPlaces } from "@/data/planning-guide";
import { GUIDE_URL, missingPage, placePage } from "@/lib/planning-pages";
import { placeSaid } from "@/lib/planning-places";
import { guideFile, HTML, KEEP } from "../../files";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const [css, places] = await Promise.all([guideFile("style.css"), planningPlaces()]);
  const place = places.find((p) => p.id === id);
  if (!place) {
    const meant = placeSaid(id, places);
    if (meant) return new Response(null, { status: 308, headers: { location: `${GUIDE_URL}/${meant.id}` } });
    return new Response(missingPage(css), { status: 404, headers: { "content-type": HTML, "x-robots-tag": "noindex" } });
  }
  const [page, facts] = await Promise.all([guideFile("council.html"), planningPlace(place)]);
  return new Response(placePage(page, css, place, facts, places), { headers: { "content-type": HTML, "cache-control": KEEP } });
}
