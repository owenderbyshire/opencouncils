import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FollowArt } from "@/components/illustrations";
import { PageHeader } from "@/components/page-header";
import { BlockSkeleton } from "@/components/skeleton";
import { BriefingPanel } from "@/components/briefing-panel";
import { CouncilPicker } from "@/components/council-picker";
import { KeepingForm } from "@/components/keeping-form";
import { MonitorPanel } from "@/components/monitor-panel";
import { getBriefingAccount } from "@/data/briefings";
import { BRIEFING_PAYMENTS } from "@/lib/briefings/stripe";
import { freeAlertsUntil, getMonitor, sameDayNeedsMonitor } from "@/data/monitors";
import { papersHeld } from "@/data/council";
import { getSubscriber } from "@/data/subscribers";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { followMessages } from "@/i18n/messages/follow";
import { getLocale } from "@/i18n/server";
import { COUNCILS, READ_COUNCILS, councilShort } from "@/lib/councils";
import { LIMITS } from "@/lib/email/choices";
import { senderAddress } from "@/lib/email/send";
import { checkEmailToken, emailToken } from "@/lib/email/token";
import { pageMetadata } from "@/lib/metadata";
import { param, type SearchParams } from "@/lib/params";
import { TOPICS, topicName } from "@/lib/topics";
import { monitorMessages } from "@/i18n/messages/monitors";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { chargedAgain, monitorLive, stripeRunning } from "@/lib/monitors/access";
import { planName } from "@/lib/monitors/plan-email";
import { MONITOR_PAYMENTS, STRIPE_READY } from "@/lib/monitors/stripe";
import { onSale } from "@/lib/on-sale";
import { saveChoicesAction, subscribeAction } from "./actions";

/** What the emails are: same-day ones are named with the Saturday one only while they are free. */
async function emailsIn(locale: Locale): Promise<string> {
  return (await sameDayNeedsMonitor()) ? monitorMessages[locale].signUp.lede : followMessages[locale].lede;
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return pageMetadata({ locale, path: "/follow", title: followMessages[locale].title, description: await emailsIn(locale) });
}

export default async function FollowPage({ searchParams }: PageProps<"/[lang]/follow">) {
  const locale = await getLocale();
  const t = followMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={await emailsIn(locale)} kicker={<FollowArt size={48} className="text-ink" />} />
      <Suspense fallback={<BlockSkeleton lines={8} label={common[locale].words.loading} />}>
        <Body locale={locale} searchParams={searchParams as Promise<SearchParams>} />
      </Suspense>
    </div>
  );
}

