import "server-only";
import { ImageResponse } from "next/og";
import { getMeeting } from "@/data/council";
import { absUrl, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { shareMessages } from "@/i18n/messages/share";
import { committeeName } from "@/lib/committees";
import { councilName, liveCouncil } from "@/lib/councils";
import { meetingLines, type MeetingLine } from "@/lib/meeting-picture";
import { ACCENT, ACCENT_STRONG, Brand, INK, INK_2, LANDSCAPE, loadFonts, NOTE_BG, PAPER, PORTRAIT, QUIET, RULE } from "./card";

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 15)).replace(/[,;:.\s]+$/, "")}…`;
}

function Line({ n, line, size, vote, detail }: { n: number; line: MeetingLine; size: number; vote: string | null; detail: boolean }) {
  return (
    <div style={{ display: "flex", gap: size * 0.6, alignItems: "flex-start", paddingTop: size * 0.5, paddingBottom: size * 0.5, borderTop: `2px solid ${RULE}`, flexShrink: 0 }}>
      <div style={{ display: "flex", flexShrink: 0, width: size * 1.3, height: size * 1.3, borderRadius: 999, background: ACCENT, color: INK, fontSize: size * 0.7, fontWeight: 600, alignItems: "center", justifyContent: "center", marginTop: size * 0.05 }}>
        {n}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        <div lang={line.lang} style={{ display: "flex", fontFamily: "Newsreader", fontSize: size, lineHeight: 1.18 }}>
          {line.text}
        </div>
        {detail && line.outcome ? (
          <div lang={line.outcome.lang} style={{ display: "flex", fontSize: size * 0.62, color: INK_2, lineHeight: 1.35, marginTop: size * 0.2 }}>
            {clip(line.outcome.text, 150)}
          </div>
        ) : null}
        {vote ? (
          <div style={{ display: "flex", alignSelf: "flex-start", fontSize: size * 0.58, fontWeight: 600, color: INK, marginTop: size * 0.25, border: `2px solid ${RULE}`, borderRadius: 999, padding: `${size * 0.08}px ${size * 0.4}px` }}>
            {vote}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * A meeting's share picture: what it decided, as the checked AI summary's
 * headlines (labelled AI on the picture) or, with no summary of it, the titles
 * of the items the council recorded a decision on. Null when there is nothing
 * decided to show.
 */
export async function meetingPicture(locale: Locale, councilId: string, id: number, format: "portrait" | "landscape") {
  const c = liveCouncil(councilId);
  if (!c || !Number.isSafeInteger(id) || id <= 0) return null;
  const m = await getMeeting(c.id, id);
  if (!m) return null;
  const pick = meetingLines(locale, m);
  if (!pick) return null;
  const t = shareMessages[locale];
  const committee = committeeName(locale, m.committeeEn, m.committeeCy);
  const kicker = t.meetingKicker.replace("{council}", councilName(locale, c)).replace("{date}", formatDate(locale, m.date));
  const title = t.meetingTitle.replace("{committee}", committee.text);
  const source = pick.from === "summary" ? t.meetingSourceAi : t.meetingSourceRecorded;
  const label = pick.from === "summary" ? t.meetingAiLabel : null;
  const address = absUrl(locale, `/${c.id}/meetings/${m.id}`).replace(/^https?:\/\//, "");
  const headers = { "Cache-Control": "public, max-age=3600, s-maxage=86400" };
  const max = format === "portrait" ? 4 : 3;
  const shown = pick.lines.slice(0, max).map((l) => ({ ...l, text: clip(l.text, format === "portrait" ? 110 : 80) }));
  const more = pick.lines.length - shown.length;
  const voteText = (l: MeetingLine) =>
    l.vote
      ? (l.vote.abstained ? t.meetingVoteAbstained : t.meetingVote)
          .replace("{for}", formatNumber(locale, l.vote.for))
          .replace("{against}", formatNumber(locale, l.vote.against))
          .replace("{abstained}", formatNumber(locale, l.vote.abstained ?? 0))
      : null;
  const moreText = more > 0 ? t.meetingMore.replace("{n}", formatNumber(locale, more)) : null;

  if (format === "landscape") {
    return new ImageResponse(
      <div lang={locale} style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK, fontFamily: "Plex", padding: "44px 56px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Brand size={40} font={32} />
          {label ? <div style={{ display: "flex", fontSize: 18, background: NOTE_BG, color: INK_2, padding: "6px 14px", borderRadius: 999 }}>{label}</div> : null}
        </div>
        <div style={{ marginTop: 24, fontSize: 22, color: ACCENT_STRONG, fontWeight: 600, display: "flex" }}>{kicker}</div>
        <div lang={committee.lang} style={{ fontFamily: "Newsreader", fontSize: 44, lineHeight: 1.1, marginTop: 4, marginBottom: 14, display: "flex" }}>{title}</div>
        {shown.map((l, i) => (
          <Line key={i} n={i + 1} line={l} size={26} vote={voteText(l)} detail={false} />
        ))}
        <div style={{ flex: 1, display: "flex" }} />
        <div style={{ display: "flex", fontSize: 18, color: QUIET }}>{[moreText, source].filter(Boolean).join(". ")}</div>
      </div>,
      { ...LANDSCAPE, fonts: await loadFonts(), headers },
    );
  }
  // Satori squeezes what doesn't fit, so measure roughly and drop the outcome
  // sentences (then shrink the type) until the list fits above the footer.
  const titleSize = title.length > 28 ? 58 : 70;
  const titleRows = Math.ceil(title.length / (titleSize === 70 ? 24 : 29));
  const room = 1350 - 144 - 56 - 88 - titleRows * titleSize * 1.08 - 30 - 130 - (label ? 70 : 0) - (moreText ? 60 : 0);
  const rows = (text: string, perRow: number) => Math.ceil(text.length / perRow);
  const need = (size: number, withDetail: boolean) =>
    shown.reduce((h, l) => {
      const head = rows(l.text, Math.floor(840 / (size * 0.47))) * size * 1.18;
      const out = withDetail && l.outcome ? rows(clip(l.outcome.text, 150), Math.floor(840 / (size * 0.62 * 0.52))) * size * 0.62 * 1.35 + size * 0.2 : 0;
      const vote = l.vote ? size * 1.1 : 0;
      return h + head + out + vote + size + 2;
    }, 0);
  const [size, detail] = ([[38, true], [34, true], [38, false], [34, false], [30, false]] as const).find(([z, d]) => need(z, d) <= room) ?? [30, false];
  return new ImageResponse(
    <div lang={locale} style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAPER, color: INK, fontFamily: "Plex", padding: "72px 80px" }}>
      <Brand size={56} font={40} />
      <div style={{ marginTop: 52, fontSize: 30, color: ACCENT_STRONG, fontWeight: 600, display: "flex", flexShrink: 0 }}>{kicker}</div>
      <div lang={committee.lang} style={{ fontFamily: "Newsreader", fontSize: titleSize, lineHeight: 1.08, marginTop: 10, marginBottom: 30, letterSpacing: "-0.01em", display: "flex", flexShrink: 0 }}>{title}</div>
      {shown.map((l, i) => (
        <Line key={i} n={i + 1} line={l} size={size} vote={voteText(l)} detail={detail} />
      ))}
      {moreText ? <div style={{ display: "flex", fontSize: 26, color: INK_2, borderTop: `2px solid ${RULE}`, paddingTop: 18 }}>{moreText}</div> : null}
      {label ? (
        <div style={{ display: "flex", flexShrink: 0, alignSelf: "flex-start", marginTop: 22, fontSize: 23, background: NOTE_BG, color: INK_2, padding: "8px 18px", borderRadius: 999 }}>{label}</div>
      ) : null}
      <div style={{ flex: 1, display: "flex" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `2px solid ${RULE}`, paddingTop: 26, gap: 24, flexShrink: 0 }}>
        <div style={{ fontSize: 23, color: QUIET, lineHeight: 1.4, maxWidth: 470, display: "flex" }}>{source}</div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: INK, color: "#ffffff", borderRadius: 999, padding: "16px 28px" }}>
          <div style={{ fontWeight: 600, fontSize: 25, display: "flex" }}>{t.meetingCta}</div>
          <div style={{ fontSize: 19, color: "#c9d3de", display: "flex" }}>{address}</div>
        </div>
      </div>
    </div>,
    { ...PORTRAIT, fonts: await loadFonts(), headers },
  );
}
