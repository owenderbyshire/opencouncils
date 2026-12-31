/**
 * Strings for share pictures and the Share this picture button. English only,
 * as the rest of OpenCouncils.
 */
import { defineMessages } from "../server";

const en = {
  siteLine: "What every council in the UK is deciding, in plain words",
  siteKey: "Each dot is a council in the colour of its largest party, filled where that party has a majority",
  sharePicture: "Share this picture",
  downloadPicture: "Download picture",
  copy: "Copy link",
  copied: "Link copied",
  meetingKicker: "{council}, {date}",
  meetingTitle: "{committee}: what was decided",
  meetingMore: "And {n} more",
  meetingVote: "{for} for, {against} against",
  meetingVoteAbstained: "{for} for, {against} against, {abstained} abstained",
  meetingAiLabel: "AI summary of the council's minutes",
  meetingSourceAi: "Source: the council's minutes. Summary written by AI from them; read the minutes to be sure.",
  meetingSourceRecorded: "Source: the council's own record of its decisions",
  meetingCta: "See what was decided",
  meetingPicture: "A picture of what was decided to share",
  meetingPictureAlt: "{committee}, {council}, {date}: what was decided.",
  councilPicture: "A picture of the council's seats by party",
  councilPictureAlt: "{council}: its seats by party",
  councilSource: "Seats: the council's own list, read on {date}",
  councilSourceYearly: "Seats: Open Council Data UK, after the May {year} elections",
  councilOtherGroups: "{n} other groups",
  councilNotGiven: "Empty or unknown",
  electionsLine: "{n} councils are due to hold an election on {date}",
  electionsKey: "Each dot is a council. Those voting are in the colour of the party with the most seats, filled where it has a majority.",
  electionsSource: "Elections: Democracy Club. Seats: the councils' own lists and Open Council Data UK. Last read on {date}.",
  /** Where a council is there because of data/curated/also-voting.ts. */
  electionsSourceAdded: "Elections: Democracy Club and the Government's timetable. Seats: the councils' own lists and Open Council Data UK. Last read on {date}.",
};

export const shareMessages = defineMessages({ en, cy: en });
