"use client";

import { useState } from "react";
import { Section } from "@/components/page-header";
import { formatDate, formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { fill } from "@/lib/fill";
import type { Shown as Decision, ShownRefusal } from "@/lib/planning-guide";
import type { PlaceWords } from "@/lib/planning-places";
import { Bars, reasonBars } from "./parts";
import { wordsFor, type Shown } from "./shown";

const t = planningFiguresMessages.en;
const n = (x: number) => formatNumber("en", x);
const day = (iso: string) => formatDate("en", iso);
const RULE = "border-t border-rule";
const NOTE = "mt-6 measure-66 text-small text-ink-2";

/** How many refusals a search shows to begin with, and how many more at a time. */
const FIRST = 6;
const MORE = 10;

/** How often each thing comes up in a list, the most common first. */
function tally<T extends string>(lists: T[][]): [T, number][] {
  const counts = new Map<T, number>();
  for (const list of lists) for (const x of new Set(list)) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/** How many reasons could be read, of those the council gave. */
const readOf = ({ refused, read }: { refused: number; read: number }) => (read < refused ? fill(t.homeWhy.read, { n: n(read) }) : refused === 1 ? t.homeWhy.readIt : t.homeWhy.readAll);

/** Why the council refuses home projects, and what to do about each reason. */
export function HomeWhy({ decisions: d, words }: Shown) {
  if (!d?.why) return null;
  const x = t.homeWhy;
  const { refused, read, kinds } = d.homes;
  const says = [fill(refused === 1 ? x.refusedOne : x.refused, { n: n(refused) }), ...(!refused ? [] : !read ? [fill(refused === 1 ? x.unreadOne : x.unread, words)] : [readOf(d.homes), fill(x.addUp, { n: n(read) }), ...(read < 20 ? [x.small] : [])])];
  const tips = Object.fromEntries(kinds.map(([kind]) => [kind, fill(x.tips[kind] ?? "", words)]));
  return (
    <Section title={fill(x.title, words)} className={RULE}>
      <p className="mb-6 measure-66">{says.join(" ")}</p>
      <Bars bars={reasonBars(kinds.slice(0, 5), read, tips)} />
    </Section>
  );
}

/** Why it refuses everything else, and the policies it gives. */
export function SchemesWhy({ decisions: d, words, policies }: Shown) {
  if (!d?.why) return null;
  const x = t.develWhy;
  const { refused, read, kinds, policies: cited } = d.others;
  const named = cited.filter(([id]) => !policies || policies[id]).slice(0, 8);
  return (
    <Section title={x.title} className={RULE}>
      <p className="measure-66">
        {fill(x.refused, { n: n(refused) })} {read ? `${readOf(d.others)} ${x.severally}` : fill(t.homeWhy.unread, words)}
      </p>
      {read ? (
        <>
          <div className="mt-6 grid gap-x-14 gap-y-10 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-h4">{x.about}</h3>
              <Bars bars={reasonBars(kinds.slice(0, 8), read)} />
            </div>
            <div>
              <h3 className="mb-3 text-h4">{x.policies}</h3>
              {named.length ? <Bars bars={named.map(([id, count]) => ({ key: id, label: policies ? `${id} ${policies[id]}` : fill(x.policy, { id }), part: count / read, text: n(count) }))} /> : <p>{fill(x.noPolicies, words)}</p>}
            </div>
          </div>
          <p className={NOTE}>{fill(x.note, { ...words, n: n(read) })}</p>
        </>
      ) : null}
    </Section>
  );
}

/** One decision, with the council's own reasons where it was refused and we could read them. */
function Record({ decision: q, words, reasons = [], days }: { decision: Decision; words: PlaceWords; reasons?: string[]; days?: number }) {
  const x = t.record;
  const approved = days !== undefined;
  return (
    <li className="py-4">
      <p className="text-small text-ink-2">
        <span className="font-semibold text-ink">{approved ? x.approved : x.refused}</span>
        {q.on ? ` ${fill(x.on, { day: day(q.on) })}` : ""}
        {approved ? `, ${days === 1 ? x.afterOne : fill(x.after, { n: n(days) })}` : ""}
        {q.w ? `, ${q.w}` : ""}
      </p>
      <p className="mt-1 measure-66 wrap-anywhere">{q.d}</p>
      {q.a ? <p className="mt-1 measure-66 text-small text-ink-2">{q.a}</p> : null}
      {reasons.map((reason, i) => (
        <blockquote key={i} className="mt-2 measure-66 border-l-2 border-rule-strong pl-3 text-small wrap-anywhere">
          <span className="font-semibold">{fill(x.reason, words)}</span> {reason}
        </blockquote>
      ))}
      {q.u ? (
        <p className="mt-2 text-small">
          <a href={q.u} rel="noopener">
            {fill(x.link, { ref: q.ref })}
          </a>
        </p>
      ) : null}
    </li>
  );
}

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-small font-semibold">{label}</span>
    {children}
  </label>
);

function Choice({ label, any, options, value, choose }: { label: string; any: string; options: [string, string][]; value: string; choose: (value: string) => void }) {
  return (
    <Field label={label}>
      <select className="field" value={value} onChange={(e) => choose(e.target.value)}>
        <option value="">{any}</option>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

/** Every refusal held but those of home projects and tree work, by type, by reason and by any word in it. */
export function Search({ decisions: d, words }: Shown) {
  const [chosen, setChosen] = useState({ type: "", reason: "", word: "", shown: FIRST });
  if (!d?.refusals.length) return null;
  const x = t.search;
  const choose = (change: Partial<typeof chosen>) => setChosen({ ...chosen, shown: FIRST, ...change });
  const word = chosen.word.trim().toLowerCase();
  const has = (q: ShownRefusal) => [q.d, q.a, q.ref, q.w, ...q.r].join(" ").toLowerCase().includes(word);
  const found = d.refusals.filter((q) => (!chosen.type || q.t === chosen.type) && (!chosen.reason || q.k.includes(chosen.reason)) && (!word || has(q)));
  const options = (counts: [string, number][], names: { [key: string]: string }): [string, string][] => counts.map(([key, count]) => [key, `${names[key] ?? key} (${n(count)})`]);
  return (
    <Section title={x.title} className={RULE}>
      {d.why ? null : <p className="mb-5 measure-66">{fill(x.noReasons, words)}</p>}
      <div className={`grid items-end gap-x-6 gap-y-4 sm:grid-cols-2 ${d.why ? "lg:grid-cols-3" : ""}`}>
        <Choice label={x.type} any={x.anyType} options={options(tally(d.refusals.map((q) => [q.t])), t.themes.names)} value={chosen.type} choose={(type) => choose({ type })} />
        {d.why ? <Choice label={x.reason} any={x.anyReason} options={options(tally(d.refusals.map((q) => q.k)), t.reasonNames)} value={chosen.reason} choose={(reason) => choose({ reason })} /> : null}
        <Field label={d.why ? x.policyOrWord : x.word}>
          <input type="search" className="field" value={chosen.word} placeholder={d.why ? x.policyExample : x.wordExample} onChange={(e) => choose({ word: e.target.value })} />
        </Field>
      </div>
      <p className="mt-5 text-small font-semibold" aria-live="polite">
        {fill(x.found, { ...words, n: n(found.length), all: n(d.refusals.length) })}
      </p>
      <ul className="rows mt-3 border-t border-rule">
        {found.slice(0, chosen.shown).map((q) => (
          <Record key={q.ref} decision={q} words={words} reasons={q.r} />
        ))}
      </ul>
      {found.length > chosen.shown ? (
        <button type="button" className="button button-quiet mt-2" onClick={() => setChosen({ ...chosen, shown: chosen.shown + MORE })}>
          {x.more}
        </button>
      ) : null}
    </Section>
  );
}

/** What people apply for here, the most common first. */
export function Themes({ decisions: d, words }: Shown) {
  if (!d) return null;
  const x = t.themes;
  const themes = Object.entries(d.themes)
    .filter(([theme]) => theme !== "other")
    .map(([theme, counts]) => [theme, counts.received] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10);
  if (!themes.length) return null;
  return (
    <Section title={fill(x.title, words)} className={RULE}>
      <p className="mb-5 measure-66 text-small text-ink-2">{x.lede}</p>
      <div className="max-w-[45rem]">
        <Bars bars={themes.map(([theme, received]) => ({ key: theme, label: x.names[theme] ?? theme, part: received / themes[0][1], text: n(received) }))} />
      </div>
      <p className={NOTE}>{fill(x.note, { n: n(d.total) })}</p>
    </Section>
  );
}

/** The newest decisions on this kind of home project, refusals first. */
export function RecentDecisions({ decisions: d, words, nation, project }: Shown) {
  if (!d) return null;
  const x = t.recent;
  const refused = d.homeRefusals.filter((q) => q.t === project);
  const approved = d.approvals.filter((q) => q.t === project);
  return (
    <Section title={fill(x.title, { ...words, ...wordsFor(nation, project) })} className={RULE}>
      <p className="mb-4 measure-66">{fill(d.why ? x.lede : x.ledeNoReasons, words)}</p>
      {refused.length + approved.length ? (
        <ul className="rows border-t border-rule">
          {refused.map((q) => (
            <Record key={q.ref} decision={q} words={words} reasons={q.r} />
          ))}
          {approved.map((q) => (
            <Record key={q.ref} decision={q} words={words} days={q.days} />
          ))}
        </ul>
      ) : (
        <p>{x.none}</p>
      )}
    </Section>
  );
}
