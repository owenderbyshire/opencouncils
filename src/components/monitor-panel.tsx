import type { MonitorRow } from "@/data/monitors";
import type { Locale } from "@/i18n/config";
import { formatDate, formatList } from "@/i18n/format";
import { monitorMessages } from "@/i18n/messages/monitors";
import { LIVE_COUNCILS, councilShort } from "@/lib/councils";
import { monitorLive, monitoredCouncils, watchedTopics } from "@/lib/monitors/access";
import { TOPICS, topicName } from "@/lib/topics";
import { MONITOR_PLANS, monitorPlan } from "@/lib/monitors/plans";

type Status = keyof (typeof monitorMessages)["en"]["status"];

/**
 * The council monitor on /follow, for a reader who came from the link in one
 * of their emails. Rendered only while MONITORS_PAID=1 and Stripe is set up.
 */
export function MonitorPanel({
  locale,
  u,
  t: token,
  following,
  monitor,
  status,
}: {
  locale: Locale;
  u: string;
  t: string;
  following: readonly string[];
  monitor: MonitorRow | null;
  status: string | undefined;
}) {
  const m = monitorMessages[locale];
  const now = new Date();
  const live = monitor && monitorLive(monitor, now) ? monitor : null;
  const name = (id: string) => {
    const c = LIVE_COUNCILS.find((x) => x.id === id);
    return c ? councilShort(locale, c) : id;
  };
  const choosable = following.filter((id) => LIVE_COUNCILS.some((c) => c.id === id));
  const note = status && Object.hasOwn(m.status, status) ? m.status[status as Status] : null;
  const hidden = (
    <>
      <input type="hidden" name="lang" value={locale} />
      <input type="hidden" name="u" value={u} />
      <input type="hidden" name="t" value={token} />
    </>
  );
  const councilBoxes = (checked: readonly string[]) => (
    <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
      {choosable.map((id) => (
        <label key={id} className="flex items-center gap-2">
          <input type="checkbox" name="council" value={id} defaultChecked={checked.includes(id)} />
          {name(id)}
        </label>
      ))}
    </div>
  );

  const topicSelect = (label: string, chosen?: string) => (
    <div>
      <label htmlFor="monitor-topic" className="block font-semibold">
        {label}
      </label>
      <p className="max-w-[62ch] text-small text-ink-2">{m.topicHint}</p>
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

  return (
    <section id="monitor" aria-labelledby="monitor-title" className="mt-12 max-w-[48rem] border-t border-rule pt-8">
      <h2 id="monitor-title" className="text-h3">
        {m.title}
      </h2>
      <p className="mt-1 max-w-[62ch] text-ink-2">{m.lede}</p>
      <ul className="mt-3 max-w-[62ch] list-disc space-y-1 pl-5">
        {m.gets.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ul>
      {note ? (
        <p role="status" className="mt-6 max-w-[62ch] rounded border border-rule bg-surface p-4 font-semibold">
          {note}
        </p>
      ) : null}

      {live && monitorPlan(live.plan)?.topics ? (
        <div className="mt-6 space-y-6">
          <p className="max-w-[62ch]">
            {m.topicLine.replace("{topic}", watchedTopics(live, now).map((x) => topicName(locale, x)).join(", "))}{" "}
            {live.status === "cancelled"
              ? m.topicEnds.replace("{date}", formatDate(locale, live.paidUntil))
              : live.status === "past_due"
                ? m.topicPastDue
                : live.status === "granted"
                  ? ""
                  : m.topicNext.replace("{date}", formatDate(locale, live.paidUntil))}
          </p>
          {live.stripeCustomerId ? (
            <form action="/api/monitor/billing" method="post">
              {hidden}
              <button type="submit" className="button-quiet">
                {m.billing}
              </button>
            </form>
          ) : null}
          <form action="/api/monitor/councils" method="post">
            {hidden}
            {topicSelect(m.changeTopic, live.topics?.[0])}
            <button type="submit" className="button mt-4">
              {m.saveTopic}
            </button>
          </form>
        </div>
      ) : live ? (
        <div className="mt-6 space-y-6">
          <p className="max-w-[62ch]">
            {(live.status === "granted"
              ? live.source === "edau"
                ? m.edauLine
                : m.grantedLine
              : live.status === "cancelled"
                ? m.cancelledLine
                : live.status === "past_due"
                  ? m.pastDueLine
                  : m.activeLine
            )
              .replace("{councils}", formatList(locale, monitoredCouncils(live, now).map(name)))
              .replace("{date}", formatDate(locale, live.paidUntil))}
          </p>
          {live.stripeCustomerId ? (
            <form action="/api/monitor/billing" method="post">
              {hidden}
              <button type="submit" className="button-quiet">
                {m.billing}
              </button>
            </form>
          ) : null}
          {choosable.length ? (
            <form action="/api/monitor/councils" method="post">
              {hidden}
              <fieldset>
                <legend className="font-semibold">{m.change}</legend>
                <p className="text-small text-ink-2">{m.councilsHint}</p>
                {councilBoxes(live.councils)}
              </fieldset>
              <button type="submit" className="button mt-4">
                {m.saveCouncils}
              </button>
            </form>
          ) : null}
        </div>
      ) : (
        <form action="/api/monitor/checkout" method="post" className="mt-6 space-y-6">
          {hidden}
          <fieldset>
            <legend className="font-semibold">{m.planLegend}</legend>
            <div className="mt-2 space-y-2">
              {Object.values(MONITOR_PLANS).map((p) => (
                <label key={p.id} className="flex items-center gap-2">
                  <input type="radio" name="plan" value={p.id} required defaultChecked={p.id === "one"} />
                  {p.id === "one" ? m.planOne : p.id === "five" ? m.planFive : m.planTopic}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="font-semibold">{m.councilsLegend}</legend>
            {choosable.length ? (
              <>
                <p className="text-small text-ink-2">{m.councilsHint}</p>
                {councilBoxes(choosable.slice(0, monitorPlan("one")!.councils))}
              </>
            ) : (
              <p className="max-w-[62ch] text-small text-ink-2">{m.noCouncils}</p>
            )}
          </fieldset>
          {topicSelect(m.topicLegend)}
          <div>
            <h3 className="font-semibold">{m.termsTitle}</h3>
            <ul className="mt-2 max-w-[62ch] list-disc space-y-1 pl-5 text-small text-ink-2">
              {m.terms.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <label className="mt-3 flex items-center gap-2">
              <input type="checkbox" name="terms" value="yes" required />
              {m.agree}
            </label>
          </div>
          <button type="submit" className="button">
            {m.buy}
          </button>
        </form>
      )}
    </section>
  );
}
