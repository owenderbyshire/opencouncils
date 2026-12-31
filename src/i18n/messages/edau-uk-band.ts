/**
 * The footer band that points readers to Edau UK (src/components/edau-uk-band.tsx): its free Monday email and its page
 * for teams. English only: Edau UK is English only and OpenCouncils serves no Welsh pages, so the Welsh entries repeat
 * the English to satisfy the type. Nothing here gives a price: Edau UK's own pages do that.
 */
import { defineMessages } from "../server";

const en = {
  title: "This week across the UK, in your inbox",
  lede: "A free email every Monday: the week's major stories from the UK's parliaments, the votes, and where to check each one.",
  emailLabel: "Email address",
  button: "Sign me up",
  honeypot: "Leave this empty",
  note: "Edau UK sends it, from Datblygu Cyf, trading as Commons&Co. Your address is used for this email only, and every email has a link to stop it.",
  privacy: "Privacy notice",
  edauTitle: "Follow any topic across the UK",
  edauSources: ["Westminster", "Holyrood", "Stormont", "Senedd"],
  teamsLink: "See Edau UK for teams",
};

export const edauUkBandMessages = defineMessages({ en, cy: en });
