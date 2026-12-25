import Link from "next/link";
import type { MeetingRow } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { councilMessages } from "@/i18n/messages/council";
import { standingOf, typeOfMeeting, type MeetingStanding } from "@/lib/meeting-status";

type Row = Pick<MeetingRow, "date" | "cancelled" | "councilStatus" | "status" | "committeeEn" | "kind">;

/** How the meeting stands, or null where there is nothing to say. A date that has passed is no longer provisional. */
function standing(row: Row): (MeetingStanding & { kind: Exclude<MeetingStanding["kind"], "on"> }) | null {
  const s = standingOf(row.councilStatus, row.date);
  // A few councils say that a meeting is off in other words than its status.
  if (s.kind === "on") return row.cancelled ? { kind: "cancelled", day: null } : null;
  const settled = row.status !== "upcoming" && !row.cancelled && (s.kind === "provisional" || s.kind === "moved" || s.kind === "moved-from");
  return settled ? null : { ...s, kind: s.kind };
}

/** In a list: "Budget meeting", "Moved to 18 February 2027", "Provisional: the council hasn't confirmed this date". */
export function standingWords(locale: Locale, row: Row): string | null {
  const t = councilMessages[locale].meetings;
  const s = standing(row);
  const type = typeOfMeeting(row.councilStatus, row.committeeEn);
  const words = [type ? t.types[type] : null, s ? t.standing[s.kind].replace("{day}", s.day ? formatDate(locale, s.day) : "") : null].filter(Boolean);
  return words.length ? words.join(". ") : null;
}

/** On the meeting's own page, in sentences, with a link to the meeting on its new date where we hold it. */
export function MeetingStandingNote({ locale, row, movedTo }: { locale: Locale; row: Row & { councilId: string }; movedTo: { id: number; cancelled: boolean } | null }) {
  const t = councilMessages[locale].meeting;
  const s = standing(row);
  const type = typeOfMeeting(row.councilStatus, row.committeeEn);
  const about = !type || row.cancelled ? null : type === "extraordinary" || type === "reserve" ? t.types[type] : row.kind === "council" && (type === "budget" || type === "annual") ? t.councilTypes[type] : null;
  if (!s && !about) return null;
  return (
    <>
      {s ? (
        <p className="mt-4 measure-62 font-semibold">
          {t.standing[s.kind].replace("{day}", s.day ? formatDate(locale, s.day) : "")}
          {movedTo ? (
            <>
              {movedTo.cancelled ? ` ${t.movedOff} ` : " "}
              <Link href={href(locale, `/${row.councilId}/meetings/${movedTo.id}`)}>{t.movedPage}</Link>
            </>
          ) : null}
        </p>
      ) : null}
      {about ? <p className="mt-4 measure-62">{about}</p> : null}
    </>
  );
}
