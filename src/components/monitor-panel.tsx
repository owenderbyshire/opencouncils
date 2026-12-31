import { readByAgreement } from "@data/curated/agreed-reads";
import { CURRENT_COUNCILS } from "@/lib/register";
import { papersHeld } from "@/data/council";
import { forwardPlanCoverage } from "@/data/forward-plans";
import { Rich } from "@/i18n/rich";
import type { MonitorRow } from "@/data/monitors";
import type { Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { monitorMessages } from "@/i18n/messages/monitors";
import { LIVE_COUNCILS, councilShort, saidNo } from "@/lib/councils";
import { monitorLive, monitoredCouncils, stripeRunning, watchedTopics } from "@/lib/monitors/access";
import { TOPICS, topicName } from "@/lib/topics";
import { MONITOR_PLANS, monitorPlan, type MonitorPlan } from "@/lib/monitors/plans";
import { withinRightToCancel } from "@/lib/monitors/rights";
import { NEW_SALES_OFF } from "@/lib/sales";
import { href } from "@/i18n/config";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { PlanFacts, PlanTick } from "./sale-parts";

type Status = keyof (typeof monitorMessages)["en"]["status"];

/**
 * The council monitor on /follow, for a reader who came from the link in one of their emails. The buying forms show only
 * while `selling` (MONITORS_PAID=1, Stripe set up and the reader's address confirmed). A monitor paid through Stripe
 * always shows with its Cancel button and billing link, whatever the reader's email status and whether or not sales are
 * on (Edau Legal, 27 December 2026), so nobody is left paying with no way to stop.
 */
export async function MonitorPanel({
  locale,
  u,
  t: token,
  following,
  monitor,
  status,
  selling = true,
  canChange = true,
}: {
  locale: Locale;
  u: string;
  t: string;
  following: readonly string[];
  monitor: MonitorRow | null;
  status: string | undefined;
  /** The buying forms: sales on and the reader's address confirmed. */
  selling?: boolean;
  /** Changing councils or the subject: the reader's address confirmed. */
  canChange?: boolean;
}) {
  const st = saleTermsMessages[locale];
  /** No new sales while NEW_SALES_OFF=1; what has been bought carries on. */
  const sells = selling && !NEW_SALES_OFF;
  const terms = href(locale, "/follow/terms") + "#monitors";
  const m = monitorMessages[locale];
  const now = new Date();
  /** A subscription Stripe hasn't ended still shows, even past its grace days, so it can always be cancelled. */
  const live = monitor && (monitorLive(monitor, now) || stripeRunning(monitor)) ? monitor : null;
  /** Stopped or cancelled is shown from Stripe's own marker, so the page never promises a payment that won't come. */
  const ending = live ? live.status === "cancelled" || live.cancelling : false;
  const paidThroughStripe = Boolean(live?.stripeSubscriptionId && live.status !== "granted");
  const name = (id: string) => {
    const c = LIVE_COUNCILS.find((x) => x.id === id);
    return c ? councilShort(locale, c) : id;
  };
  // Only councils whose agendas and minutes we hold (papersHeld, worked out each night) and still read can be monitored.
  const [held, plans] = await Promise.all([papersHeld(), forwardPlanCoverage()]);
  const readable = (id: string) => Boolean(held[id]?.agendas && held[id]?.minutes) && !saidNo(id);
  const choosable = following.filter((id) => LIVE_COUNCILS.some((c) => c.id === id) && readable(id));
  /** How many councils we read, for the line under what a monitor gives (Edau Legal, 27 December 2026). */
  const reach = {
    n: formatNumber(locale, CURRENT_COUNCILS.filter((c) => readable(c.id)).length),
    total: formatNumber(locale, CURRENT_COUNCILS.length),
    k: formatNumber(locale, plans.filter((p) => p.shown).length),
  };
  const note = status && Object.hasOwn(m.status, status) ? m.status[status as Status] : null;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="u" value={u} />
      <input type="hidden" name="t" value={token} />
    </>
  );
  /** Whether minutes that come out later than ninety days after a meeting are missed at a council (Edau Legal, 27 December 2026). */
  const missesLateMinutes = (id: string) => LIVE_COUNCILS.some((c) => c.id === id && readByAgreement(c));
  /** Tick boxes, or one choice for the one-council plan. */
  const councilBoxes = (checked: readonly string[], single = false) => (
    <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
      {choosable.map((id) => (
        <label key={id} className="flex items-baseline gap-2">
          <input type={single ? "radio" : "checkbox"} name="council" value={id} required={single} defaultChecked={checked.includes(id)} />
          <span>
            {name(id)}
            {missesLateMinutes(id) ? <span className="block text-small text-ink-2">{m.ninetyDays}</span> : null}
          </span>
        </label>
      ))}
    </div>
  );

  const stopping = live ? (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {/* A subscription Stripe has already ended can't be kept: it shows the billing link alone. */}
        {live.status !== "cancelled" ? (
          <form action="/api/monitor/cancel" method="post">
            {hidden}
            {ending ? <input type="hidden" name="keep" value="1" /> : null}
            <button type="submit" className="button button-quiet">
              {ending ? st.keep : st.cancel}
            </button>
          </form>
        ) : null}
        {live.stripeCustomerId ? (
          <form action="/api/monitor/billing" method="post">
            {hidden}
            <button type="submit" className="button button-quiet">
              {st.billing}
            </button>
          </form>
        ) : null}
      </div>
      {live.status !== "cancelled" && withinRightToCancel(live.rightToCancelUntil, now) ? (
        <p className="measure-62 text-small text-ink-2">{st.rightToCancel.replace("{date}", formatDate(locale, live.rightToCancelUntil))}</p>
      ) : null}
    </div>
  ) : null;

  const topicSelect = (label: string, chosen?: string) => (
    <div>
      <label htmlFor="monitor-topic" className="block font-semibold">
        {label}
      </label>
      <p className="measure-62 text-small text-ink-2">
        {m.topicHint} {m.ninetyDaysFew}
      </p>
      <select id="monitor-topic" name="topic" defaultValue={chosen ?? ""} className="mt-2 rounded border border-rule-strong bg-bg px-3 py-2">
        <option value="" disabled>
          {m.chooseTopic}
        </option>
        {TOPICS.map((tp) => (
          <option key={tp.slug} value={tp.slug}>
            {topicName(locale, tp.slug)}
          </option>
        ))}
      </select>
    </div>
  );

  /** One plan, opened on its own, so the reader sees only the facts and price for what they pick. */
  const buyPlan = (p: MonitorPlan) => (
    <details key={p.id} className="border-t border-rule py-3 last:border-b">
      <summary className="cursor-pointer font-semibold">{p.id === "one" ? m.planOne : p.id === "five" ? m.planFive : m.planTopic}</summary>
      <form action="/api/monitor/checkout" method="post" className="mt-4 space-y-5">
        {hidden}
        <input type="hidden" name="plan" value={p.id} />
        {p.topics ? (
          topicSelect(m.topicLegend)
        ) : (
          <fieldset>
            <legend className="font-semibold">{m.councilsLegend}</legend>
            {choosable.length ? (
              <>
                <p className="text-small text-ink-2">{m.councilsHint}</p>
                {councilBoxes(choosable.slice(0, p.councils), p.councils === 1)}
              </>
            ) : (
              <p className="measure-62 text-small text-ink-2">{m.noCouncils}</p>
            )}
          </fieldset>
        )}
        <PlanFacts locale={locale} pence={p.pricePence} terms={terms} />
        <PlanTick locale={locale} pence={p.pricePence} terms={terms} />
        <button type="submit" className="button">
          {st.pay}
        </button>
      </form>
    </details>
  );

  if (!live && !sells) return null;

  return (
    <section id="monitor" aria-labelledby="monitor-title" className="mt-12 max-w-[48rem] border-t border-rule pt-8">
      <h2 id="monitor-title" className="text-h3">
        {m.title}
      </h2>
      <p className="mt-1 measure-62 text-ink-2">{m.lede}</p>
      <ul className="mt-3 measure-62 list-disc space-y-1 pl-5">
        {m.gets.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
      <p className="mt-3 measure-62 text-small text-ink-2">
        <Rich text={st.reach} values={reach} links={{ councils: href(locale, "/councils"), plans: href(locale, "/forward-plans") }} />
      </p>
      {note ? (
        <p role="status" className="mt-6 measure-62 rounded border border-rule bg-surface p-4 font-semibold">
          {note}
        </p>
      ) : null}

      {live && monitorPlan(live.plan)?.topics ? (
        <div className="mt-6 space-y-6">
          <p className="measure-62">
            {m.topicLine.replace("{topic}", watchedTopics(live, now).map((x) => topicName(locale, x)).join(", "))}{" "}
            {ending
              ? m.topicEnds.replace("{date}", formatDate(locale, live.paidUntil))
              : live.status === "past_due"
                ? m.topicPastDue
                : live.status === "granted"
                  ? ""
                  : m.topicNext.replace("{date}", formatDate(locale, live.paidUntil))}
          </p>
          {paidThroughStripe ? stopping : null}
          {canChange ? (
            <form action="/api/monitor/councils" method="post">
              {hidden}
              {topicSelect(m.changeTopic, live.topics?.[0])}
              <button type="submit" className="button mt-4">
                {m.saveTopic}
              </button>
            </form>
          ) : null}
        </div>
      ) : live ? (
        <div className="mt-6 space-y-6">
          <p className="measure-62">
            {(live.status === "granted"
              ? live.source === "edau"
                ? m.edauLine
                : m.grantedLine
              : ending
                ? m.cancelledLine
                : live.status === "past_due"
                  ? m.pastDueLine
                  : m.activeLine
            )
              .replace("{councils}", formatList(locale, monitoredCouncils(live, now).map(name)))
              .replace("{date}", formatDate(locale, live.paidUntil))}
          </p>
          {paidThroughStripe ? stopping : null}
          {canChange && choosable.length ? (
            <form action="/api/monitor/councils" method="post">
              {hidden}
              <fieldset>
                <legend className="font-semibold">{m.change}</legend>
                <p className="text-small text-ink-2">{m.councilsHint}</p>
                {councilBoxes(live.councils, monitorPlan(live.plan)?.councils === 1)}
              </fieldset>
              <button type="submit" className="button mt-4">
                {m.saveCouncils}
              </button>
            </form>
          ) : null}
        </div>
      ) : sells ? (
        <div className="mt-6">
          {Object.values(MONITOR_PLANS).map((p) => buyPlan(p))}
        </div>
      ) : null}
    </section>
  );
}
