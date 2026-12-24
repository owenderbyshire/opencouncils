/** planning.edau.uk/robots.txt. This site's own is src/app/robots.ts. */
import { ROBOTS } from "@/lib/planning-pages";

export const GET = (): Response => new Response(ROBOTS, { headers: { "content-type": "text/plain; charset=utf-8" } });
