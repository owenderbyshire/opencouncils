/**
 * Read-only report on how council sites answer us: a clear no, a fault, or no answer (pipeline/lib/refusal.ts). It
 * asks directly, under our own name: robots.txt first, then one small records request if
 * robots.txt allows it. Where nothing comes back it waits and tries twice more, and says how far the connection got.
 * It also says which of the addresses we read there a robots.txt closes, as some close the documents alone, and which
 * sites ask for a wait between pages.
 * Nothing is stored; the report is in the run log.
 *
 *   pnpm pipeline refusal-report                               # every council whose records we read or know the address of, but those that said no
 *   pnpm pipeline refusal-report --council blackpool,torbay    # those councils only
 *   pnpm pipeline refusal-report --robots                      # asks each site for its robots.txt and nothing else, councils we read only
 *
 * A council that told us no in writing is asked for nothing, even by name: change its answer in records-sites.ts first.
 */
import { lookup } from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import { sql } from "drizzle-orm";
import platforms from "../../data/curated/platforms.json";
import { ACTIVE_COUNCILS, RECORD_COUNCILS, toldNo } from "../../data/curated/councils";
import { RECORDS_SITES, listPage, saidNo } from "../../data/curated/records-sites";
import { webServiceUrl } from "../../src/lib/official-urls";
import type { Job, JobContext } from "../lib/job";
import { readAnswer, type SiteAnswer } from "../lib/refusal";
import { USER_AGENT } from "../lib/request";
import { robotsFor, rulesFromReply } from "../lib/robots";
import { argString, mapLimit } from "../lib/util";

const TRIES = 3;
const WAIT_MS = 15_000;

interface Asked {
  status: number | null;
  body: string;
  note: string;
  ms: number;
}

async function ask(url: string): Promise<Asked> {
  const started = Date.now();
  try {
    const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "*/*" }, signal: AbortSignal.timeout(45_000) });
    const body = (await res.text()).slice(0, 100_000);
    const text = body.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
    const moved = new URL(res.url).host === new URL(url).host ? "" : `, moved to ${new URL(res.url).host}`;
    return { status: res.status, body, note: `HTTP ${res.status}${moved}, ${res.headers.get("server") ?? "no server name"}${res.ok ? "" : `, "${text}"`}`, ms: Date.now() - started };
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    const code = e.cause?.code ?? e.name;
    return { status: null, body: "", note: code, ms: Date.now() - started };
  }
}

/** How far a connection gets, for a site that sends nothing back: its address, the connection, then the secure handshake. */
async function reach(host: string): Promise<string> {
  let ip: string;
  try {
    ip = (await lookup(host)).address;
  } catch (e) {
    return `no address (${(e as { code?: string }).code})`;
  }
  const tcp = await new Promise<string>((resolve) => {
    const s = net.connect({ host: ip, port: 443, timeout: 20_000 });
    const end = (r: string) => (s.destroy(), resolve(r));
    s.on("connect", () => end("ok")).on("timeout", () => end("timed out")).on("error", (e) => end((e as { code?: string }).code ?? "failed"));
  });
  if (tcp !== "ok") return `address found, connection ${tcp}`;
  const secure = await new Promise<string>((resolve) => {
    // Nothing is sent or read here: only the certificate's own state is reported.
    const s = tls.connect({ host: ip, port: 443, servername: host, rejectUnauthorized: false, timeout: 20_000 });
    const end = (r: string) => (s.destroy(), resolve(r));
    s.on("secureConnect", () => end(s.authorized ? "certificate good" : `certificate: ${String(s.authorizationError)}, ${issuer(s)}`))
      .on("timeout", () => end("secure handshake timed out"))
      .on("error", (e) => end(`secure handshake failed (${(e as { code?: string }).code ?? "unknown"})`));
  });
  return `address found, connected, ${secure}`;
}

/** Who signed a site's certificate and where that signer publishes its own, for a site that leaves the signer's out. */
function issuer(s: tls.TLSSocket): string {
  const c = s.getPeerCertificate();
  const at = (c.infoAccess as Record<string, string[]> | undefined)?.["CA Issuers - URI"]?.[0];
  return `signed by ${c.issuer?.CN ?? "nobody named"}${at ? ` (${at})` : ""}, for ${c.subjectaltname ?? "no address"}`.slice(0, 400);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * What each council's robots.txt says of the addresses we read there: its records (the data service, or the page a CMIS
 * site or the Vale starts from), and its documents, by the newest one held. Asks for the robots.txt alone.
 */
