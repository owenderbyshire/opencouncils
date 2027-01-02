import { EDAU_UK_PRIVACY, EDAU_UK_TEAMS, EDAU_UK_WEEK_SIGNUP } from "@/lib/edau-uk";
import type { Locale } from "@/i18n/config";
import { edauUkBandMessages } from "@/i18n/messages/edau-uk-band";
import { DwellForm } from "./edau-uk-dwell";

/** Edau's mark: the woven grid on a navy tile, as on edau.uk. Decorative; the name beside it is the label. */
export function EdauMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
      <rect width="28" height="28" rx="6" fill="#16294d" />
      <path d="M10 6v16M18 6v16M6 10h16M6 18h16" stroke="#dbe6ff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * The family's footer band, copied from OpenSenedd's and pointed at Edau UK: a one-field form for Edau UK's free Monday
 * email, "This week across the UK", and beside it a box that points readers to Edau UK.
 *
 * The browser posts the address straight to Edau UK (the same sign-up as on edau.uk/this-week), which sends a
 * confirmation email before anything else, so this site never receives, logs or stores the address. The content
 * security policy in next.config.ts has to name Edau UK's host for the browser to send it.
 */
export function EdauUkBand({ locale }: { locale: Locale }) {
  const T = edauUkBandMessages[locale];
  return (
    <section aria-labelledby="week-signup-title" className="border-b border-rule">
      <div className="container-page grid gap-6 py-8 text-small text-ink-2 md:grid-cols-[3fr_2fr] md:gap-10">
        <div className="max-w-[40rem]">
          <h2 id="week-signup-title" className="text-h4 text-ink">
            {T.title}
          </h2>
          <p className="mt-1">{T.lede}</p>
          <DwellForm action={EDAU_UK_WEEK_SIGNUP} className="mt-4">
            <input type="hidden" name="lang" value="en" />
            <label htmlFor="week-signup-email" className="block font-semibold text-ink">
              {T.emailLabel}
            </label>
            <div className="mt-1 flex flex-wrap gap-2">
              <input id="week-signup-email" type="email" name="email" required maxLength={254} autoComplete="email" inputMode="email" className="field min-w-0 flex-1 basis-[14rem]" />
              <button type="submit" className="button">
                {T.button}
              </button>
            </div>
            {/* Hidden from people; programs fill it in, and Edau UK then sends nothing. */}
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <label>
                {T.honeypot}
                <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <p className="mt-2 text-meta text-ink-3">
              {T.note}{" "}
              <a href={EDAU_UK_PRIVACY} rel="noopener">
                {T.privacy}
              </a>
            </p>
          </DwellForm>
        </div>
        <aside aria-labelledby="edau-tile-title" className="self-start rounded-md border border-rule p-5">
          <p className="flex items-center gap-2">
            <EdauMark />
            <span className="font-serif text-h4 text-ink">Edau UK</span>
          </p>
          <p id="edau-tile-title" className="mt-3 font-semibold text-ink">
            {T.edauTitle}
          </p>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {T.edauSources.map((s) => (
              <li key={s} className="rounded-full border border-rule px-3 py-0.5 text-meta text-ink-2">
                {s}
              </li>
            ))}
          </ul>
          <p className="mt-4">
            <a href={EDAU_UK_TEAMS} rel="noopener" className="font-semibold text-ink">
              {T.teamsLink}
            </a>
          </p>
        </aside>
      </div>
    </section>
  );
}
