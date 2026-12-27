import Link from "next/link";
import { Section } from "@/components/page-header";
import { councilRegulators, type Rating } from "@/data/regulators";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { regulatorsMessages } from "@/i18n/messages/regulators";

const STEPS: Rating[] = ["outstanding", "good", "requires improvement", "inadequate"];

/**
 * A regulator's four-step scale with this council's step marked. The step is
 * also given in words beside it, so the drawing is decoration to assistive technology.
 */
function Scale({ rating, ends }: { rating: Rating; ends: [string, string] }) {
  const at = STEPS.indexOf(rating);
  return (
    <span className="inline-block" aria-hidden="true">
      <span className="flex gap-1">
        {STEPS.map((s, i) => (
          <span key={s} className={`h-2.5 w-11 rounded-sm ${i === at ? "bg-ink" : "bg-rule"}`} />
        ))}
      </span>
      <span className="mt-1 flex justify-between text-meta text-ink-2">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </span>
    </span>
  );
}

/** One regulator's rating: its words in large type, its place on the four-step scale, what the rating covers and where it came from. */
function Rated({ name, words, rating, scale, ends, help, link, dated }: { name: string; words: string; rating: Rating; scale: string; ends: [string, string]; help: string; link: { href: string; text: string }; dated: string }) {
  const label = scale.replace("{rating}", words).replace("{n}", String(STEPS.indexOf(rating) + 1));
  return (
    <div className="border-t-2 border-ink pt-3">
      <p className="text-small text-ink-2">{name}</p>
      <p className="mt-2 font-serif text-[1.5rem] leading-tight">{words}</p>
      <div className="mt-2" title={label}>
        <Scale rating={rating} ends={ends} />
        <span className="visually-hidden">{label}</span>
      </div>
      <p className="mt-3 measure-52 text-small text-ink-2">{help}</p>
      <p className="mt-2 text-small">
        <a href={link.href} rel="noopener">
          {link.text}
        </a>
        <span className="text-ink-2"> {dated}</span>
      </p>
    </div>
  );
}

/**
 * What the regulators and the Government have published about a council
 * (pipeline/jobs/regulators.ts), in their words, each with its page. Left out
 * when nothing is held. OpenCouncils adds no judgement of its own.
 */
export async function Regulators({ locale, councilId }: { locale: Locale; councilId: string }) {
  const r = await councilRegulators(councilId);
  if (!r) return null;
  const t = regulatorsMessages[locale];
  return (
    <Section id="inspectors" title={t.title} className="border-t border-rule" aside={<Link href={href(locale, "/inspections")}>{t.all}</Link>}>
      {r.intervention ? (
        <div className="mb-6 border-l-4 border-accent-strong bg-accent-soft px-4 py-3">
          <p className="text-small text-ink-2">{t.interventionBy}</p>
          <p className="mt-1 font-serif text-[1.5rem] leading-tight">{t.intervention[r.intervention.kind].lead}</p>
          <p className="mt-2 measure-64 text-small">{t.intervention[r.intervention.kind].help}</p>
          <p className="mt-2 text-small">
            <a href={r.intervention.url} rel="noopener">
              {t.interventionLink}
            </a>
            <span className="text-ink-2"> {t.noticeUpdated.replace("{date}", formatDate(locale, r.intervention.updated))}</span>
          </p>
        </div>
      ) : null}
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        {r.cqc ? (
          <Rated
            name={`${t.cqcName}, ${t.cqcBy}`}
            words={t.ratings[r.cqc.rating]}
            rating={r.cqc.rating}
            scale={t.scale}
            ends={t.scaleEnds}
            help={t.cqcHelp}
            link={{ href: r.cqc.url, text: t.cqcLink }}
            dated={r.cqc.published ? t.cqcPublished.replace("{date}", formatDate(locale, r.cqc.published)) : t.cqcAsOf.replace("{date}", formatDate(locale, r.cqc.seen))}
          />
        ) : null}
        {r.ofsted ? (
          <Rated
            name={`${t.ofstedName}, ${t.ofstedBy}`}
            words={r.ofsted.judgement}
            rating={r.ofsted.rating}
            scale={t.scale}
            ends={t.scaleEnds}
            help={t.ofstedHelp}
            link={{ href: r.ofsted.url, text: t.ofstedLink }}
            dated={`${t.ofstedWhen.replace("{date}", formatDate(locale, r.ofsted.inspected))}${r.ofsted.asAt ? ` ${t.ofstedAsAt.replace("{date}", formatDate(locale, r.ofsted.asAt))}` : ""}`}
          />
        ) : null}
        {r.notices.length ? (
          <div className="border-t-2 border-accent-strong pt-3">
            <p className="text-small text-ink-2">
              {t.noticeName}, {t.noticeBy}
            </p>
            <ul className="mt-2 space-y-2">
              {r.notices.map((n) => (
                <li key={n.url}>
                  <a href={n.url} rel="noopener" className="font-serif text-[1.25rem] leading-tight">
                    {n.title}
                  </a>
                  <span className="block text-small text-ink-2">{t.noticeUpdated.replace("{date}", formatDate(locale, n.updated))}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 measure-52 text-small text-ink-2">{t.noticeHelp}</p>
          </div>
        ) : null}
      </div>
    </Section>
  );
}
