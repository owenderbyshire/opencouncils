import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/page-header";
import { pipelineStatus } from "@/data/council";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { aboutMessages } from "@/i18n/messages/about";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { partsOf } from "@/lib/data-status";
import { pageMetadata } from "@/lib/metadata";
import { SITE } from "@/lib/site";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = aboutMessages[locale];
  return pageMetadata({ locale, path: "/about", title: t.title, description: t.lede });
}

export default async function AboutPage() {
  const locale = await getLocale();
  const t = aboutMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      {t.sections.map((s, i) => (
        <Section key={i} id={`s${i}`} title={s.title} className="border-t border-rule">
          <div className="prose-read">
            {s.body.map((p, j) => (
              <p key={j}>{p}</p>
            ))}
          </div>
        </Section>
      ))}
      <Section id="status" title={t.statusTitle} className="border-t border-rule">
        <p className="-mt-1 mb-4 text-small text-ink-2">{t.statusLede}</p>
        <Status locale={locale} />
      </Section>
      <Section id="source" title={t.sourceTitle} className="border-t border-rule">
        <div className="prose-read">
          {t.sourceBody.map((p, j) => (
            <p key={j}>{p}</p>
          ))}
          <p>
            {/* A plain link: the opt-out sets a cookie and answers with its own short page. */}
            <a href={`/api/site/no-source?lang=${locale}`}>{t.sourceOptOut}</a>
          </p>
        </div>
      </Section>
      <Section id="contact" title={t.contactTitle} className="border-t border-rule">
        <p className="prose-read">
          <Rich text={t.contactBody} values={{ email: SITE.contactEmail }} links={{ email: `mailto:${SITE.contactEmail}` }} />
        </p>
      </Section>
    </div>
  );
}

async function Status({ locale }: { locale: Locale }) {
  const t = aboutMessages[locale];
  const parts = partsOf(await pipelineStatus());
  if (!parts.length) return <p className="text-ink-2">{t.neverRun}</p>;
  return (
    <table className="data-table max-w-[40rem]">
      <thead>
        <tr>
          <th scope="col">{t.job}</th>
          <th scope="col">{t.lastRun}</th>
          <th scope="col">{t.result}</th>
        </tr>
      </thead>
      <tbody>
        {parts.map(({ part, on, result }) => (
          <tr key={part}>
            <td>{t.parts[part]}</td>
            <td>{on ? formatDate(locale, on, "short") : ""}</td>
            <td>{t.results[result]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
