import { href } from "@/i18n/config";
import { CreditsAgree } from "./sale-parts";
import { NEW_SALES_OFF } from "@/lib/sales";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import type { BriefingAccount } from "@/data/briefings";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { briefingMessages } from "@/i18n/messages/briefings";
import { PACKS, QUESTION_MAX, underCap } from "@/lib/briefings/config";
import { LIVE_COUNCILS, READ_COUNCILS, councilShort } from "@/lib/councils";
import { TOPICS, topicName } from "@/lib/topics";

type Status = keyof (typeof briefingMessages)["en"]["status"];
type State = keyof (typeof briefingMessages)["en"]["state"];

/**
 * Paid briefings on /follow, for a reader who came from the link in one of
 * their emails. Rendered only while BRIEFINGS_PAID=1 and Stripe is set up.
 */
export function BriefingPanel({
  locale,
  u,
  t: token,
  following,
  account,
  soon,
  status,
  selling = true,
}: {
  locale: Locale;
  u: string;
  t: string;
  following: readonly string[];
  account: BriefingAccount;
  /** Orders are written straight away (the site can start the job), not in the next morning's run. */
  soon: boolean;
  status: string | undefined;
  /** The buying form: off for a reader who stopped our emails, and while NEW_SALES_OFF=1. Credits held can always be spent. */
  selling?: boolean;
}) {
  const m = briefingMessages[locale];
  const note = status && Object.hasOwn(m.status, status) ? m.status[status as Status] : null;
  const open = underCap(account.spentPence);
  const councils = [...READ_COUNCILS].sort((a, b) => Number(following.includes(b.id)) - Number(following.includes(a.id)) || councilShort(locale, a).localeCompare(councilShort(locale, b)));
  const subjectName = (kind: string, id: string) =>
    kind === "topic" ? topicName(locale, id) : (() => {
      const c = LIVE_COUNCILS.find((x) => x.id === id);
      return c ? councilShort(locale, c) : id;
    })();
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="u" value={u} />
      <input type="hidden" name="t" value={token} />
    </>
  );

  return (
    <section id="briefings" aria-labelledby="briefings-title" className="mt-12 max-w-[48rem] border-t border-rule pt-8">
      <h2 id="briefings-title" className="text-h3">
        {m.title}
      </h2>
      <p className="mt-1 measure-62 text-ink-2">
        {m.lede} {m.late}
      </p>
      <p className="mt-2 measure-62 text-ink-2">
        {m.price} {soon ? m.soon : m.later} {m.how}
      </p>
      {note ? (
        <p role="status" className="mt-6 measure-62 rounded border border-rule bg-surface p-4 font-semibold">
          {note}
        </p>
      ) : null}

      <p className="mt-6 font-semibold">{account.credits === 1 ? m.creditsOne : m.credits.replace("{n}", String(Math.max(0, account.credits)))}</p>

      {account.credits > 0 && open ? (
        <form action="/api/briefing/order" method="post" className="mt-4 space-y-5">
          {hidden}
          <h3 className="text-h4">{m.orderTitle}</h3>
          <fieldset>
            <legend className="font-semibold">{m.kindLegend}</legend>
            <div className="mt-2 space-y-2">
              <label className="flex items-center gap-2">
                <input type="radio" name="kind" value="council" defaultChecked /> {m.kindCouncil}
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="kind" value="topic" /> {m.kindTopic}
              </label>
            </div>
            <p className="mt-2 measure-62 text-small text-ink-2">{m.pickHint}</p>
          </fieldset>
          <div className="flex flex-wrap gap-6">
            <div>
              <label htmlFor="briefing-council" className="block font-semibold">
                {m.councilLabel}
              </label>
              <select id="briefing-council" name="council" defaultValue={following.find((id) => READ_COUNCILS.some((c) => c.id === id)) ?? ""} className="mt-2 max-w-full rounded border border-rule-strong bg-bg px-3 py-2">
                <option value="">{m.chooseCouncil}</option>
                {councils.map((c) => (
                  <option key={c.id} value={c.id}>
                    {councilShort(locale, c)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="briefing-topic" className="block font-semibold">
                {m.topicLabel}
              </label>
              <select id="briefing-topic" name="topic" defaultValue="" className="mt-2 max-w-full rounded border border-rule-strong bg-bg px-3 py-2">
                <option value="">{m.chooseTopic}</option>
                {TOPICS.map((tp) => (
                  <option key={tp.slug} value={tp.slug}>
                    {topicName(locale, tp.slug)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="briefing-question" className="block font-semibold">
              {m.questionLabel}
            </label>
            <p className="measure-62 text-small text-ink-2">{m.questionHint}</p>
            <textarea id="briefing-question" name="question" maxLength={QUESTION_MAX} rows={3} className="mt-2 w-full measure-62 rounded border border-rule-strong bg-bg px-3 py-2" />
          </div>
          <button type="submit" className="button">
            {m.order}
          </button>
        </form>
      ) : null}

      {!(selling && !NEW_SALES_OFF) ? null : open ? (
        <form action="/api/briefing/checkout" method="post" className="mt-8 space-y-5">
          {hidden}
          <h3 className="text-h4">{m.buyTitle}</h3>
          <fieldset>
            <legend className="font-semibold">{m.packLegend}</legend>
            <div className="mt-2 space-y-2">
              {(Object.keys(PACKS) as Array<keyof typeof PACKS>).map((id) => (
                <label key={id} className="flex items-center gap-2">
                  <input type="radio" name="pack" value={id} required defaultChecked={id === "one"} />
                  {id === "one" ? m.packOne : m.packSix}
                </label>
              ))}
            </div>
          </fieldset>
          <CreditsAgree locale={locale} terms={`${href(locale, "/follow/terms")}#briefings`} />
          <button type="submit" className="button">
            {saleTermsMessages[locale].pay}
          </button>
        </form>
      ) : (
        <p className="mt-4 measure-62 text-ink-2">{m.status.paused}</p>
      )}

      {account.orders.length ? (
        <div className="mt-8">
          <h3 className="text-h4">{m.yours}</h3>
          <ul className="rows mt-2">
            {account.orders.map((o) => (
              <li key={o.id} className="py-2">
                {m.orderLine.replace("{subject}", subjectName(o.kind, o.subject)).replace("{date}", formatDate(locale, o.createdAt.slice(0, 10)))}:{" "}
                {Object.hasOwn(m.state, o.status) ? m.state[o.status as State] : o.status}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
