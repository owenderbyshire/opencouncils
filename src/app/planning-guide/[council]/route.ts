/** One council's decisions and refusal reasons, for the planning guide's page. */
import { planningCouncil } from "@/data/planning-guide";
import { GUIDE_COUNCILS } from "@/lib/planning-guide";

export async function GET(_: Request, { params }: { params: Promise<{ council: string }> }): Promise<Response> {
  const { council } = await params;
  const id = GUIDE_COUNCILS.find((c) => c === council);
  const data = id ? await planningCouncil(id) : null;
  return Response.json(data ?? { error: "not found" }, { status: data ? 200 : 404, headers: { "x-robots-tag": "noindex" } });
}
