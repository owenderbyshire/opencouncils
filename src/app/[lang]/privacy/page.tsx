import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/page-header";
import { oldAddressesDeletedSince } from "@/data/privacy";
import { formatDate } from "@/i18n/format";
import { NOTICE_LINKS, NOTICE_WRITTEN, privacyMessages } from "@/i18n/messages/privacy";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = privacyMessages[locale];
  return pageMetadata({ locale, path: "/privacy", title: t.title, description: t.description });
}

export default async function PrivacyPage() {
  const locale = await getLocale();
  const t = privacyMessages[locale];
  const since = await oldAddressesDeletedSince();
  const updated = since && since > NOTICE_WRITTEN ? since : NOTICE_WRITTEN;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={<Rich text={t.updated} values={{ date: formatDate(locale, updated) }} />} />
      {(since ? t.thirtyDays : t.untilAsked).map((s) => (
        <Section key={s.id} id={s.id} title={s.title} className="border-t border-rule">
          <div className="prose-read space-y-[0.85em]">
            {s.body.map((block, i) =>
              typeof block === "string" ? (
                <p key={i}>
                  <Rich text={block} links={NOTICE_LINKS} />
                </p>
              ) : (
                <ul key={i} className="list-disc space-y-2 pl-5">
                  {block.map((point) => (
                    <li key={point}>
                      <Rich text={point} links={NOTICE_LINKS} />
                    </li>
                  ))}
                </ul>
              ),
            )}
          </div>
        </Section>
      ))}
    </div>
  );
}