async function Body({ locale, searchParams }: { locale: Locale; searchParams: Promise<SearchParams> }) {
  const t = followMessages[locale];
  const sp = await searchParams;
  const u = param(sp, "u") ?? "";
  const tok = param(sp, "t") ?? "";
  const status = (["sent", "confirmed", "saved", "stopped"] as const).find((k) => param(sp, k));
  // What a link in an email couldn't do, or a form sent before the page's scripts had run. With them, the form says it beside its button.
  const error = param(sp, "error") ?? "";

  // Managing an existing subscription from the link in an email. Its address may have been deleted since (expire-subscribers).
  const manage = u && u.length <= 100 && checkEmailToken("manage", u, tok);
  const current = manage ? ((await getSubscriber(u)) ?? undefined) : undefined;
  const errorText = Object.hasOwn(t.errors, error) ? t.errors[error as keyof typeof t.errors] : manage && !current && !status ? t.errors.gone : null;
  const preCouncil = param(sp, "council");
  const followed = current?.councils ?? (preCouncil ? [preCouncil] : []);
  const done = status === "sent" || status === "confirmed" || status === "stopped";
  // The emails are made from a council's meetings, so one whose meetings we don't hold isn't offered. Of some we read the
  // dates and none of the agendas.
  const held = await papersHeld();
  const councils = READ_COUNCILS.filter((c) => held[c.id]);
  const datesOnly = councils.filter((c) => !held[c.id].agendas).length;
  const chosenTopics = new Set(current?.topics ?? []);
  // Someone who has stopped our emails still sees what they pay for or have paid for, to cancel or to use, with nothing for
  // sale (Edau Legal, 27 December 2026).
  const active = current?.status === "active";
  const monitor = current && STRIPE_READY ? await getMonitor(u) : null;
  const paying = stripeRunning(monitor);
  const account = current && BRIEFING_PAYMENTS ? await getBriefingAccount(u) : null;
  const briefings = active || account?.credits || account?.orders.length ? account : null;
  const selling = onSale();
  /** What stands beside the box for same-day alerts, or null for a reader who can't have them without a monitor. */
  const m = monitorMessages[locale].signUp;
  const freeUntil = current ? await freeAlertsUntil(u) : null;
  const instantHint = !(await sameDayNeedsMonitor())
    ? t.instantHint
    : monitor && monitorLive(monitor, new Date())
      ? m.instantHint
      : freeUntil
        ? `${t.instantHint} ${m.instantFree.replace("{date}", formatDate(locale, freeUntil))}`
        : null;
  /** Where to read what a monitor gives: the reader's own order form, or the terms of sale for a visitor. */
  const about = current ? (active ? "#monitor" : null) : `${href(locale, "/follow/terms")}#monitors`;
  const stop = active ? `/api/email/stop?u=${encodeURIComponent(u)}&t=${emailToken("digest", u)}&lang=${locale}` : null;

  return (
    <div className="border-t border-rule pt-6">
      {status ? (
        <div role="status" className="mb-6 measure-62 space-y-2 rounded border border-rule bg-surface p-4">
          <p className="font-semibold">{t[status].replace("{sender}", senderAddress())}</p>
          {status === "sent" ? (
            <>
              <p>{t.sentHow}</p>
              <p>{t.sentJunk}</p>
            </>
          ) : null}
          {status === "confirmed" && current && param(sp, "full") ? (
            <p>
              {t.full.replace("{councils}", String(LIMITS.councils)).replace("{words}", String(LIMITS.keywords))}{" "}
              <Link href={`${href(locale, "/follow")}?u=${encodeURIComponent(u)}&t=${encodeURIComponent(tok)}`}>{t.change}</Link>
            </p>
          ) : null}
          {status === "confirmed" ? <p>{t.contacts.replace("{sender}", senderAddress())}</p> : null}
          {status === "stopped" && chargedAgain(monitor) ? <p>{saleTermsMessages[locale].runningPage.replace("{plan}", planName(locale, monitor.plan))}</p> : null}
        </div>
      ) : null}
      {errorText ? (
        <p role="alert" className="mb-6 measure-62 rounded border border-rule bg-surface p-4">
          {errorText}
        </p>
      ) : null}
      {done ? null : (
        <KeepingForm action={current ? saveChoicesAction : subscribeAction} button={current ? t.save : t.submit} className="max-w-[48rem] space-y-8">
          <input type="hidden" name="lang" value={locale} />
          {current ? (
            <>
              <input type="hidden" name="u" value={u} />
              <input type="hidden" name="t" value={tok} />
              <div>
                <h2 className="text-h3">{active ? t.manageTitle : t.restartTitle}</h2>
                <p className="mt-1 text-ink-2">{active ? t.manageLede : t.restartLede}</p>
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="email" className="block font-semibold">
                {t.email}
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                className="mt-2 w-full max-w-[28rem] rounded border border-rule-strong bg-bg px-3 py-2"
              />
              {/* Hidden from people; bots fill it in. */}
              <div aria-hidden="true" className="absolute -left-[9999px]">
                <label>
                  Website <input name="website" tabIndex={-1} autoComplete="off" />
                </label>
              </div>
            </div>
          )}
          <fieldset>
            <legend className="font-semibold">{t.councils}</legend>
            <p className="measure-62 text-small text-ink-2">
              {t.councilsHint.replace("{n}", String(councils.length - datesOnly)).replace("{all}", String(COUNCILS.length)).replace("{dates}", String(datesOnly))}
            </p>
            <CouncilPicker
              councils={councils.map((c) => ({ id: c.id, name: councilShort(locale, c), note: held[c.id].agendas ? undefined : t.datesOnly })).sort((a, b) => a.name.localeCompare(b.name, locale))}
              followed={followed}
              words={{ find: t.findCouncil, none: t.noCouncil, chosen: t.chosen }}
            />
          </fieldset>
          <fieldset>
            <legend className="font-semibold">{t.topics}</legend>
            <p className="text-small text-ink-2">{t.topicsHint}</p>
            <div className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {TOPICS.map((tp) => (
                <label key={tp.slug} className="flex items-center gap-2">
                  <input type="checkbox" name="topic" value={tp.slug} defaultChecked={chosenTopics.has(tp.slug)} />
                  {topicName(locale, tp.slug)}
                </label>
              ))}
            </div>
          </fieldset>
          {/* Planning applications near a postcode are a Welsh-only feature (WALES_ONLY in src/proxy.ts), so the field is left out. */}
          <div>
            <label htmlFor="keywords" className="block font-semibold">
              {t.keywords}
            </label>
            <p className="measure-62 text-small text-ink-2">{t.keywordsHint}</p>
            <textarea
              id="keywords"
              name="keywords"
              rows={4}
              defaultValue={(current?.keywords ?? []).join("\n")}
              className="mt-2 w-full max-w-[28rem] rounded border border-rule-strong bg-bg px-3 py-2"
            />
          </div>
          {instantHint ? (
            <div>
              <label className="flex items-start gap-2 font-semibold">
                <input type="checkbox" name="instant" defaultChecked={current?.instant ?? false} className="mt-1.5" />
                {t.instant}
              </label>
              <p className="ml-6 measure-62 text-small text-ink-2">{instantHint}</p>
            </div>
          ) : (
            <p className="measure-62 text-ink-2">
              {selling.monitors ? m.sameDay : m.notOnSale} {selling.monitors && !current ? `${m.sameDayHow} ` : null}
              {selling.monitors && about ? <a href={about}>{m.sameDayMore}</a> : null}
            </p>
          )}
        </KeepingForm>
      )}
      {done ? null : (
        <div className="mt-4 text-small">
          <p className="measure-62 text-ink-2">
            {t.privacy} <Link href={href(locale, "/privacy")}>{t.privacyNotice}</Link>
          </p>
          {stop ? (
            <p className="mt-2">
              <a href={stop}>{t.stopLink}</a>
            </p>
          ) : null}
        </div>
      )}
      {current && ((MONITOR_PAYMENTS && active) || paying) ? (
        <MonitorPanel locale={locale} u={u} t={tok} following={current.councils} monitor={monitor} status={param(sp, "monitor")} selling={MONITOR_PAYMENTS && active} canChange={active} />
      ) : null}
      {current && briefings ? (
        <BriefingPanel locale={locale} u={u} t={tok} following={current.councils} account={briefings} soon={Boolean(process.env.GITHUB_DISPATCH_TOKEN)} status={param(sp, "briefing")} selling={active} />
      ) : null}
    </div>
  );
}
