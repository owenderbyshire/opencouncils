import { Section } from "@/components/page-header";
import { formatDate, formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import { FEE_TABLE, GUIDE_MAIL, type FiguresNation } from "@/lib/planning-sums";
import { SITE } from "@/lib/site";
import type { Shown } from "./shown";

const t = planningFiguresMessages.en.limits;
const n = (x: number) => formatNumber("en", x);

/** What the figures leave out, what we do with people's details, and where all of it comes from. */
export function Unknowns({ words, nation, held, register, reasons, reading, typed, figures, appeals, plans, decisions: d }: Shown) {
  const s = t.sources;
  const england = nation === "england";
  const refused = d ? d.homes.refused + d.others.refused : 0;
  const read = d ? d.homes.read + d.others.read : 0;
  const limits = [
    d?.why ? fill(t.unread, { n: n(refused - read), all: n(refused) }) : fill(t.noReasons, { ...words, n: n(reading) }),
    fill(t.officer, words),
    t.overturned,
    fill(t.address, words),
    t.scotland,
  ];
  const at = (page: string, text: string) => `[${text}](${page})`;
  const sources = [
    figures && at(figures.page, fill(s[nation as FiguresNation], { month: formatDate("en", figures.to, "month") })),
    ...(england ? [appeals && at(appeals.page, s.appeals), plans && at(plans, s.plans), s.times, s.fees, s.who] : []),
    register ? (reasons ? s.registerReasons : s.register) : held && s.planit,
    typed && s.own,
  ].filter((x) => !!x);
  return (
    <Section title={t.title} className="border-t border-rule">
      <div className="measure-66">
        <ul className="list-disc space-y-1.5 pl-5">
          {limits.map((says) => (
            <li key={says}>{says}</li>
          ))}
        </ul>
        <h3 className="mt-8 text-h4">{t.peopleTitle}</h3>
        <p className="mt-2">
          <Rich text={t.people} values={{ ...words, publisher: SITE.publisher.name, email: SITE.contactEmail }} links={{ email: GUIDE_MAIL, privacy: "/privacy" }} />
        </p>
        <h3 className="mt-8 text-h4">{t.sourcesTitle}</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5">
          {sources.map((source) => (
            <li key={source as string}>
              <Rich text={source as string} values={words} links={{ fees: FEE_TABLE }} />
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
