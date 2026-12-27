import type { Locale } from "@/i18n/config";
import { formatMoney } from "@/i18n/format";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { Rich } from "@/i18n/rich";

/**
 * The parts Edau Legal asks for before a buyer goes to Stripe: the key facts box and the tick box with the plan's own
 * price for a monthly plan, and the line and tick box for briefing credits. Words in src/i18n/messages/sale-terms.ts.
 */

const price = (locale: Locale, pence: number) => formatMoney(locale, pence / 100, pence % 100 === 0 ? 0 : 2);

/** The key facts box above the button that starts a monthly plan. */
export function PlanFacts({ locale, pence, terms }: { locale: Locale; pence: number; terms: string }) {
  const t = saleTermsMessages[locale];
  return (
    <div className="rounded-[4px] bg-surface p-4">
      <h3 className="font-semibold">{t.factsTitle}</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-small">
        {t.factsMonth.map((s) => (
          <li key={s}>
            <Rich text={s} values={{ price: price(locale, pence) }} links={{ terms }} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The unticked box agreeing to the terms and to the payments, with the plan's own price. */
export function PlanTick({ locale, pence, terms }: { locale: Locale; pence: number; terms: string }) {
  return (
    <label className="flex items-start gap-2">
      <input type="checkbox" name="terms" value="yes" required className="mt-1 size-4" />
      <span>
        <Rich text={saleTermsMessages[locale].tickMonth} values={{ price: price(locale, pence) }} links={{ terms }} />
      </span>
    </label>
  );
}

/** Above the button that buys briefing credits: how it's paid and the right to cancel, then the tick box. */
export function CreditsAgree({ locale, terms }: { locale: Locale; terms: string }) {
  const t = saleTermsMessages[locale];
  return (
    <div className="space-y-3">
      <p className="measure-62 text-small">{t.creditsLine}</p>
      <label className="flex items-start gap-2">
        <input type="checkbox" name="terms" value="yes" required className="mt-1 size-4" />
        <span>
          <Rich text={t.creditsTick} links={{ terms }} />
        </span>
      </label>
    </div>
  );
}
