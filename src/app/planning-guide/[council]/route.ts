/**
 * One council's decisions, and its refusal reasons where they are held, fetched by its page when a reader asks for them.
 * They hold addresses, so search engines are told to leave them out.
 */
import { planningCouncil } from "@/data/planning-guide";
import { registerEntry } from "@/lib/register";
import { PLANNING_AUTHORITIES } from "@data/curated/planning-authorities";
import { KEEP } from "../files";

export async function GET(_: Request, { params }: { params: Promise<{ council: string }> }): Promise<Response> {
  const { council } = await params;
  const known = registerEntry(council) || PLANNING_AUTHORITIES.some((a) => a.id === council);
  const data = known ? await planningCouncil(council) : null;
  return Response.json(data ?? { error: "not found" }, { status: data ? 200 : 404, headers: { "x-robots-tag": "noindex", ...(data && { "cache-control": KEEP }) } });
}
