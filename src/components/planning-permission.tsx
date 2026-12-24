import { SplitBar } from "@/components/charts";
import { Section } from "@/components/page-header";
import { planningOf } from "@/data/planning-guide";
import type { Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { planningPermissionMessages } from "@/i18n/messages/planning-permission";

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/** Under this many decisions a share says little, so only the counts are given. */
const FEW = 30;

/**
 * What the council decided on planning in its nation's official year, and the way to its page in the planning guide
 * (planning.edau.uk). Left out where the guide has no page for the council: counties, and most of Scotland so far.
 */
export async function PlanningPermission({ locale, councilId }: { locale: Locale; councilId: string }) {
  const d = await planningOf(councilId);
  if (!d) return null;
  const t = planningPermissionMessages[locale];
  const n = (v: number) => formatNumber(locale, v);
  const y = d.year;
  const total = y ? y.approved + y.refused : 0;
  return (
    <Section id="planning" title={t.title} className="border-t border-rule">
      <div className="grid gap-x-10 gap-y-8 md:grid-cols-2">
        {y ? (
          <div>
            <p className="text-small text-pretty text-ink-2">{fill(t.label, { month: formatDate(locale, y.to, "month") })}</p>
            <p className="mt-3 font-serif text-[2.25rem] leading-none tabular-nums">{fill(t.of, { approved: n(y.approved), total: n(total) })}</p>
            {total >= FEW ? <p className="mt-3 text-small">{fill(t.share, { share: y.share, nation: y.nation, average: y.nationShare })}</p> : null}
            <div className="mt-4 max-w-[28rem]">
              <SplitBar
                parts={[
                  { key: "approved", label: t.approved, value: y.approved, text: n(y.approved) },
                  { key: "refused", label: t.refused, value: y.refused, text: n(y.refused) },
                ]}
              />
            </div>
            <p className="mt-4 text-small text-ink-2">
              {t.sourceFrom}{" "}
              <a href={y.page} rel="noopener">
                {y.source}
              </a>
              . {t.withdrawn}
            </p>
          </div>
        ) : null}
        <div className="max-w-[30rem]">
          <p className="text-small font-semibold">{t.before}</p>
          <p className="mt-2">{fill(t.guide, { shows: d.shows })}</p>
          <p className="mt-3">
            <a href={d.url} rel="noopener" className="font-semibold">
              {fill(t.link, { where: d.where })}
            </a>
          </p>
        </div>
      </div>
    </Section>
  );
}
