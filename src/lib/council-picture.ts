import type { Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { shareMessages } from "@/i18n/messages/share";
import { balanceWords } from "./balance-words";
import { balanceOf } from "./largest-group";
import type { PartyBalance } from "./party-balance";
import { partyName } from "./parties";
import { NO_PARTY, seatGroups, type PartySeatsRow } from "./seats";

/** One group on a council's picture, left to right as its members sit. */
export interface PictureGroup {
  label: string;
  seats: number;
  /** Our id for the party, "ind" for independents and local groups, or null for seats nobody is given for. */
  colour: string | null;
}

export interface CouncilPicture {
  seats: number;
  /** Every group: what is drawn. */
  groups: PictureGroup[];
  /** What is named beside the drawing: the same groups, with local groups counted together where there isn't room to name them all. */
  key: PictureGroup[];
  /** Who has the most seats, or null where that isn't certain. */
  balance: string | null;
  /** Where the seats come from, and when. */
  source: string;
}

/** As many groups as there is room to name one under another. More than that go in two columns, without room for the names of local groups. */
export const ONE_COLUMN = 6;

/** What a council's picture shows of its seats, by the same rule as the open data (./party-balance.ts). */
export function councilPicture(locale: Locale, b: PartyBalance): CouncilPicture {
  const t = shareMessages[locale];
  const rows: PartySeatsRow[] = b.parties.map((p) => ({ partyId: p.partyId, label: p.partyId ? null : p.party, seats: p.seats }));
  // The yearly count puts independents and local groups together, under a name of its own.
  const independents = b.parties.find((p) => p.partyId === "ind")?.party ?? null;
  const named = seatGroups(rows, b.seats).groups.map((g) => ({
    label: g.partyId === "ind" && independents ? independents : partyName(locale, g.partyId, g.label),
    seats: g.seats,
    colour: g.kind === "local" ? "ind" : g.partyId,
    local: g.kind === "local",
  }));
  const empty = b.notGiven ? [{ label: t.councilNotGiven, seats: b.notGiven, colour: null, local: false }] : [];
  const all = [...named, ...empty];
  const local = named.filter((g) => g.local);
  const together = all.length > ONE_COLUMN && local.length > 1;
  const first = all.findIndex((g) => g.local);
  const key = together
    ? [
        ...all.slice(0, first),
        { label: t.councilOtherGroups.replace("{n}", formatNumber(locale, local.length)), seats: local.reduce((n, g) => n + g.seats, 0), colour: "ind", local: true },
        ...all.slice(first).filter((g) => !g.local),
      ]
    : all;
  const plain = ({ label, seats, colour }: PictureGroup): PictureGroup => ({ label, seats, colour });
  // A seat with nobody named for it could be anyone's, so it counts against calling a group the largest.
  const top = balanceOf([...rows, ...(b.notGiven ? [{ partyId: null, label: NO_PARTY, seats: b.notGiven }] : [])], b.seats);
  // "Independent or other" isn't one group.
  const certain = top && !(b.source !== "council" && top.kind === "largest" && top.partyId === "ind");
  return {
    seats: b.seats,
    groups: all.map(plain),
    key: key.map(plain),
    balance: certain ? balanceWords(locale, top) : null,
    source: b.source === "council" && b.readOn ? t.councilSource.replace("{date}", formatDate(locale, b.readOn)) : t.councilSourceYearly.replace("{year}", String(b.year)),
  };
}
