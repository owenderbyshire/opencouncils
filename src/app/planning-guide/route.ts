/**
 * The public planning guide, served at planning.edau.uk (src/proxy.ts). One page of its own, with none of this site's
 * menus: src/planning-guide/page.html with the figures from src/data/planning-guide.ts put in. The page asks for one
 * council's decisions at a time from ./[council]/route.ts.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { planningOverview } from "@/data/planning-guide";
import { SITE } from "@/lib/site";

export async function GET(): Promise<Response> {
  const [page, data] = await Promise.all([readFile(join(process.cwd(), "src/planning-guide/page.html"), "utf8"), planningOverview()]);
  const headers = { "content-type": "text/html; charset=utf-8", "x-robots-tag": "noindex" };
  if (!data) return new Response("The planning guide has no records to show at the moment. Please try again later.", { status: 503, headers: { ...headers, "content-type": "text/plain; charset=utf-8" } });
  // "<" is escaped so no council's text can end the script.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return new Response(page.replaceAll("{{contact}}", SITE.contactEmail).replace("/*DATA*/null", () => json), { headers });
}
