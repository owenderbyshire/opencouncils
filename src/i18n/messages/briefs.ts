/** Strings for the monthly topic overviews on each topic's page. */
import { defineMessages } from "../server";

export const briefMessages = defineMessages({
  en: {
    title: "This month: an AI overview",
    note: "Written by AI in {month} from council records since {from} and official websites.",
    sections: { happening: "What's happening", issues: "Pressing issues", policy: "The policy context" },
    sources: "Sources",
    meeting: "{council} meeting, {date}",
    consultation: "Consultation",
    official: "Official source",
  },
  cy: {
    title: "Y mis hwn: trosolwg AI",
    note: "Ysgrifennwyd gan AI ym mis {month} o gofnodion cynghorau ers {from} a gwefannau swyddogol.",
    sections: { happening: "Beth sy'n digwydd", issues: "Materion pwysig", policy: "Y cyd-destun polisi" },
    sources: "Ffynonellau",
    meeting: "Cyfarfod {council}, {date}",
    consultation: "Ymgynghoriad",
    official: "Ffynhonnell swyddogol",
  },
});

/** Strings for the monthly overview on each council's page. */
export const councilBriefMessages = defineMessages({
  en: {
    title: "At a glance: an AI overview",
    note: "Written by AI in {month} from the council's records since {from}, its coming agendas and official websites.",
    sections: { priorities: "The council's priorities", recent: "Recent decisions", watch: "What to watch for" },
    sources: "Sources",
    meeting: "Meeting, {date}",
    agenda: "On the agenda, {date}",
    consultation: "Consultation",
    fact: "Councillors and control",
  },
  cy: {
    title: "Cipolwg: trosolwg AI",
    note: "Ysgrifennwyd gan AI ym mis {month} o gofnodion y cyngor ers {from}, ei agendâu nesaf a gwefannau swyddogol.",
    sections: { priorities: "Blaenoriaethau'r cyngor", recent: "Penderfyniadau diweddar", watch: "Beth i gadw llygad arno" },
    sources: "Ffynonellau",
    meeting: "Cyfarfod, {date}",
    agenda: "Ar yr agenda, {date}",
    consultation: "Ymgynghoriad",
    fact: "Cynghorwyr a rheolaeth",
  },
});
