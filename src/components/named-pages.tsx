import Link from "next/link";
import { queryString } from "@/components/pagination";
import { findNamed } from "@/data/names";
import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { councilMessages } from "@/i18n/messages/council";
import { walesMessages } from "@/i18n/messages/wales";
import { pickText } from "@/i18n/pick";
import { councilNamed, councilsNamed } from "@/lib/council-address";
import { councilPath, registerEntry } from "@/lib/register";
import { TOPICS, topicName } from "@/lib/topics";
import { hasName, isWholeName, typedName } from "@/lib/typed-name";

/** As many as each list names. Where more have the words, only those called exactly that are named, and the rest are counted. */
const MOST = 5;

interface NamedPage {
  name: string;
  path: string;
  /** Whether it is called exactly what was typed. */
  exact: boolean;
  /** Where somebody sits, or where a ward is. */
  of?: string;
}

/**
 * Above what a search found: the pages of ours that go by the words typed. Somebody who types a councillor's name wants
 * that page first, and then the papers that mention it. In one council only its own people and wards are looked for.
 */
export async function NamedPages({ locale, q, council }: { locale: Locale; q: string; council?: string }) {
  const t = walesMessages[locale].search;
  const found = await findNamed(q, council);
  const words = typedName(q);
  const place = (id: string) => registerEntry(id)?.short ?? id;
  const topics = council || !words.length ? [] : TOPICS.filter((x) => hasName(words, topicName(locale, x.slug), ""));
  const lists: Array<[string, NamedPage[]]> = [
    [t.councils, (council ? [] : councilsNamed(q)).map((c) => ({ name: c.name, path: councilPath(c.id), exact: c.id === councilNamed(q) }))],
    [
      t.councillors,
      (found?.councillors ?? []).map((p) => {
        const ward = p.mayor ? councilMessages[locale].councillors.mayor : pickText(locale, p.wardEn, p.wardCy).text;
        return { name: p.name, path: `/${p.councilId}/councillors/${p.id}`, of: [ward, place(p.councilId)].filter(Boolean).join(", "), exact: isWholeName(words, p.name) };
      }),
    ],
    [
      t.wards,
      (found?.wards ?? []).map((w) => {
        const name = pickText(locale, w.nameEn, w.nameCy).text;
        return { name, path: `/${w.councilId}/wards/${w.slug}`, of: place(w.councilId), exact: isWholeName(words, name) };
      }),
    ],
    [t.topics, topics.map((x) => ({ name: topicName(locale, x.slug), path: `/topics/${x.slug}`, exact: true }))],
  ];
  const given = lists.filter(([, all]) => all.length).map(([list, all]) => ({ list, all, pages: all.length > MOST ? all.filter((p) => p.exact).slice(0, MOST) : all }));
  if (!given.length) return null;
  return (
    <section aria-labelledby="pages" className="mb-6 border-b border-rule pb-4">
      <h2 id="pages" className="mb-2 font-sans text-small font-semibold">
        {t.pages}
      </h2>
      <dl className="space-y-2 text-small">
        {given.map(({ list, all, pages }) => (
          <div key={list} className="gap-x-4 sm:grid sm:grid-cols-[6.5rem_1fr]">
            <dt className="text-ink-2">{list}</dt>
            <dd>
              <ul className="flex flex-wrap gap-x-5 gap-y-1">
                {pages.map((p) => (
                  <li key={p.path}>
                    <Link href={href(locale, p.path)}>{p.name}</Link>
                    {p.of ? <span className="text-ink-2"> ({p.of})</span> : null}
                  </li>
                ))}
                {all.length > pages.length ? (
                  <li>
                    <Link href={`${href(locale, "/find")}${queryString({ name: q, council })}`}>
                      {(pages.length ? t.morePages : t.manyPages).replace("{n}", formatNumber(locale, all.length - pages.length))}
                    </Link>
                  </li>
                ) : null}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
