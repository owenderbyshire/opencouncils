/**
 * Read-only report on how council sites answer us: a clear no, a fault, or no answer (pipeline/lib/refusal.ts). It
 * asks directly, under our own name: robots.txt first, then one small records request if
 * robots.txt allows it. Where nothing comes back it waits and tries twice more, and says how far the connection got.
 * Nothing is stored; the report is in the run log.
 *
 *   pnpm pipeline refusal-report                               # every council whose records we read, or know the address of
 *   pnpm pipeline refusal-report --council blackpool,torbay    # those councils only
 */
import { X509Certificate } from "node:crypto";
import { lookup } from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";
import platforms from "../../data/curated/platforms.json";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { webServiceUrl } from "../../src/lib/official-urls";
import { USER_AGENT } from "../lib/http";
import type { Job } from "../lib/job";
import { readAnswer, type SiteAnswer } from "../lib/refusal";
import { rulesFromReply } from "../lib/robots";
import { argString, mapLimit } from "../lib/util";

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

/**
 * The signer's own certificate, for a site that leaves it out, ready to paste into data/curated/intermediates.pem. Only
 * one that a root this machine already trusts has signed is given, so using it never trusts anyone new.
 */
async function missingSigner(host: string): Promise<string | null> {
  const at = await new Promise<string | null>((resolve) => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 20_000 });
    const end = (r: string | null) => (s.destroy(), resolve(r));
    s.on("secureConnect", () => end((s.getPeerCertificate().infoAccess as Record<string, string[]> | undefined)?.["CA Issuers - URI"]?.[0] ?? null))
      .on("timeout", () => end(null))
      .on("error", () => end(null));
  });
  if (!at) return null;
  const res = await fetch(at, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!res?.ok) return null;
  try {
    const cert = new X509Certificate(Buffer.from(await res.arrayBuffer()));
    return tls.rootCertificates.some((pem) => ((root) => cert.checkIssued(root) && cert.verify(root.publicKey))(new X509Certificate(pem))) ? `${cert.subject.replace(/\n/g, ", ")}\n${cert.toString()}` : null;
  } catch {
    return null;
  }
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
    const unsigned: string[] = [];
    await mapLimit(asked, 16, async ([id, base]) => {
      // The same address the jobs read: one council's (King's Lynn and West Norfolk) carries it in a query string.
      const recordsUrl = webServiceUrl(base, "GetCommittees");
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
      if ((records ?? robots).code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") unsigned.push(host);
      tally.set(answer, [...(tally.get(answer) ?? []), id]);
      if (answer === "open" && !only.length) return;
      const far = answer === "no-answer" || answer === "faulty" ? ` | ${await reach(host)}` : "";
      ctx.log(
        `${answer} | ${id} | ${host} | robots.txt ${robots.note} | records ${records ? `${records.note}, ${records.ms} ms` : "not asked for"} | tries ${Math.min(tries + 1, TRIES)}${far}`,
      );
    });
    for (const host of unsigned) {
      const pem = await missingSigner(host);
      if (pem) ctx.log(`${host} leaves out its certificate's signer: ${pem}`);
    }
    for (const [answer, ids] of tally) ctx.log(`TOTAL ${answer}: ${ids.length}${answer === "open" ? "" : ` (${ids.sort().join(", ")})`}`);
  },
};
