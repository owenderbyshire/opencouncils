import Link from "next/link";
import { Brief, WebSource, type BriefLine } from "@/components/brief";
import { councilBrief } from "@/data/briefs";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { councilBriefMessages } from "@/i18n/messages/briefs";
import { COUNCIL_BRIEF_SECTIONS } from "@/lib/council-brief";
import { councilOverview } from "@/lib/reorg-claims";
import type { BriefPoint } from "@/lib/topic-brief";

/** Decisions newest first. The other sections stay as written: what matters most leads them. */
function inOrder(section: string, lines: BriefLine[]): BriefLine[] {
  return section === "recent" ? [...lines].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")) : lines;
}

/** The council's monthly overview (pipeline/jobs/council-briefs.ts): nothing until one has been written. */
export async function CouncilBrief({ locale, councilId }: { locale: Locale; councilId: string }) {
  const b = await councilBrief(councilId);
  if (!b) return null;
  const t = councilBriefMessages[locale];
  const c = councilOverview(councilId, b.content, b.createdAt.slice(0, 10));
  const sources = new Map(c.sources.map((s, i) => [s.id, { ...s, n: i + 1 }]));
  const line = (p: BriefPoint, dated: "record" | "upcoming" | null): BriefLine => {
    const cited = p.sources.map((id) => sources.get(id)).filter((s) => s !== undefined);
    // A decision carries the day it was taken; something coming up, the first day it is due.
    const days = dated ? cited.filter((s) => s.kind === dated && s.date).map((s) => s.date!).sort() : [];
    return { text: locale === "cy" ? p.cy : p.en, cites: cited.map((s) => s.n), date: (dated === "record" ? days.at(-1) : days[0]) ?? null, links: [] };
  };
  const dated = { priorities: null, recent: "record", watch: "upcoming" } as const;
  if (!c.summary && !COUNCIL_BRIEF_SECTIONS.some((k) => c[k].length)) return null;
  return (
    <Brief
      locale={locale}
      id="overview"
      title={t.title}
      lead={c.summary ? line(c.summary, null) : null}
      sections={COUNCIL_BRIEF_SECTIONS.map((k) => ({ title: t.sections[k], lines: inOrder(k, c[k].map((p) => line(p, dated[k]))) }))}
      note={t.note.replace("{month}", formatDate(locale, `${b.month}-01`, "month")).replace("{from}", formatDate(locale, c.recordsFrom))}
      sourcesLabel={t.sources}
      sources={[...sources.values()].map((s) => ({
        n: s.n,
        node:
          (s.kind === "record" || s.kind === "upcoming") && s.meetingId ? (
            <>
              <Link href={href(locale, `/${councilId}/meetings/${s.meetingId}`)}>{(s.kind === "record" ? t.meeting : t.agenda).replace("{date}", s.date ? formatDate(locale, s.date) : "")}</Link>
              <span className="text-ink-2" lang="en">
                {" "}
                {s.title}
              </span>
            </>
          ) : s.kind === "fact" ? (
            s.url ? (
              <a href={s.url} rel="noopener">
                {t.fact}
              </a>
            ) : (
              t.fact
            )
          ) : (
            <WebSource source={s} before={s.kind === "consultation" ? `${t.consultation}: ` : ""} />
          ),
      }))}
    />
  );
}
