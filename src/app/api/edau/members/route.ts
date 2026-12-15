import { applyEdauMembers } from "@/data/edau-members";
import { edauPlansIncluded, parseMembers, secretFrom, verifyList } from "@/lib/edau-members";

/**
 * Edau UK's nightly member list (src/lib/edau-members.ts). Answers 404 unless monitors are on, EDAU_MEMBERS=1 and
 * EDAU_MEMBERS_SECRET is set, and 401 unless the request is signed with that secret within the last ten minutes. Logs
 * counts only.
 */
export async function POST(req: Request) {
  const secret = secretFrom(process.env, "EDAU_MEMBERS_SECRET");
  if (!edauPlansIncluded() || !secret) return new Response("Not found", { status: 404 });
  const length = Number(req.headers.get("content-length") ?? 0);
  if (length > 20_000_000) return new Response("Too large", { status: 413 });
  const body = await req.text();
  if (body.length > 20_000_000) return new Response("Too large", { status: 413 });
  if (!verifyList(secret, req.headers.get("x-edau-time"), body, req.headers.get("x-edau-signature")))
    return new Response("Unauthorised", { status: 401 });
  const members = parseMembers(body);
  if (!members) return new Response("Bad list", { status: 400 });
  const result = await applyEdauMembers(secret, members);
  console.log(`edau members: ${members.length} sent, ${result.matched} matched, ${result.ended} ended`);
  return Response.json(result);
}
