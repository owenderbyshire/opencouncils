import "server-only";
import { ImageResponse } from "next/og";
import { partyBalanceRows } from "@/data/party-balance";
import { absUrl, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { chamberSeats } from "@/lib/chamber";
import { councilPicture, ONE_COLUMN, type CouncilPicture, type PictureGroup } from "@/lib/council-picture";
import { councilPath } from "@/lib/register";
import { ACCENT, Brand, INK, INK_2, LANDSCAPE, loadFonts, PAPER, QUIET } from "./card";
import { PARTY_COLOURS } from "./party-colours";

const EMPTY = "#8f9aa5";
const WIDE = 508;

/** The council's seats as on its page (src/components/chamber.tsx): a dot each, and a ring where nobody is named. */
function Seats({ groups, total }: { groups: PictureGroup[]; total: number }) {
  const { seats, radius } = chamberSeats(total);
  const pad = radius * 1.4;
  const colours = groups.flatMap((g) => Array.from({ length: g.seats }, () => g.colour));
  return (
    <svg width={WIDE} height={(WIDE * (1 + pad * 2)) / (2 + pad * 2)} viewBox={`${-pad} ${-pad} ${2 + pad * 2} ${1 + pad * 2}`}>
      {seats.map((s, i) => {
        const id = colours[i];
        return id ? (
          <circle key={i} cx={s.x} cy={s.y} r={radius} fill={PARTY_COLOURS[id] ?? PARTY_COLOURS.ind} />
        ) : (
          <circle key={i} cx={s.x} cy={s.y} r={radius * 0.82} fill={PAPER} stroke={EMPTY} strokeWidth={radius * 0.32} />
        );
      })}
    </svg>
  );
}

function Line({ locale, group, small }: { locale: Locale; group: PictureGroup; small: boolean }) {
  const mark = group.colour ? { background: PARTY_COLOURS[group.colour] ?? PARTY_COLOURS.ind } : { border: `3px solid ${EMPTY}` };
  return (
    <div style={{ display: "flex", alignItems: "center", height: 32, fontSize: small ? 19 : 22 }}>
      <div style={{ display: "flex", flexShrink: 0, width: 15, height: 15, borderRadius: 999, marginRight: 11, ...mark }} />
      <div style={{ display: "flex", flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{group.label}</div>
      <div style={{ display: "flex", flexShrink: 0, marginLeft: 12, fontWeight: 600 }}>{formatNumber(locale, group.seats)}</div>
    </div>
  );
}

/** Every group by name, down one column or two, in the order they sit. */
function Key({ locale, groups }: { locale: Locale; groups: PictureGroup[] }) {
  const half = groups.length > ONE_COLUMN ? Math.ceil(groups.length / 2) : groups.length;
  const columns = [groups.slice(0, half), groups.slice(half)].filter((c) => c.length);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", width: WIDE, marginTop: 20 }}>
      {columns.map((c, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", width: columns.length > 1 ? 246 : WIDE }}>
          {c.map((g) => (
            <Line key={g.label} locale={locale} group={g} small={columns.length > 1} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function councilCard(locale: Locale, name: string, address: string, picture: CouncilPicture) {
  const size = name.length <= 24 ? 62 : name.length <= 40 ? 54 : 46;
  return (
    <div lang={locale} style={{ width: "100%", height: "100%", display: "flex", justifyContent: "space-between", background: PAPER, color: INK, fontFamily: "Plex", padding: "48px 56px" }}>
      <div style={{ display: "flex", flexDirection: "column", width: 536 }}>
        <Brand size={44} font={36} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          <div style={{ display: "flex", fontFamily: "Newsreader", fontSize: size, lineHeight: 1.08 }}>{name}</div>
          <div style={{ display: "flex", width: 96, height: 8, background: ACCENT, marginTop: 26 }} />
          {picture.balance ? <div style={{ display: "flex", fontSize: 28, lineHeight: 1.35, marginTop: 24 }}>{picture.balance}</div> : null}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: INK_2, fontWeight: 600 }}>{address}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: WIDE }}>
        <Seats groups={picture.groups} total={picture.seats} />
        <Key locale={locale} groups={picture.key} />
        <div style={{ display: "flex", fontSize: 17, lineHeight: 1.35, color: QUIET, marginTop: 16 }}>{picture.source}</div>
      </div>
    </div>
  );
}

/** The link preview for every page about a council: its name, who has most seats, and every seat by party, sourced and dated. Null where no seat's party is known. */
export async function councilPreview(locale: Locale, councilId: string): Promise<ImageResponse | null> {
  const row = (await partyBalanceRows()).find((r) => r.council === councilId);
  if (!row?.parties.length) return null;
  const address = absUrl(locale, councilPath(councilId)).replace(/^https?:\/\/(?:www\.)?/, "");
  return new ImageResponse(councilCard(locale, row.councilName, address, councilPicture(locale, row)), {
    ...LANDSCAPE,
    fonts: await loadFonts(),
    headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" },
  });
}
