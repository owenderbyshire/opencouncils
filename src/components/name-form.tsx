import { href, type Locale } from "@/i18n/config";
import { ukMessages } from "@/i18n/messages/uk";
import { walesMessages } from "@/i18n/messages/wales";

/** Beside the postcode form: a councillor or a ward by name. A GET form as well, so it works without JavaScript. */
export function NameForm({ locale, value = "" }: { locale: Locale; value?: string }) {
  const t = ukMessages[locale].find;
  return (
    <form action={href(locale, "/find")} method="get" className="w-full max-w-[24rem]">
      <label htmlFor="name" className="mb-1.5 block text-small font-semibold">
        {t.byName}
      </label>
      <div className="flex">
        <input id="name" name="name" defaultValue={value} className="field rounded-r-none" placeholder={t.namePlaceholder} autoComplete="off" maxLength={80} />
        <button type="submit" className="button button-quiet rounded-l-none border-l-0 px-4">
          {walesMessages[locale].find.submit}
        </button>
      </div>
    </form>
  );
}
