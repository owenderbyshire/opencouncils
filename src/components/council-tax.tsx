import { RangeStrip } from "@/components/charts";
import { Section } from "@/components/page-header";
import { councilTax } from "@/data/council-tax";
import type { Locale } from "@/i18n/config";
import { formatMoney, formatNumber } from "@/i18n/format";
import { councilTaxMessages } from "@/i18n/messages/council-tax";

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** "2026-27" as the publishers write it: "2026 to 2027". */
const years = (y: string) => y.replace(/^(\d{2})(\d{2})-(\d{2})$/, (_, c, a, b) => `${c}${a} to ${Number(b) < Number(a) ? Number(c) + 1 : c}${b}`);

/** A rate in pounds for each pound, as pence: 0.004492 gives "0.4492p". */
const pence = (n: number) => `${(n * 100).toFixed(4)}p`;

/** One bar in two parts, the first filled: the part of a whole that one body sets. The figures are given in words beside it. */
function Split({ first, second, label }: { first: number; second: number; label: string }) {
  const share = Math.max(0, Math.min(100, (first / (first + second)) * 100));
  return (
    <div className="flex h-3 w-full max-w-[20rem] overflow-hidden rounded-sm bg-rule" role="img" aria-label={label}>
      <span className="h-full bg-accent" style={{ width: `${share}%` }} />
    </div>
  );
}

/**
 * What households pay the council this year, from the government's own tables
 * (pipeline/jobs/council-tax.ts): the figure large, where it sits among the
 * other councils of its kind, and the part the council sets itself. Northern
 * Ireland's rates are a different measure and are shown in their own terms.
 * Left out when nothing is held for the council.
 */
export async function CouncilTax({ locale, councilId, name, short }: { locale: Locale; councilId: string; /** "Camden Council". */ name: string; /** "Camden". */ short: string }) {
  const d = await councilTax(councilId);
  if (!d) return null;
  const t = councilTaxMessages[locale];
  const money = (n: number) => formatMoney(locale, n, 2);
  const whole = (n: number) => formatMoney(locale, n, 0);

  if (d.measure === "rates") {
    const year = d.year ? years(d.year) : "";
    return (
      <Section id="council-tax" title={t.titleRates} className="border-t border-rule">
        <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
          <div>
            <p className="text-small text-ink-2">{fill(t.ratesLabel, { name, year })}</p>
            <p className="mt-2 font-serif text-[2.25rem] leading-none">
              {pence(d.district)} <span className="font-sans text-small text-ink-2">{t.ratesUnit}</span>
            </p>
            <div className="mt-4">
              <Split first={d.district} second={d.regional} label={fill(t.ratesBar, { district: pence(d.district), regional: pence(d.regional) })} />
              <dl className="mt-2 grid max-w-[20rem] grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-small">
                <dt className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" aria-hidden="true" />
                  {t.district}
                </dt>
                <dd className="tabular-nums">{pence(d.district)}</dd>
                <dt className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm bg-rule" aria-hidden="true" />
                  {t.regional}
                </dt>
                <dd className="tabular-nums">{pence(d.regional)}</dd>
              </dl>
            </div>
          </div>
          <figure className="m-0">
            <figcaption className="mb-2 text-small font-semibold">{fill(t.amongRates, { n: formatNumber(locale, d.among.length) })}</figcaption>
            <RangeStrip
              values={d.among}
              mine={d.district}
              wales={null}
              format={pence}
              mineLabel={short}
              walesLabel=""
              otherLabel={t.other}
              summary={fill(t.summary, { name: short, v: pence(d.district), n: d.among.length, min: pence(Math.min(...d.among)), max: pence(Math.max(...d.among)) })}
            />
          </figure>
        </div>
        <p className="mt-4 max-w-[64ch] text-small text-ink-2">{t.ratesHelp}</p>
        <p className="mt-2 text-small">
          <a href={d.page} rel="noopener">
            {fill(t.ratesSource, { year })}
          </a>
          <span className="text-ink-2"> {t.ratesSourceBy}</span>
        </p>
      </Section>
    );
  }

  const lead = d.area ?? d.own;
  if (lead === null) return null;
  const billing = d.area !== null;
  const change =
    d.ownChange === null ? null : d.ownChange === 0 ? t.same : fill(d.ownChange > 0 ? t.up : t.down, { pct: `${formatNumber(locale, Math.abs(d.ownChange), 2)}%` });
  const v = { name, short, year: years(d.year), n: formatNumber(locale, d.among.length) };
  const wales = d.nation === "Wales";
  const pct = (n: number) => `${formatNumber(locale, Math.abs(n), 2)}%`;
  return (
    <Section id="council-tax" title={t.title} className="border-t border-rule">
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <div>
          <p className="text-small text-ink-2">{fill(billing ? t.areaLabel : t.ownLabel, v)}</p>
          <p className="mt-2 font-serif text-[2.75rem] leading-none tabular-nums">{money(lead)}</p>
          {billing && d.own !== null ? (
            <div className="mt-4">
              <Split first={d.own} second={Math.max(0, d.area! - d.own)} label={fill(t.ownBar, { name, own: money(d.own), area: money(d.area!) })} />
              <p className="mt-2 max-w-[44ch] text-small">
                {fill(t.ownOf, { name, own: money(d.own) })}
                {d.ownChange === null ? "" : ` ${d.ownChange === 0 ? t.ownSame : fill(d.ownChange > 0 ? t.ownUp : t.ownDown, { pct: pct(d.ownChange) })}`}
              </p>
              <p className="mt-1 max-w-[44ch] text-small text-ink-2">{wales ? t.ownOfRestWales : t.ownOfRest}</p>
              {d.areaChange !== null ? <p className="mt-2 max-w-[44ch] text-small">{d.areaChange === 0 ? t.areaSame : fill(d.areaChange > 0 ? t.areaUp : t.areaDown, { pct: pct(d.areaChange) })}</p> : null}
            </div>
          ) : !billing && change ? (
            <p className="mt-3 text-small">{change}.</p>
          ) : null}
        </div>
        <figure className="m-0">
          <figcaption className="mb-2 text-small font-semibold">{fill(wales ? t.amongWales : billing ? t.among : t.amongCounties, v)}</figcaption>
          <RangeStrip
            values={d.among}
            mine={lead}
            wales={d.average}
            format={whole}
            mineLabel={short}
            walesLabel={wales ? t.averageWales : t.average}
            otherLabel={t.other}
            summary={
              fill(t.summary, { name: short, v: money(lead), n: d.among.length, min: whole(Math.min(...d.among)), max: whole(Math.max(...d.among)) }) +
              (d.average !== null ? fill(wales ? t.summaryAverageWales : t.summaryAverage, { w: whole(d.average) }) : "")
            }
          />
        </figure>
      </div>
      <p className="mt-4 max-w-[64ch] text-small text-ink-2">{wales ? t.areaHelpWales : billing ? t.areaHelp : t.ownHelp}</p>
      <p className="mt-2 text-small">
        <a href={d.page} rel="noopener">
          {fill(wales ? t.sourceWales : t.source, { year: years(d.year) })}
        </a>
        <span className="text-ink-2"> {wales ? t.sourceByWales : t.sourceBy}</span>
      </p>
    </Section>
  );
}
