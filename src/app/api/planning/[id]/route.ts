/**
 * One council's decisions, and its refusal reasons where they are held, fetched by its page in the planning guide when a
 * reader opens its figures. They hold addresses, so search engines are told to leave them out.
 */
import { planningCouncil } from "@/data/planning-guide";
import { registerEntry } from "@/lib/register";
import { PLANNING_AUTHORITIES } from "@data/curated/planning-authorities";
import { KEEP } from "../keep";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const known = registerEntry(id) || PLANNING_AUTHORITIES.some((a) => a.id === id);
  const data = known ? await planningCouncil(id) : null;
  return Response.json(data ?? { error: "not found" }, { status: data ? 200 : 404, headers: { "x-robots-tag": "noindex", ...(data && { "cache-control": KEEP }) } });
}
