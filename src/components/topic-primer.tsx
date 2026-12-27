import { href, type Locale } from "@/i18n/config";
import { topicGuide } from "@/i18n/messages/topic-guide";
import { Rich } from "@/i18n/rich";
import { guidePath } from "@/lib/planning-projects";

/** This site's own guide to a topic. */
const GUIDES: Record<string, string> = { planning: guidePath() };

/** The top of a topic page: what councils do about it, who decides and how to have a say. */
export function TopicPrimer({ locale, slug }: { locale: Locale; slug: string }) {
  const g = topicGuide[locale];
  const p = g.primers[slug];
  if (!p) return null;
  return (
    <section aria-label={g.whatTitle} className="border-t border-rule py-8">
      <div className="grid gap-8 md:grid-cols-3">
        {(
          [
            [g.whatTitle, p.what],
            [g.whoTitle, p.who],
            [g.sayTitle, p.say],
          ] as const
        ).map(([title, body]) => (
          <div key={title}>
            <h2 className="text-h4">{title}</h2>
            <p className="mt-2 text-small leading-relaxed">{body}</p>
          </div>
        ))}
      </div>
      {p.guide ? (
        <p className="mt-6 measure-66 border-l-[3px] border-accent pl-4">
          <Rich text={p.guide} links={{ guide: href(locale, GUIDES[slug]) }} />
        </p>
      ) : null}
    </section>
  );
}
