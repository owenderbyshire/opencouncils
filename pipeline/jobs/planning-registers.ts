/**
 * Which councils' planning registers may be read. Takes each council's planning register address from GOV.UK's own list
 * of council links (Open Government Licence), works out which system runs it, and checks its robots.txt and whether it
 * answers us. A register that is closed, or answers with a bot check, is left alone. Keeps the answer in pipeline_state
 * under `planning-registers`.
 *
 *   pnpm pipeline planning-registers [--council leeds] [--dry]
 */
import { parse } from "node-html-parser";
import { parseCsv } from "../sources/statswales";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { missingCertificates } from "../lib/missing-certificates";
import { USER_AGENT } from "../lib/request";
import { permission } from "../lib/robots";
import { argString } from "../lib/util";
import { pagesToRead, registerKind, registerLinks, type RegisterKind } from "../sources/planning-registers";

const LINKS = "https://local-links-manager.publishing.service.gov.uk/data/links_to_services_provided_by_local_authorities.csv";

export interface RegisterCheck {
  name: string;
  gss: string;
  /** The address GOV.UK sends people to. */
  from: string;
  kind: RegisterKind | null;
  url: string | null;
  /** "allowed", "closed" by robots.txt, "unknown" when that couldn't be read, or why it didn't answer. */
  access: string;
}

const BOT_CHECK = /cf-challenge|just a moment|checking your browser|_incapsula_|awswaf|azwaf|not a robot|human verification|access denied|request unsuccessful/i;

async function check(from: string): Promise<Pick<RegisterCheck, "kind" | "url" | "access">> {
  let url = from;
  let kind = registerKind(url);
  // Otherwise look for the register's link on the council's page, and one page further on.
  for (let hop = 0; !kind && hop < 2; hop++) {
    const may = await permission(url).catch(() => "unknown");
    if (may !== "allowed") return { kind, url, access: `council page ${may}` };
    const page = await fetchText(url, { retries: 1, timeoutMs: 30_000, fresh: true });
    if (!page.ok) return { kind, url, access: `council page: ${page.error.slice(0, 80)}` };
    if (registerKind(page.url)) {
      url = page.url;
      kind = registerKind(url);
      break;
    }
    const { register, next } = registerLinks(parse(page.text), page.url);
    if (!register && !next) return { kind, url: page.url, access: "no register link found" };
    url = register ?? next!;
    kind = registerKind(url);
  }
  if (!kind) return { kind, url, access: "system not known" };
  for (const p of pagesToRead(kind, url)) {
    const may = await permission(p).catch(() => "unknown" as const);
    if (may !== "allowed") return { kind, url, access: may };
  }
  const page = await fetchText(pagesToRead(kind, url)[0], { retries: 1, timeoutMs: 30_000, fresh: true });
  if (!page.ok) return { kind, url, access: page.error.slice(0, 80) };
  if (page.text.length < 20_000 && BOT_CHECK.test(page.text)) return { kind, url, access: "bot check" };
  return { kind, url, access: "allowed" };
}

export const planningRegistersJob: Job = {
  name: "planning-registers",
  description: "Which councils' planning registers may be read, and what runs them",
  async run(ctx) {
    if ((await permission(LINKS)) !== "allowed") throw new Error("GOV.UK's list of council links is closed to us");
    const csv = await fetchText(LINKS, { timeoutMs: 120_000 });
    if (!csv.ok) throw new Error(`GOV.UK's list of council links: ${csv.error}`);
    const [head, ...rows] = parseCsv(csv.text);
    const col = (name: string) => head.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
    const c = { name: col("Authority Name"), gss: col("GSS"), what: col("Description"), url: col("URL") };
    if (Object.values(c).some((i) => i < 0)) throw new Error(`GOV.UK's list has changed its columns: ${head.join(", ")}`);
    const wanted = rows.filter((r) => /^planning decision notices/i.test(r[c.what] ?? "") && /^https?:/.test(r[c.url] ?? ""));
    const only = argString(ctx.args, "council");
    const incomplete = argString(ctx.args, "certificates");
    if (incomplete) {
      const found = new Map<string, string>();
      await Promise.all(
        incomplete.split(",").map((host) =>
          missingCertificates(host).then(
            (chain) => {
              for (const c of chain) found.set(c.fingerprint256, `# ${c.subject.replace(/\n/g, ", ")}, until ${c.validTo}\n${c.toString().trim()}`);
              ctx.log(`CHAIN ${host} ${chain.length}`);
            },
            (e: Error) => ctx.log(`CHAIN ${host} failed: ${e.message}`),
          ),
        ),
      );
      for (const pem of found.values()) for (const line of pem.split("\n")) ctx.log(`PEM ${line}`);
      return;
    }
    const sites = argString(ctx.args, "robots");
    if (sites) {
      // Why a site's robots.txt couldn't be read: one patient request each.
      await Promise.all(
        sites.split(",").map(async (host) => {
          const said = await fetch(`https://${host}/robots.txt`, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(60_000) })
            .then(async (r) => `${r.status} ${(await r.text()).replace(/\s+/g, " ").slice(0, 200)}`)
            .catch((e: Error & { cause?: { code?: string; message?: string } }) => `${e.name} ${e.cause?.code ?? ""} ${e.cause?.message ?? e.message}`.slice(0, 200));
          ctx.log(`ROBOTS ${host} | ${said}`);
        }),
      );
      return;
    }
    const out: Record<string, RegisterCheck> = {};
    const queue = wanted.filter((r) => !only || r[c.name].toLowerCase().includes(only));
    await Promise.all(
      Array.from({ length: 25 }, async () => {
        for (let r = queue.shift(); r; r = queue.shift()) {
          const got = await check(r[c.url]).catch((e: Error) => ({ kind: null, url: r![c.url], access: `failed: ${e.message.slice(0, 80)}` }));
          out[r[c.gss]] = { name: r[c.name], gss: r[c.gss], from: r[c.url], ...got };
          ctx.log(`REG ${r[c.gss]}|${r[c.name]}|${got.kind ?? "-"}|${got.access}|${got.url ?? ""}`);
        }
      }),
    );
    for (const o of Object.values(out)) ctx.count(`${o.kind ?? "none"}: ${o.access === "allowed" ? "may be read" : "not read"}`);
    if (ctx.args.dry !== true && !only) await ctx.setState("planning-registers", { at: new Date().toISOString(), registers: Object.values(out) });
  },
};
