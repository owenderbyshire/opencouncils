import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import { monitorMessages } from "@/i18n/messages/monitors";

/**
 * What can be bought and for how much, for a visitor to /follow whose address we don't know yet. The order forms are on the
 * reader's own page, which opens once they have confirmed it (src/app/api/email/handler.ts) and from every email. Shows
 * nothing while nothing is for sale.
 */
export function PaidExtras({ locale, monitors, briefings }: { locale: Locale; monitors: boolean; briefings: boolean }) {
  const t = monitorMessages[locale].extras;
  const sold = [...(monitors ? [t.monitor, t.topic] : []), ...(briefings ? [t.briefing] : [])];
  if (!sold.length) return null;
  return (
    <section id="extras" aria-labelledby="extras-title" className="mt-12 max-w-[48rem] border-t border-rule pt-8">
      <h2 id="extras-title" className="text-h3">
        {t.title}
      </h2>
      <p className="mt-1 measure-62 text-ink-2">{t.lede}</p>
      <ul className="rows mt-4 border-y border-rule">
        {sold.map((x) => (
          <li key={x.name} className="py-4">
            <div className="items-baseline justify-between gap-x-6 sm:flex">
              <h3 className="font-semibold">{x.name}</h3>
              <p className="font-semibold">{x.price}</p>
            </div>
            <p className="mt-1 measure-62 text-ink-2">{x.gives}</p>
          </li>
        ))}
      </ul>
      <p className="mt-4 measure-62">{t.how}</p>
      <p className="mt-2 measure-62 text-small text-ink-2">
        {t.ai} <Link href={href(locale, "/follow/terms")}>{t.terms}</Link>
      </p>
    </section>
  );
}
