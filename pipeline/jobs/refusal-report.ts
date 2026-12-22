/**
 * Read-only report on the council sites that refuse the pipeline: for each, what the refusal looks like when the
 * normal reader asks directly (never through the relay), and what its robots.txt says for the paths the reader
 * uses. Two requests per site. Nothing is stored; the report is in the run log.
 *
 *   pnpm pipeline refusal-report [--council blackpool,torbay]   # those councils only
 */
import platforms from "../../data/curated/platforms.json";
import { PIPELINE_RELAY_HOSTS } from "../../src/lib/relay-hosts";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { USER_AGENT } from "../lib/http";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { parseRobots, ROBOTS_AGENT } from "../lib/robots";

/** Paths the ModernGov readers use. */
const PATHS = ["/mgWebService.asmx/GetCommittees", "/mgListCommittees.aspx", "/mgListExecPosts.aspx", "/mgDelegatedDecisions.aspx", "/mgIssueHistoryHome.aspx"];

async function ask(url: string): Promise<{ status: number | null; note: string; body: string }> {
  try {
    const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "*/*" }, signal: AbortSignal.timeout(20_000), redirect: "manual" });
    const body = (await res.text()).slice(0, 4000);
    const marks = ["just a moment", "cloudflare", "azure waf", "captcha", "access denied", "request blocked", "incapsula", "akamai"].filter((m) => body.toLowerCase().includes(m));
    return { status: res.status, note: `${res.headers.get("server") ?? "no server header"}${res.headers.get("location") ? `; redirects to ${res.headers.get("location")}` : ""}${marks.length ? `; page mentions: ${marks.join(", ")}` : ""}`, body };
  } catch (err) {
    const e = err as Error & { cause?: { code?: string; message?: string } };
    return { status: null, note: `${e.name}: ${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ""}`, body: "" };
  }
}

export const refusalReportJob: Job = {
  name: "refusal-report",
  description: "Read-only: how each refusing council site answers the normal reader, and its robots.txt for our paths",
  async run(ctx) {
    const hosts = new Map<string, string>();
    for (const c of ACTIVE_COUNCILS) if (c.moderngovBase && PIPELINE_RELAY_HOSTS.has(new URL(c.moderngovBase).host)) hosts.set(c.id, c.moderngovBase);
    const only = (argString(ctx.args, "council") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const councils = (platforms as unknown as { councils: Record<string, { base: string | null }> }).councils;
    if (only.length) hosts.clear();
    for (const id of only.length ? only : ["bridgend", "camden", "brighton-and-hove", "wandsworth", "bolsover"]) {
      const base = ACTIVE_COUNCILS.find((c) => c.id === id)?.moderngovBase ?? councils[id]?.base;
      if (base) hosts.set(id, base);
    }
    for (const [id, base] of hosts) {
      const origin = new URL(base).origin;
      const robots = await ask(`${origin}/robots.txt`);
      let rules = "not read";
      if (robots.status === 200 && !/^\s*</.test(robots.body)) {
        const r = parseRobots(robots.body, ROBOTS_AGENT);
        rules = PATHS.map((p) => `${p}: ${r.allows(p) ? "allowed" : "closed"}`).join("; ") + (r.crawlDelay ? `; crawl-delay ${r.crawlDelay}s` : "");
      } else if (robots.status !== null && robots.status >= 400 && robots.status < 500) rules = "no robots.txt (4xx): nothing closed";
      const data = await ask(`${base}/mgWebService.asmx/GetCommittees`);
      ctx.log(`${id} (${origin}): robots.txt ${robots.status ?? "no answer"} [${robots.note}] => ${rules} | data service ${data.status ?? "no answer"} [${data.note}]`);
    }
  },
};
