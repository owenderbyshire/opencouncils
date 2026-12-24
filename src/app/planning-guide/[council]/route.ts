/** One council's decisions, and its refusal reasons where they are held, for the planning guide's page. */
import { planningCouncil } from "@/data/planning-guide";
import { registerEntry } from "@/lib/register";
import { PLANNING_AUTHORITIES } from "@data/curated/planning-authorities";

export async function GET(_: Request, { params }: { params: Promise<{ council: string }> }): Promise<Response> {
  const { council } = await params;
  const known = registerEntry(council) || PLANNING_AUTHORITIES.some((a) => a.id === council);
  const data = known ? await planningCouncil(council) : null;
  return Response.json(data ?? { error: "not found" }, { status: data ? 200 : 404, headers: { "x-robots-tag": "noindex" } });
}
