import { FilterFields } from "@/components/filter-form";
import { href, type Locale } from "@/i18n/config";
import { walesMessages } from "@/i18n/messages/wales";

/** A plain GET form, so every search has a URL and works without JavaScript. */
export function SearchForm({
  locale,
  q = "",
  council,
  topic,
  id = "q",
  large = false,
  filters = false,
  counts,
}: {
  locale: Locale;
  q?: string;
  council?: string;
  topic?: string;
  id?: string;
  large?: boolean;
  /** Shows the council and topic pickers. Without them, a council or topic already chosen is kept out of sight. */
  filters?: boolean;
  /** How many results each council has, to show in the picker. */
  counts?: Map<string, number>;
}) {
  const t = walesMessages[locale].search;
  return (
    <form action={href(locale, "/search")} method="get" role="search" className="max-w-[40rem]">
      <label htmlFor={id} className={large ? "mb-2 block font-semibold" : "visually-hidden"}>
        {t.label}
      </label>
      <div className="flex">
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={q}
          className={`field rounded-r-none ${large ? "min-h-12 text-read" : ""}`}
          placeholder={t.placeholder}
          autoComplete="off"
          enterKeyHint="search"
        />
        {council && !filters ? <input type="hidden" name="council" value={council} /> : null}
        {topic && !filters ? <input type="hidden" name="topic" value={topic} /> : null}
        <button type="submit" className={`button rounded-l-none px-4 ${large ? "min-h-12" : ""}`}>
          {t.submit}
        </button>
      </div>
      {filters ? (
        <div className="mt-3 flex gap-2 sm:gap-3">
          <FilterFields locale={locale} id={id} council={council} topic={topic} counts={counts} compact />
        </div>
      ) : null}
    </form>
  );
}
