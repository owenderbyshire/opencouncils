import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { reorgAreaOf, successorsOf } from "@/lib/reorganisation";

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

/** What reorganisation means for one council, in a line; nothing where none is planned. */
export function ReorgLine({ locale, councilId }: { locale: Locale; councilId: string }) {
  const t = ukMessages[locale].reorg.line;
  const area = reorgAreaOf(councilId);
  if (!area) return null;
  const names = successorsOf(area, councilId).map((c) => c.name);
  const listed = formatList(locale, names);
  const one = names.length === 1;
  const words = area.workingNames ? (one ? t.oneFor : t.severalFor) : one ? t.oneNamed : t.severalNamed;
  const councils = fill(names.length > 3 ? t.several : words, { n: names.length, names: listed });
  const month = formatDate(locale, area.start, "month");
  const [text, link] = area.unchanged.includes(councilId)
    ? [t.unchanged, t.planLink]
    : area.stage === "confirmed"
      ? [fill(t.confirmed, { councils: listed, date: formatDate(locale, area.start) }), t.confirmedLink]
      : area.stage === "proposed"
        ? [fill(t.proposed, { councils, month }), t.planLink]
        : [fill(t.review, { area: area.area, month }), t.reviewLink];
  return (
    <p className="mt-2 measure-62 text-small text-pretty text-ink-2">
      {text} <Link href={`${href(locale, "/reorganisation")}#${area.id}`}>{link}</Link>
    </p>
  );
}
