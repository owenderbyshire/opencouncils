import "server-only";
import { ImageResponse } from "next/og";
import { electionDay } from "@/data/election-day";
import { partyBalanceRows, type PartyBalanceRow } from "@/data/party-balance";
import { absUrl, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { shareMessages } from "@/i18n/messages/share";
import type { ElectionDay } from "@/lib/also-voting";
import { votingCouncils } from "@/lib/voting-councils";
import { ELECTION_DAY } from "@data/curated/elections";
import { ACCENT, Brand, DotMap, INK, INK_2, LANDSCAPE, leadColour, loadFonts, PAPER, QUIET } from "./card";

/** How many councils vote, on how many nobody has a majority, and where: what the top of /elections says. */
export function electionCard(locale: Locale, day: ElectionDay, balances: PartyBalanceRow[]) {
  const t = shareMessages[locale];
  const { voting, held, leads, noMajority } = votingCouncils(day, balances);
  const n = (count: number) => formatNumber(locale, count);
  // Its three words stay on one line.
  const date = (d: string) => formatDate(locale, d).replace(/ /g, "\u00a0");
  const added = voting.some((c) => day.councils[c.id].added);
  // The latest day either was read.
  const asOf = [day.readAt.slice(0, 10), ...voting.map((c) => held.get(c.id)?.readOn ?? "")].sort().at(-1)!;
  const address = absUrl(locale, "/elections").replace(/^https?:\/\/(?:www\.)?/, "");
  return (
    <div lang={locale} style={{ width: "100%", height: "100%", display: "flex", justifyContent: "space-between", background: PAPER, color: INK, fontFamily: "Plex", padding: "48px 56px" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 690 }}>
        <Brand size={44} font={36} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: 62, lineHeight: 1.08 }}>{t.electionsLine.replace("{n}", n(voting.length)).replace("{date}", date(ELECTION_DAY))}</div>
          <div style={{ display: "flex", width: 96, height: 8, background: ACCENT, marginTop: 24 }} />
          {noMajority.length ? <div style={{ display: "flex", fontSize: 31, lineHeight: 1.3, marginTop: 22 }}>{electionDayMessages[locale].noMajority.replace("{n}", n(noMajority.length))}</div> : null}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: INK_2, fontWeight: 600 }}>{address}</div>
        <div style={{ display: "flex", fontSize: 16, lineHeight: 1.35, color: QUIET, marginTop: 10 }}>{(added ? t.electionsSourceAdded : t.electionsSource).replace("{date}", date(asOf))}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", width: 344 }}>
        {DotMap({
          height: 456,
          dot: (c) => {
            if (!leads.has(c.id)) return null;
            const lead = leads.get(c.id);
            return lead ? { colour: leadColour(lead), filled: lead.majority } : { colour: INK_2, filled: false };
          },
        })}
        <div style={{ display: "flex", fontSize: 16, lineHeight: 1.35, color: QUIET }}>{t.electionsKey}</div>
      </div>
    </div>
  );
}

/** The link preview for /elections. Null until the list of councils voting has been read. */
export async function electionPreview(locale: Locale): Promise<ImageResponse | null> {
  const [day, balances] = await Promise.all([electionDay(), partyBalanceRows()]);
  if (!day || day.date !== ELECTION_DAY) return null;
  return new ImageResponse(electionCard(locale, day, balances), {
    ...LANDSCAPE,
    fonts: await loadFonts(),
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
