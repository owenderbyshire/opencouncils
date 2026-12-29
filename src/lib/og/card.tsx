import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { leadOf, listCompositions } from "@/data/outside";
import { absUrl, type Locale } from "@/i18n/config";
import { shareMessages } from "@/i18n/messages/share";
import { CURRENT_COUNCILS, type RegisterEntry } from "@/lib/register";
import layout from "@data/curated/council-dots.json";
import { PARTY_COLOURS } from "./party-colours";

/**
 * Share pictures for OpenCouncils. The portrait size (1080 by 1350) fills a
 * phone's feed; the landscape size (1200 by 630) is the link preview. The
 * site card (siteCard) is the link preview for every page without a picture
 * of its own: every council as a dot in the colour of its largest party.
 */

export const PORTRAIT = { width: 1080, height: 1350 };
export const LANDSCAPE = { width: 1200, height: 630 };

export const PAPER = "#f7f5f0";
export const INK = "#1c2630";
export const INK_2 = "#4b5866";
export const QUIET = "#5b6773";
export const RULE = "#d8dde3";
/** The yellow, for fills only; ACCENT_STRONG (amber) where the accent sits like text. As in globals.css. */
export const ACCENT = "#e8b708";
export const ACCENT_STRONG = "#8a6500";
export const NOTE_BG = "#fbf0c4";

const OTHER = "#8a94a0";
const PLAIN = "#c3cad2";

type Font = { name: string; data: Buffer; weight: 400 | 600 | 500; style: "normal" };
let fonts: Promise<Font[]> | null = null;
export function loadFonts(): Promise<Font[]> {
  const dir = path.join(process.cwd(), "assets/og");
  const f = (file: string) => readFile(path.join(dir, file));
  fonts ??= Promise.all([f("ibm-plex-sans-400.ttf"), f("ibm-plex-sans-600.ttf"), f("newsreader-500.ttf")]).then(([p4, p6, n5]) => [
    { name: "Plex", data: p4, weight: 400, style: "normal" },
    { name: "Plex", data: p6, weight: 600, style: "normal" },
    { name: "Newsreader", data: n5, weight: 500, style: "normal" },
  ]);
  return fonts;
}

/** OpenCouncils' logo tile (src/app/icon.svg). */
function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <rect width="48" height="48" rx="12" fill={ACCENT} />
      <g transform="translate(8 8) scale(1.3333)" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 7.5 12 3l9 4.5" />
        <path d="M3 20h4M10 20h4M17 20h4" />
        <path d="M6 10v7.5M12 10v7.5M18 10v7.5" />
        <path d="M3 11h1.5M7.5 11h3M13.5 11h3M19.5 11h1.5" />
      </g>
    </svg>
  );
}

export function Brand({ size, font }: { size: number; font: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.32 }}>
      <Mark size={size} />
      <div style={{ fontFamily: "Newsreader", fontSize: font, display: "flex" }}>OpenCouncils</div>
    </div>
  );
}

const DOTS = layout.dots as unknown as Record<string, [number, number]>;

/** How a council is drawn: filled or as a ring, in a colour, or null for the small grey dot of a council the picture isn't about. */
type Dot = { colour: string; filled: boolean } | null;

/** Every council as a dot near its place on the map, as on the home page (src/components/control-dots.tsx). */
export function DotMap({ height, dot }: { height: number; dot: (c: RegisterEntry) => Dot }) {
  const r = layout.radius;
  return (
    <svg width={(height * layout.width) / layout.height} height={height} viewBox={`0 0 ${layout.width} ${layout.height}`}>
      {CURRENT_COUNCILS.map((c) => {
        const at = DOTS[c.id];
        if (!at) return null;
        const d = dot(c);
        if (!d) return <circle key={c.id} cx={at[0]} cy={at[1]} r={r - 2.6} fill={PLAIN} />;
        return d.filled ? (
          <circle key={c.id} cx={at[0]} cy={at[1]} r={r} fill={d.colour} />
        ) : (
          <circle key={c.id} cx={at[0]} cy={at[1]} r={r - 1} fill={PAPER} stroke={d.colour} strokeWidth="2" />
        );
      })}
    </svg>
  );
}

/** The colour of whoever has the most seats: the party's, or one grey for independents and local groups. */
export const leadColour = (lead: { partyId: string }) => PARTY_COLOURS[lead.partyId] ?? OTHER;

/**
 * Each council in the colour of its largest party: filled where that party
 * has a majority, a ring where it does not, plain where no party leads or
 * the balance is not held.
 */
async function largestParties() {
  const all = await listCompositions().catch(() => []);
  const byId = new Map(all.map((c) => [c.councilId, c]));
  return (c: RegisterEntry): Dot => {
    const comp = c.nation === "Northern Ireland" ? undefined : byId.get(c.id);
    const lead = comp ? leadOf(comp) : null;
    return lead ? { colour: leadColour(lead), filled: lead.majority } : { colour: PLAIN, filled: false };
  };
}

/**
 * The link preview for every page without its own picture: OpenCouncils, what it is for, and every council as a dot.
 * `kept` is for how many seconds a copy of it stands, at most a day of them in the reader's own browser.
 */
export async function siteCard(locale: Locale, kept = 604800): Promise<ImageResponse> {
  const t = shareMessages[locale];
  const address = absUrl(locale, "/").replace(/^https?:\/\//, "").replace(/\/$/, "");
  return new ImageResponse(
    <div lang={locale} style={{ width: "100%", height: "100%", display: "flex", background: PAPER, color: INK, fontFamily: "Plex", padding: "56px 72px" }}>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", paddingRight: 40 }}>
        <Brand size={72} font={64} />
        <div style={{ fontFamily: "Newsreader", fontSize: 50, lineHeight: 1.12, marginTop: 36, display: "flex" }}>{t.siteLine}</div>
        <div style={{ width: 96, height: 8, background: ACCENT, marginTop: 28, display: "flex" }} />
        <div style={{ fontSize: 22, color: QUIET, marginTop: 24, lineHeight: 1.35, display: "flex" }}>{t.siteKey}</div>
        <div style={{ fontSize: 26, color: INK_2, fontWeight: 600, marginTop: 14, display: "flex" }}>{address}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center" }}>{DotMap({ height: 518, dot: await largestParties() })}</div>
    </div>,
    { ...LANDSCAPE, fonts: await loadFonts(), headers: { "Cache-Control": `public, max-age=${Math.min(kept, 86400)}, s-maxage=${kept}` } },
  );
}
