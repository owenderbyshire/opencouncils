/**
 * Why applications were refused, from each decision notice the council publishes on its planning register. For every
 * refusal held, asks the register for the application's documents as its public page does, reads the decision notice
 * and keeps the reasons. The notice itself and the applicant's details on it are not kept. A reason can name a
 * neighbouring address in the council's own words, so mask house numbers before showing one. Only registers whose
 * robots.txt allows both the list and the download are read.
 *
 *   pnpm pipeline planning-reasons --council ashford [--limit 20] [--again] [--dry]
 */
import { sql } from "drizzle-orm";
import { fetchBytes, fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { pdfText } from "../lib/pdf";
import { permission } from "../lib/robots";
import { argString } from "../lib/util";
import { auraContext } from "../sources/arcus";
import { policiesIn, reasonKinds, refusalReasons, withoutPageHeads } from "../sources/decision-notice";
import { ARCUS_AUTHORITIES, arcusPermission, aura } from "./arcus";

type PublicFile = { Id: string; Title?: string; FileExtension?: string; arcshared__Category__c?: string };
/** Kept in pipeline_state under planning-reasons:<council>. `reasons` is empty where the notice gave none we could read. */
export type HeldReasons = Record<string, { reasons: string[]; local: string[]; national: string[]; kinds: string[]; notice: string | null; readAt: string }>;

/** Run logs are public: no house numbers or postcodes. */
const mask = (t: string) => t.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g, "#").replace(/\b\d{1,3}[a-zA-Z]?(?=,? [A-Z][a-z])/g, "#");
const isNotice = (f: PublicFile) => /decision/i.test(`${f.Title} ${f.arcshared__Category__c}`) && (/notice|decision letter|refus/i.test(`${f.Title} ${f.arcshared__Category__c}`) || /^(dm )?decision\b/i.test(f.Title ?? "")) && !/draft|appeal|previous/i.test(f.Title ?? "") && /^pdf$/i.test(f.FileExtension ?? "");

export const planningReasonsJob: Job = {
  name: "planning-reasons",
  description: "Reasons for refusal, from the decision notices on councils' planning registers",
  async run(ctx) {
    const limit = Number(argString(ctx.args, "limit") ?? 400);
    const dry = ctx.args.dry === true;
    const problems: string[] = [];
    // Each council is its own site, so they are read side by side, one request at a time each.
    await Promise.all(
      (argString(ctx.args, "council") ?? "").split(",").filter(Boolean).map(async (id) => {
        const a = ARCUS_AUTHORITIES.find((x) => x.id === id);
        if (!a) return void problems.push(`${id}: no register`);
        const download = (file: string) => `${a.site}/sfc/servlet.shepherd/version/download/${file}`;
        if ((await arcusPermission(a)) !== "allowed" || (await permission(download("0"))) !== "allowed") return ctx.log(`${id}: left alone, its robots.txt doesn't allow it`);
        const page = await fetchText(`${a.site}${a.page}`, { fresh: true });
        const actx = page.ok ? auraContext(page.text) : null;
        if (!actx) return void problems.push(`${id}: couldn't open the register`);
        const key = `planning-reasons:${id}`;
        const held = (await ctx.getState<HeldReasons>(key)) ?? {};
        // Reasons read before page heads were taken out.
        let tidied = 0;
        for (const [reference, h] of Object.entries(held)) {
          const reasons = h.reasons.map((x) => withoutPageHeads(x, reference));
          if (reasons.join() !== h.reasons.join()) tidied++;
          h.reasons = reasons;
        }
        const refused = await ctx.db.execute<{ reference: string; url: string }>(sql`
          select reference, url from planning_applications
          where authority = ${id} and reference is not null and url like ${`${a.site}%`} and decision ~* '(refus|not lawful)' order by decided_date desc nulls last`);
        const todo = refused.filter((r) => ctx.args.again === true || !held[r.reference]?.reasons.length).slice(0, limit);
        const n = { refused: refused.length, read: 0, noNotice: 0, unread: 0 };
        let failures = 0;
        for (const r of todo) {
          if (failures >= 3) {
            problems.push(`${id}: stopped after three failures in a row`);
            break;
          }
          const reply = await aura(a, actx, [{ descriptor: "aura://ApexActionController/ACTION$execute", params: { namespace: "arcuscommunity", classname: "PR_FilesListCont", method: "getFiles", params: { recordId: r.url.split("/").pop(), registerName: null }, cacheable: true, isContinuation: false } }]);
          const act = typeof reply === "string" ? null : reply.actions?.[0];
          if (act?.state !== "SUCCESS") {
            failures++;
            ctx.log(`${id}: ${r.reference}: ${typeof reply === "string" ? reply : "the list of documents didn't open"}`);
            continue;
          }
          const files = ((act.returnValue as { returnValue?: PublicFile[] }).returnValue ?? []).filter(Boolean);
          const notice = files.find(isNotice);
          if (!notice) {
            n.noNotice++;
            if (dry) ctx.log(`${id}: NONE ${r.reference} of ${files.length} files; kinds ${[...new Set(files.map((f) => f.arcshared__Category__c ?? "-"))].join(", ")}; titles: ${files.map((f) => f.Title ?? "").filter((t) => /decision|refus|notice/i.test(t)).map((t) => mask(t).replace(/\d/g, "#").slice(0, 60)).join(" / ")}`);
            continue;
          }
          const got = await fetchBytes(download(notice.Id));
          if (!got.ok) {
            failures++;
            ctx.log(`${id}: ${r.reference}: ${got.error}`);
            continue;
          }
          failures = 0;
          const text = await pdfText(got.bytes, { layout: false }).catch(() => "");
          const reasons = refusalReasons(text).map((x) => withoutPageHeads(x, r.reference));
          if (reasons.length) n.read++;
          else n.unread++;
          if (dry) ctx.log(`${id}: REASONS ${r.reference} ${reasons.length} | ${mask(reasons.join(" || ")).slice(0, 1500) || `no reasons found in ${text.length} characters; lines: ${mask(text.split("\n").filter((l) => /reason|refus/i.test(l)).join(" / ")).slice(0, 500)}`} | ${JSON.stringify(policiesIn(reasons.join(" ")))} ${!reasons.length ? `after: ${mask((text.split(/reason\(?s?\)?/i)[1] ?? "").replace(/\s*\n\s*/g, " / ")).slice(0, 450)}` : ""} ${reasonKinds(reasons.join(" ")).join(" ")}`);
          held[r.reference] = { reasons, ...policiesIn(reasons.join(" ")), kinds: reasonKinds(reasons.join(" ")), notice: download(notice.Id), readAt: new Date().toISOString() };
        }
        if (!dry && (todo.length || tidied)) {
          await ctx.setState(key, held);
          ctx.touched.add("planning"); // the planning guide shows them
        }
        ctx.log(`${id}: ${JSON.stringify({ ...n, tidied })}`);
        ctx.count(`${id} refusals with reasons`, Object.values(held).filter((h) => h.reasons.length).length);
      }),
    );
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
