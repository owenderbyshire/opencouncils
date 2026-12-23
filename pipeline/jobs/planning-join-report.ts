/**
 * Read-only report on how well planning applications join to the committees that decide them, for the English councils
 * whose own registers are read (pipeline/jobs/arcus.ts). Every query runs in a read-only transaction, so nothing can
 * be changed. With --lookup it also asks each register, where robots.txt allows, for the applications named on agendas
 * that we don't hold (one small request a council), and stores nothing. The report is in the run log, which is public:
 * house numbers and postcodes are taken out of it, and no minute is quoted.
 *
 *   pnpm pipeline planning-join-report [--council manchester] [--from 2026-06-15] [--lookup]
 */
import { sql } from "drizzle-orm";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { refKey, refsIn } from "../lib/planning-refs";
import { argString } from "../lib/util";
import { ARCUS_FIELDS, ARCUS_OBJECT, auraContext } from "../sources/arcus";
import { ARCUS_AUTHORITIES, arcusPermission, aura, query, type ArcusAuthority } from "./arcus";

type App = {
  reference: string;
  address: string | null;
  description: string | null;
  start: string | null;
  decided: string | null;
  decision: string | null;
  level: string | null;
  ward: string | null;
};
type Item = { id: number; meeting: number; date: string; kind: string; committee: string; title: string; agenda: string | null; minutes: string | null; docs: string | null; members: number; decisions: number };
type Pair = { item: Item; app: App; from: "held" | "register" };

/** Committees that decide applications. Some councils call theirs development control, which committeeKind files under "other". */
const DECIDES = "planning|development (control|management)";
const COMMITTEE_LEVEL = /committee|panel/i;
const mask = (s: string | null, n: number) =>
  (s ?? "").replace(/\s+/g, " ").replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "").replace(/(?<![/\-\d])\b\d{1,3}[a-z]?\b(?![/\-]\d)/gi, "#").slice(0, n);
const postcode = (s: string | null) => /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i.exec(s ?? "")?.slice(1).join("").toUpperCase() ?? null;
const STOP = new Set(["LAND", "ROAD", "STREET", "LANE", "THE", "AND", "FORMER", "AVENUE", "CLOSE", "SITE", "NORTH", "SOUTH", "EAST", "WEST", "ADJACENT", "WARD", "KENT", "MANCHESTER", "SALFORD", "READING", "ASHFORD"]);
const words = (s: string | null) => new Set((s ?? "").toUpperCase().match(/[A-Z]{3,}|\b\d{1,4}\b/g)?.filter((w) => !STOP.has(w)) ?? []);
/** A ward's name without the ways councils vary it: "Abbey Ward", "St. John's", "Clayton & Openshaw". */
const wardKey = (s: string) => s.toLowerCase().replace(/\s+ward$/, "").replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
const outcome = (s: string | null) => [...new Set((s ?? "").toLowerCase().match(/\b(approve[d]?|grant(?:ed)?|permitted|refuse[d]?|defer(?:red)?|minded to|withdrawn)\b/g) ?? [])].join("/") || "none";

