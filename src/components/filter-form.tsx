import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { walesMessages } from "@/i18n/messages/wales";
import { councilShort, LIVE_COUNCILS } from "@/lib/councils";
import { TOPICS } from "@/lib/topics";

/**
 * The council and topic pickers and their button, for a form to hold with its other fields.
 * With `counts`, each council shows how many results it has, and one with none is left out.
 * `compact` keeps them on one line, at phone width too: the pickers' first options say what they are.
 */
export function FilterFields({
  locale,
  id,
  council,
  topic,
  showTopic = true,
  counts,
  compact = false,
}: {
  locale: Locale;
  id: string;
  council?: string;
  topic?: string;
  showTopic?: boolean;
  counts?: Map<string, number>;
  compact?: boolean;
}) {
  const t = walesMessages[locale].filter;
  const councils = LIVE_COUNCILS.filter((c) => !counts || counts.has(c.id) || c.id === council).sort((a, b) => councilShort(locale, a).localeCompare(councilShort(locale, b), locale));
  const topics = [...TOPICS].sort((a, b) => a[locale].localeCompare(b[locale], locale));
  const box = compact ? "min-w-0 flex-1" : undefined;
  const label = compact ? "visually-hidden" : "mb-1 block text-small font-semibold";
  const select = compact ? "field h-full px-1.5 sm:px-3" : "field min-w-[min(14rem,100%)]";
  return (
    <>
      <div className={box}>
        <label htmlFor={`${id}-council`} className={label}>
          {t.council}
        </label>
        <select id={`${id}-council`} name="council" defaultValue={council ?? ""} className={select}>
          <option value="">{t.allCouncils}</option>
          {councils.map((c) => (
            <option key={c.id} value={c.id}>
              {counts ? `${councilShort(locale, c)} (${formatNumber(locale, counts.get(c.id) ?? 0)})` : councilShort(locale, c)}
            </option>
          ))}
        </select>
      </div>
      {showTopic ? (
        <div className={box}>
          <label htmlFor={`${id}-topic`} className={label}>
            {t.topic}
          </label>
          <select id={`${id}-topic`} name="topic" defaultValue={topic ?? ""} className={select}>
            <option value="">{t.allTopics}</option>
            {topics.map((x) => (
              <option key={x.slug} value={x.slug}>
                {x[locale]}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <button type="submit" className={compact ? "button button-quiet" : "button"}>
        {t.show}
      </button>
    </>
  );
}

/**
 * Council and topic pickers as a plain GET form, so every filtered view has
 * a URL and works without JavaScript. Hidden fields carry other settings.
 */
export function FilterForm({
  locale,
  path,
  council,
  topic,
  showTopic = true,
  hidden = {},
  anchor,
}: {
  locale: Locale;
  path: string;
  council?: string;
  topic?: string;
  showTopic?: boolean;
  hidden?: Record<string, string | undefined>;
  /** The id of the part of the page that holds the list, where the list isn't at the top: the answer opens there. */
  anchor?: string;
}) {
  return (
    <form action={href(locale, path) + (anchor ? `#${anchor}` : "")} method="get" className="flex flex-wrap items-end gap-3">
      <FilterFields locale={locale} id={path} council={council} topic={topic} showTopic={showTopic} />
      {Object.entries(hidden).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
    </form>
  );
}
