/**
 * Read-only report on how council sites answer us: a clear no, a fault, or no answer (pipeline/lib/refusal.ts). It
 * asks directly, under our own name and never through the relay: robots.txt first, then one small records request if
 * robots.txt allows it. Where nothing comes back it waits and tries twice more, and says how far the connection got.
 * Nothing is stored; the report is in the run log.
 *
 *   pnpm pipeline refusal-report                               # every council whose records we read, or know the address of
 *   pnpm pipeline refusal-report --council blackpool,torbay    # those councils only
 */
import { lookup } from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import platforms from "../../data/curated/platforms.json";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { PIPELINE_RELAY_HOSTS } from "../../src/lib/relay-hosts";
import { USER_AGENT } from "../lib/http";
import type { Job } from "../lib/job";
import { readAnswer, type SiteAnswer } from "../lib/refusal";
import { rulesFromReply } from "../lib/robots";
import { argString, mapLimit } from "../lib/util";

/** The records request every ModernGov job starts from. */
const RECORDS = "/mgWebService.asmx/GetCommittees";
const TRIES = 3;
const WAIT_MS = 15_000;

interface Asked {
  status: number | null;
  body: string;
  code?: string;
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
    return { status: null, body: "", code, note: code, ms: Date.now() - started };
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
    s.on("secureConnect", () => end(s.authorized ? "certificate good" : `certificate: ${String(s.authorizationError)}`))
      .on("timeout", () => end("secure handshake timed out"))
      .on("error", (e) => end(`secure handshake failed (${(e as { code?: string }).code ?? "unknown"})`));
  });
  return `address found, connected, ${secure}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const refusalReportJob: Job = {
  name: "refusal-report",
  description: "Read-only: whether each council site says no to us, is faulty, or sends no answer, with the evidence",
  async run(ctx) {
    const known = (platforms as unknown as { councils: Record<string, { platform: string; base: string | null } | undefined> }).councils;
    const bases = new Map<string, string>();
    for (const [id, p] of Object.entries(known)) if (p?.base && (p.platform === "moderngov" || p.platform === "other")) bases.set(id, p.base);
    for (const c of ACTIVE_COUNCILS) if (c.moderngovBase) bases.set(c.id, c.moderngovBase);
    const only = (argString(ctx.args, "council") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    const asked = [...bases].filter(([id]) => !only.length || only.includes(id));
    const tally = new Map<SiteAnswer, string[]>();
    await mapLimit(asked, 16, async ([id, base]) => {
      const { origin, host, pathname } = new URL(base);
      const path = `${pathname.replace(/\/$/, "")}${RECORDS}`;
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
          records = await ask(`${origin}${path}`);
          answer = readAnswer(true, records);
        }
        if (answer !== "no-answer" && answer !== "faulty") break;
      }
      tally.set(answer, [...(tally.get(answer) ?? []), id]);
      if (answer === "open" && !only.length && !PIPELINE_RELAY_HOSTS.has(host)) return;
      const far = answer === "no-answer" || answer === "faulty" ? ` | ${await reach(host)}` : "";
      ctx.log(
        `${answer} | ${id} | ${host}${PIPELINE_RELAY_HOSTS.has(host) ? " (relayed now)" : ""} | robots.txt ${robots.note} | records ${records ? `${records.note}, ${records.ms} ms` : "not asked for"} | tries ${Math.min(tries + 1, TRIES)}${far}`,
      );
    });
    for (const [answer, ids] of tally) ctx.log(`TOTAL ${answer}: ${ids.length}${answer === "open" ? "" : ` (${ids.sort().join(", ")})`}`);
  },
};
