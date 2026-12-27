"use client";

import { useState } from "react";
import { SplitBar } from "@/components/charts";
import { Section } from "@/components/page-header";
import { formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import { applicationFee } from "@/lib/permission-check";
import { CHECK } from "@/lib/planning-projects";
import { approvedShare, FEE_TABLE, spanOf, sum } from "@/lib/planning-sums";
import { PartLink } from "./part-link";
import { Headline } from "./parts";
import { FEW, wordsFor, type Shown } from "./shown";

const t = planningFiguresMessages.en;
const n = (x: number) => formatNumber("en", x);
const RULE = "border-t border-rule";
const NOTE = "mt-6 measure-66 text-small text-ink-2";

/** The fee for a full application, by the number of homes. */
export function Fee() {
  const [typed, setTyped] = useState("6");
  const x = t.cost;
  const homes = Math.floor(Number(typed));
  const major = homes >= 10;
  const figures = homes >= 1 ? [[`£${n(applicationFee(homes))}`, x.fee], [fill(x.weeks, { n: major ? 13 : 8 }), x.limit], [major ? x.major : x.minor, x.classed]] : null;
  return (
    <Section title={x.title} className={RULE}>
      <p className="measure-66">{x.lede}</p>
      <label className="mt-5 block max-w-[15rem]">
        <span className="mb-1.5 block text-small font-semibold">{x.homes}</span>
        <input type="number" className="field" min={1} max={5000} step={1} inputMode="numeric" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div aria-live="polite" className="mt-6">
        {figures ? (
          <dl className="flex flex-wrap gap-x-12 gap-y-5">
            {figures.map(([figure, says]) => (
              <div key={says} className="flex flex-col-reverse justify-end">
                <dt className="text-small text-ink-2">{says}</dt>
                <dd className="font-serif text-h2 font-semibold num">{figure}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>{x.enter}</p>
        )}
      </div>
      <p className={NOTE}>{x.note}</p>
    </Section>
  );
}

/** Outside England: where each nation explains its own rules. */
export function Elsewhere({ nation, home, words }: Shown) {
  if (nation === "england") return null;
  const x = t.next;
  return (
    <Section title={x.title} className={RULE}>
      <p className="measure-66">
        <Rich text={`${x.own} ${x[home ? "home" : "devel"][nation]} ${x.ask}`} values={words} />
      </p>
    </Section>
  );
}

/** What to do, in order, from the first idea to the answer. England's rules, with the council's own advice where we have typed it in. */
export function Steps({ nation, project, kind, home, words, guidance: g }: Shown) {
  if (!g) return null;
  const x = t.steps;
  const rich = (text: string, more: Record<string, string> = {}) => <Rich text={text} values={{ ...words, ...more }} links={{ fees: FEE_TABLE }} />;
  const fee = home ? (project === "outbuilding" ? x.fee.garden : x.fee.house) : kind === "nh" ? x.fee.minor : kind === "mj" ? x.fee.major : x.fee.use;
  const steps: [title: string, text: React.ReactNode][] = [
    home
      ? [
          x.need.title,
          <>
            {x.need.before} <PartLink href={`#${CHECK}`}>{x.need.link}</PartLink> {x.need.after}
          </>,
        ]
      : [x.idea.title, rich(x.idea.text)],
    [fill(x.looks, words), rich(home ? g.design : g.sites)],
    [x.ask.title, rich([g.advice[home ? "home" : kind === "mj" ? "major" : "small"], x.ask.binds, `[${g.advice.link}](${g.advice.url}).`, home ? x.ask.neighbours : ""].filter(Boolean).join(" "))],
    [x.fee.title, rich(x.fee.text, { fee })],
    [x.send.title, rich([g.checks, g.changes, x.send.evidence, home ? "" : x.send.nature].filter(Boolean).join(" "))],
    [x.wait.title, kind === "mj" ? rich(`${x.wait.major} ${g.large ?? x.wait.councillors}`) : rich(x.wait.minor, { what: home ? x.wait.homes : kind === "nh" ? x.wait.schemes : x.wait.others })],
    [x.no.title, rich(`${x.no.text} ${home ? x.no.home : x.no.devel}`)],
  ];
  return (
    <Section title={fill(home ? x.homeTitle : x.develTitle, { ...words, name: wordsFor(nation, project).name.toLowerCase() })} className={RULE}>
      <p className="mb-6 measure-66">{home ? x.homeLede : x.develLede}</p>
      <ol className="grid gap-x-14 lg:grid-cols-2">
        {steps.map(([title, text], i) => (
          <li key={title} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 border-t border-rule py-5">
            <span aria-hidden="true" className="font-serif text-h2 leading-none font-semibold text-accent-strong num">
              {i + 1}
            </span>
            <div>
              <h3 className="text-h4">{title}</h3>
              <p className="mt-1.5 measure-62">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** The local plan, and how appeals about this kind of project went. */
export function PlanAndAppeal({ words, home, plan, guidance, appeals }: Shown) {
  return (
    <section className={`py-8 ${RULE}`}>
      <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <div>
          {plan}
          {home && guidance?.limits ? (
            <p className="mt-3 measure-62">
              <Rich text={guidance.limits} values={words} />
            </p>
          ) : null}
        </div>
        {appeals ? <Appeals appeals={appeals} home={home} words={words} /> : null}
      </div>
    </section>
  );
}

function Appeals({ appeals, home, words }: { appeals: NonNullable<Shown["appeals"]> } & Pick<Shown, "home" | "words">) {
  const x = t.appeals;
  const which = home ? "homes" : "others";
  const own = appeals.own?.[which];
  const all = own ? sum(own) : 0;
  const said = { ...words, what: home ? x.home : x.devel };
  return (
    <div>
      <h2 className="mb-3 text-h3">{x.title}</h2>
      <Headline figure={own && all ? fill(x.of, { yes: n(own[0]), all: n(all) }) : x.noneBig}>{fill(all ? x.some : x.none, said)}</Headline>
      {own && all ? (
        <div className="mt-4 max-w-[28rem]">
          <SplitBar
            parts={[
              { key: "allowed", label: x.allowed, value: own[0], text: n(own[0]) },
              { key: "dismissed", label: x.dismissed, value: own[1], text: n(own[1]) },
            ]}
          />
        </div>
      ) : null}
      <p className="mt-4 measure-62">{[fill(x.england, { share: approvedShare(appeals.england[which]) }), all && all < FEW ? fill(x.small, words) : "", x.chance].filter(Boolean).join(" ")}</p>
      <p className="mt-4 measure-62 text-small text-ink-2">
        <Rich text={x.note} values={{ span: spanOf(appeals) }} links={{ page: appeals.page }} />
      </p>
    </div>
  );
}