async function lookUp(a: ArcusAuthority, refs: string[], problems: string[]): Promise<App[] | null> {
  if (!refs.length) return [];
  if ((await arcusPermission(a)) !== "allowed") return null;
  const page = await fetchText(`${a.site}${a.page}`, { fresh: true });
  const ctx = page.ok ? auraContext(page.text) : null;
  if (!ctx) return null;
  const info = await aura(a, ctx, [{ descriptor: "aura://RecordUiController/ACTION$getObjectInfo", params: { objectApiName: ARCUS_OBJECT } }]);
  if (typeof info === "string" || info.actions?.[0]?.state !== "SUCCESS") return null;
  const open = new Set(Object.keys((info.actions[0].returnValue as { fields?: Record<string, unknown> }).fields ?? {}));
  const names = [...new Set(refs.flatMap((r) => [r, r.replace(/\//g, "-")]))].map((r) => JSON.stringify(r)).join(", ");
  const found = await query(a, ctx, ARCUS_FIELDS.filter((f) => open.has(f)), `{ Name: { in: [${names}] } }`, problems);
  return found.map((r) => ({ reference: r.reference, address: r.address, description: r.proposal, start: r.valid ?? r.received, decided: r.decided, decision: r.decision, level: r.level, ward: r.ward }));
}

export const planningJoinReportJob: Job = {
  name: "planning-join-report",
  description: "Read-only: how well planning applications join to committee items, minutes and wards",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const from = argString(ctx.args, "from") ?? "2026-06-15";
    for (const a of ARCUS_AUTHORITIES.filter((x) => x.country === "england" && (!only || x.id === only))) {
      const id = a.id;
      const { apps, items, wards, sittings } = await ctx.db.transaction(
        async (tx) => ({
          apps: [...(await tx.execute<App>(sql`
            select reference, address, description, start_date::text as start, decided_date::text as decided, decision, decided_by as level, ward
            from planning_applications where authority = ${id} and reference is not null`))],
          items: [...(await tx.execute<Item>(sql`
            select i.id, i.meeting_id as meeting, m.date::text as date, c.kind, c.name_en as committee, i.title, left(i.agenda_text, 6000) as agenda, i.minutes,
              (select string_agg(d.title, ' | ') from documents d where d.council_id = i.council_id and d.agenda_item_id = i.id) as docs,
              (select count(*)::int from committee_members cm where cm.council_id = c.council_id and cm.committee_id = c.id) as members,
              (select count(*)::int from decisions d where d.council_id = i.council_id and d.agenda_item_id = i.id) as decisions
            from agenda_items i join meetings m on m.council_id = i.council_id and m.id = i.meeting_id
            join committees c on c.council_id = m.council_id and c.id = m.committee_id
            where i.council_id = ${id} and m.date >= ${from} and not m.cancelled and not i.is_restricted`))],
          wards: [...(await tx.execute<{ name: string; n: number }>(sql`
            select w.name_en as name, (select count(*)::int from councillors p where p.council_id = w.council_id and p.ward_slug = w.slug and p.current) as n
            from wards w where w.council_id = ${id}`))],
          sittings: [...(await tx.execute<{ date: string; items: number; minuted: boolean }>(sql`
            select m.date::text as date, (select count(*)::int from agenda_items i where i.council_id = m.council_id and i.meeting_id = m.id) as items, m.minutes_published as minuted
            from meetings m join committees c on c.council_id = m.council_id and c.id = m.committee_id
            where m.council_id = ${id} and m.date >= ${from} and m.date <= current_date and not m.cancelled and c.name_en ~* ${DECIDES} order by 1`))],
        }),
        { accessMode: "read only" },
      );
      if (!apps.length) continue;
      const held = new Map<string, App>();
      for (const x of apps) held.set(refKey(x.reference) ?? x.reference, x);

      // An application's own item names it in the title. Lists, late papers and site visits name it elsewhere.
      const deciding = items.filter((i) => new RegExp(DECIDES, "i").test(i.committee));
      const inTitle = deciding.map((i) => ({ item: i, refs: refsIn(i.title) })).filter((x) => x.refs.length);
      const elsewhere = deciding.map((i) => ({ item: i, refs: refsIn(`${i.agenda ?? ""} ; ${i.docs ?? ""}`) })).filter((x) => x.refs.length && !refsIn(x.item.title).length);
      const committees = new Map<string, number>();
      for (const x of inTitle) committees.set(`${x.item.committee} (${x.item.kind})`, (committees.get(`${x.item.committee} (${x.item.kind})`) ?? 0) + 1);
      const missing = [...new Set(inTitle.flatMap((x) => x.refs).filter((r) => !held.has(refKey(r) ?? "")))];
      const problems: string[] = [];
      const looked = ctx.args.lookup === true ? await lookUp(a, missing, problems) : [];
      const register = new Map((looked ?? []).map((x) => [refKey(x.reference) ?? x.reference, x]));
      for (const p of problems) ctx.warn(p);

      const pairs: Pair[] = [];
      const months = new Map<string, [number, number, number]>();
      let itemsHeld = 0;
      let itemsEither = 0;
      for (const { item, refs } of inTitle) {
        const mine = refs.flatMap((r): Pair[] => {
          const k = refKey(r) ?? "";
          const h = held.get(k);
          const g = register.get(k);
          return h ? [{ item, app: h, from: "held" }] : g ? [{ item, app: g, from: "register" }] : [];
        });
        pairs.push(...mine);
        const m = months.get(item.date.slice(0, 7)) ?? [0, 0, 0];
        m[0]++;
        if (mine.some((p) => p.from === "held")) {
          itemsHeld++;
          m[1]++;
        }
        if (mine.length) {
          itemsEither++;
          m[2]++;
        }
        months.set(item.date.slice(0, 7), m);
      }
      const elseHeld = elsewhere.filter((x) => x.refs.some((r) => held.has(refKey(r) ?? "")));
      const wardN = new Map(wards.map((w) => [wardKey(w.name), w.n]));
      const wardOk = (w: string | null) => !!w && w.split(";").every((p) => (wardN.get(wardKey(p)) ?? 0) > 0);
      const lost = new Map<string, number>();
      for (const x of apps) if (!wardOk(x.ward)) lost.set(x.ward ?? "(none)", (lost.get(x.ward ?? "(none)") ?? 0) + 1);

      ctx.log(`${id}: RESULT ${JSON.stringify({ applications: apps.length, itemsNamingOne: inTitle.length, itemsHeld, itemsEither, references: new Set(inTitle.flatMap((x) => x.refs)).size, missing: missing.length, onRegister: looked === null ? "not asked" : register.size, elsewhere: elsewhere.length, elseHeld: elseHeld.length })}`);
      ctx.log(`${id}: MONTHS [items, held, held or on register] ${JSON.stringify(Object.fromEntries([...months].sort()))} | ${[...committees].map(([k, v]) => `${k}: ${v}`).join("; ")}`);
      ctx.log(`${id}: MEETINGS ${sittings.length}, with an agenda held ${sittings.filter((x) => x.items).length}, minuted ${sittings.filter((x) => x.minuted).length}: ${sittings.map((x) => `${x.date} ${x.items}`).join(", ")}`);
      ctx.log(`${id}: ELSEWHERE ${elsewhere.map((x) => `${x.item.date} "${mask(x.item.title, 60)}" ${x.refs.slice(0, 3).join(" ")}`).join("; ")}`);
      ctx.log(`${id}: UNIQUE ${new Set(pairs.map((p) => p.app.reference)).size} applications joined, ${new Set(pairs.filter((p) => p.from === "held").map((p) => p.app.reference)).size} held`);
      ctx.log(`${id}: LONG ${items.filter((i) => i.id === 19845).map((i) => mask(i.title, 900)).join("")}`);
      ctx.log(`${id}: NOT FOUND ${missing.filter((r) => !register.has(refKey(r) ?? "")).join(", ")}`);
      const past = pairs.filter((p) => p.item.date < "2026-12-15");
      ctx.log(`${id}: JOINED ${JSON.stringify({ pairs: pairs.length, ward: pairs.filter((p) => wardOk(p.app.ward)).length, members: pairs.filter((p) => p.item.members > 0).length, past: past.length, minuted: past.filter((p) => p.item.minutes).length, minuteOutcome: past.filter((p) => p.item.minutes && outcome(p.item.minutes) !== "none").length, decisionRecord: past.filter((p) => p.item.decisions).length })}`);
      ctx.log(`${id}: WARDS ${apps.filter((x) => wardOk(x.ward)).length} of ${apps.length} reach a current councillor; not: ${[...lost].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => `${k}: ${v}`).join("; ")}`);
      // The other way round: applications the register says a committee decided, and whether an item names them anywhere.
      const named = new Set(items.flatMap((i) => refsIn(`${i.title} ; ${i.agenda ?? ""} ; ${i.docs ?? ""} ; ${i.minutes ?? ""}`)).map((r) => refKey(r)));
      const byCommittee = apps.filter((x) => COMMITTEE_LEVEL.test(x.level ?? ""));
      ctx.log(`${id}: REGISTER SAYS COMMITTEE ${byCommittee.length}, named in papers held ${byCommittee.filter((x) => named.has(refKey(x.reference))).length}; not: ${byCommittee.filter((x) => !named.has(refKey(x.reference))).slice(0, 12).map((x) => `${x.reference} ${x.start}/${x.decided ?? "undecided"}`).join(", ")}`);
      for (const { item, app, from: src } of pairs) {
        const x = words(item.title);
        const shared = [...words(app.address)].filter((w) => x.has(w)).filter((w) => !/^\d+$/.test(w));
        const numbers = [...words(app.address)].filter((w) => /^\d+$/.test(w));
        const p1 = postcode(item.title);
        const p2 = postcode(app.address);
        ctx.log(`${id}: PAIR ${src} ${app.reference} | item ${item.id} ${item.date} "${mask(item.title, 150)}" | register "${mask(app.address, 110)}" "${mask(app.description, 90)}" ${app.start} level ${app.level} decision ${app.decision} ${app.decided} | shared words ${shared.length}, numbers ${numbers.length ? numbers.filter((w) => x.has(w)).length + "/" + numbers.length : "-"}, postcode ${p1 && p2 ? (p1 === p2 ? "same" : "DIFFERENT") : "-"}, minutes: ${item.minutes ? outcome(item.minutes) : "no minutes"}`);
      }
    }
  },
};
