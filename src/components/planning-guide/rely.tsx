import { Section } from "@/components/page-header";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { Rich } from "@/i18n/rich";
import type { PlaceWords } from "@/lib/planning-places";
import { GUIDE_MAIL } from "@/lib/planning-sums";
import { SITE } from "@/lib/site";

const t = planningGuideMessages.en.rely;

/** What the guide is not, who publishes it and where to report a mistake. At the foot of each of its pages. */
export function Rely({ words }: { words: Pick<PlaceWords, "council"> }) {
  return (
    <Section id="rely" title={t.title} className="border-t border-rule">
      <div className="measure-66 space-y-3 text-small text-ink-2">
        <p>
          <Rich text={t.advice} values={words} />
        </p>
        <p>
          <Rich text={t.who} values={{ publisher: SITE.publisher.name, email: SITE.contactEmail }} links={{ email: GUIDE_MAIL, privacy: "/privacy" }} />
        </p>
      </div>
    </Section>
  );
}