async function whatRobotsClose(ctx: JobContext, only: string[]): Promise<void> {
  const councils = RECORD_COUNCILS.filter((c) => (only.length ? only.includes(c.id) : !saidNo(c.id)));
  const newest = new Map(
    (await ctx.db.execute<{ id: string; url: string }>(sql`
      select c.id, d.url from unnest(${sql.param(councils.map((c) => c.id))}::text[]) as c(id)
      cross join lateral (select url from documents where council_id = c.id order by meeting_id desc limit 1) d`)).map((r) => [r.id, r.url]),
  );
  const tally = new Map<string, string[]>();
  await mapLimit(councils, 16, async (c) => {
    const records = c.moderngovBase ? webServiceUrl(c.moderngovBase, "GetMeeting", { lMeetingId: 1 }) : c.system === "cmis" ? `${c.recordsUrl}/Committees.aspx` : c.recordsUrl;
    for (const [kind, address] of Object.entries({ records, documents: newest.get(c.id) })) {
      if (!address) continue;
      const u = new URL(address);
      const rules = await robotsFor(u.origin);
      const says = `${kind}: ${rules.unknown ? "robots.txt could not be read" : rules.allows(`${u.pathname}${u.search}`) ? "open" : "closed"}`;
      tally.set(says, [...(tally.get(says) ?? []), c.id]);
      if (rules.crawlDelay === null) continue;
      const wait = `${kind}: asks for ${rules.crawlDelay} seconds between pages`;
      tally.set(wait, [...(tally.get(wait) ?? []), c.id]);
    }
  });
  for (const [says, ids] of [...tally].sort()) ctx.log(`TOTAL ${says}: ${ids.length}${says.endsWith("open") ? "" : ` (${ids.sort().join(", ")})`}`);
}

export const refusalReportJob: Job = {
  name: "refusal-report",
  description: "Read-only: whether each council site says no to us, is faulty, or sends no answer, with the evidence",
  async run(ctx) {
    const known = (platforms as unknown as { councils: Record<string, { platform: string; base: string | null } | undefined> }).councils;
    // The addresses the jobs read. One council's (King's Lynn and West Norfolk) carries it in a query string.
    const addresses = new Map<string, string>();
    const feed = (base: string) => webServiceUrl(base, "GetCommittees");
    for (const [id, p] of Object.entries(known)) if (p?.base && (p.platform === "moderngov" || p.platform === "other")) addresses.set(id, feed(p.base));
    for (const c of ACTIVE_COUNCILS) if (c.moderngovBase) addresses.set(c.id, feed(c.moderngovBase));
    for (const [id, s] of Object.entries(RECORDS_SITES)) {
      if (s.system === "other") addresses.delete(id);
      else addresses.set(id, s.system === "moderngov" ? feed(s.url) : listPage(s));
    }
    const only = (argString(ctx.args, "council") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (ctx.args.robots === true) return whatRobotsClose(ctx, only);
    // One that said no is asked again only when somebody names it, as when it has written to give us access.
    const asked = [...addresses].filter(([id, url]) => !toldNo(url) && (only.length ? only.includes(id) : !saidNo(id)));
    const tally = new Map<SiteAnswer, string[]>();
    await mapLimit(asked, 16, async ([id, recordsUrl]) => {
      const { origin, host, pathname, search } = new URL(recordsUrl);
      const path = `${pathname}${search}`;
      let robots = await ask(`${origin}/robots.txt`);
      let records: Asked | null = null;
      let tries = 0;
      let answer: SiteAnswer = "no-answer";
      for (; tries < TRIES; tries++) {
        if (tries) await sleep(WAIT_MS);
        if (tries && robots.status === null) robots = await ask(`${origin}/robots.txt`);
        const rules = rulesFromReply(robots.status !== null && robots.status < 300 ? { ok: true, text: robots.body } : { ok: false, status: robots.status });
        if (rules.unknown) {
          answer = readAnswer(true, robots);
        } else if (!rules.allows(path)) {
          answer = "robots";
        } else {
          await sleep(1000);
          records = await ask(recordsUrl);
          answer = readAnswer(true, records);
        }
        if (answer !== "no-answer" && answer !== "faulty") break;
      }
      tally.set(answer, [...(tally.get(answer) ?? []), id]);
      if (answer === "open" && !only.length) return;
      const far = answer === "no-answer" || answer === "faulty" ? ` | ${await reach(host)}` : "";
      ctx.log(
        `${answer} | ${id} | ${host} | robots.txt ${robots.note} | records ${records ? `${records.note}, ${records.ms} ms` : "not asked for"} | tries ${Math.min(tries + 1, TRIES)}${far}`,
      );
    });
    for (const [answer, ids] of tally) ctx.log(`TOTAL ${answer}: ${ids.length}${answer === "open" ? "" : ` (${ids.sort().join(", ")})`}`);
  },
};
