/**
 * What residents told their own council about its services, typed in by hand from each council's published report.
 * Every figure was read twice on 24 December 2026 and matched.
 *
 * Most Welsh councils ask the same questions, in the National Residents' Survey run for them by Data Cymru ("Let's
 * Talk: Living in ..."): "Overall, how satisfied or dissatisfied are you with the council's provision of ...". Cardiff
 * and Carmarthenshire ask their own. People choose whether to answer, so a survey is what those people said, not a
 * cross-section of everyone living there. Councils ask at different times, in different ways and about different
 * lists of services: never set two councils' answers side by side, and never average them.
 *
 * To add one: read the council's own report twice, take only what it prints (or the counts it prints), and give the
 * page a reader can check. A figure that two of the council's documents disagree on is left out, like the Vale of
 * Glamorgan's on trust. Read what the publisher says about reusing it as well, and put that in `terms`.
 *
 * Some of these councils' sites ask for permission before anything on them is republished. Owen chose on 27 December
 * 2026 to give a few headline answers from all ten, credited and linked, and to take a council's off the day it asks
 * (`WITHHELD`). So we give at most five from each (`headlines` in src/lib/council-services.ts), all for the whole
 * council and never for a ward. This code is public, so it holds only the figures we give. List the report's other
 * answers with no figure (`NOT_GIVEN`), so that the page can say how many more there are.
 */
import type { ServiceId } from "./service-figures";

export interface ServiceAnswer {
  service: ServiceId;
  /** What people were asked about, in the survey's own words. */
  about: string;
  /**
   * Out of every 100 who answered: very or fairly satisfied, and very or fairly dissatisfied. One is null where the
   * report gives only the other, and both are where the report has the answer and we don't give it.
   */
  satisfied: number | null;
  dissatisfied: number | null;
  /** Said when only some people were asked. */
  who?: string;
}

/** The questions about the council as a whole. "quality", "value" and "trust" are answered with a great deal, a fair amount, not very much or not at all. */
export type OverallQuestion = "runs" | "services" | "quality" | "value" | "trust";

/** What a survey's publisher says about reusing what it publishes, as we read it on its own site. */
export interface SurveyTerms {
  /** The page that says so or, where we found no such page, the site we looked on. */
  url: string;
  readOn: string;
  /**
   * "open": under the Open Government Licence. "not said": it says nothing about reuse. "ask": only with its permission.
   * "unread": the site turned our reader away, so a person has to open it.
   */
  reuse: "open" | "not said" | "ask" | "unread";
  /** Its own words, or what we found. */
  says: string;
  /** The day it gave permission, where it has to be asked. */
  agreed?: string;
}

export interface ResidentsSurvey {
  council: string;
  name: string;
  /** The council's page or report with the results. */
  url: string;
  /** When people could answer: days, or months where the report gives only those. */
  from: string;
  to: string;
  /** How many answered. Null where the report doesn't say. */
  responses: number | null;
  /** Whether people who said "don't know" are in the figures. */
  dontKnow: "counted" | "left out" | "not said";
  answers: ServiceAnswer[];
  /** `yes` is null where the report has the answer and we don't give it. */
  overall: { question: OverallQuestion; yes: number | null; no: number | null }[];
  /** Who the report says is missing or few among those who answered. */
  fewer?: string;
  terms: SurveyTerms;
}

/** Out of 100, from two counts the report prints. */
const share = (n: number, of: number) => (100 * n) / of;

/** The nine services of the National Residents' Survey, in its words. */
const ASKED: Record<string, { service: ServiceId; about: string }> = {
  education: { service: "schools", about: "Education" },
  social: { service: "social-care", about: "Social services" },
  housing: { service: "housing", about: "Housing" },
  highways: { service: "roads", about: "Highways and transport" },
  waste: { service: "waste", about: "Waste management" },
  planning: { service: "planning", about: "Planning and building control" },
  leisure: { service: "leisure", about: "Leisure, cultural and tourism services" },
  health: { service: "environmental-health", about: "Environmental health" },
  economy: { service: "economy", about: "Economic development" },
};
/** An answer that is in the report and isn't one of those we give. */
const NOT_GIVEN: [null, null] = [null, null];
/** Satisfied, then dissatisfied. */
const national = (given: Partial<Record<keyof typeof ASKED, [number | null, number | null]>>): ServiceAnswer[] =>
  Object.entries(ASKED).flatMap(([k, asked]) => (given[k] ? [{ ...asked, satisfied: given[k][0], dissatisfied: given[k][1] }] : []));

const overall = (given: Partial<Record<OverallQuestion, [number | null, number | null]>>) => Object.entries(given).map(([question, [yes, no]]) => ({ question: question as OverallQuestion, yes, no }));

export const RESIDENTS_SURVEYS: ResidentsSurvey[] = [
  {
    council: "bridgend",
    name: "Bridgend Residents' Survey 2024",
    url: "https://www.bridgend.gov.uk/media/04fbncmp/residents-survey-public-report-2024.pdf",
    terms: { url: "https://www.bridgend.gov.uk/terms-and-conditions/", readOn: "2026-12-27", reuse: "open", says: '"Apart from data, materials may not be copied". The council\'s data can be reused without asking, under the Open Government Licence.' },
    from: "2024-09",
    to: "2024-11",
    responses: 3038,
    dontKnow: "not said",
    answers: national({ education: [null, 27.7], social: [null, 32.8], housing: [null, 35], waste: [null, 45.8], planning: [null, 43.8], leisure: NOT_GIVEN }),
    overall: [],
  },
  {
    council: "cardiff",
    name: "Ask Cardiff 2025",
    url: "https://cardiffpartnership.co.uk/wp-content/uploads/2026/08/Consultation-Overview-Report-2026.pdf",
    terms: { url: "https://cardiffpartnership.co.uk/", readOn: "2026-12-27", reuse: "unread", says: "This site and the council's own turned our reader away, so we haven't read their terms." },
    from: "2025-10",
    to: "2025-12",
    responses: null,
    dontKnow: "left out",
    answers: [
      { service: "schools", about: "The school their child goes to", satisfied: null, dissatisfied: null, who: "Only parents" },
      { service: "social-care", about: "Social care for an adult", satisfied: null, dissatisfied: null, who: "Only people whose household had used it" },
      { service: "social-care", about: "Social care for a child", satisfied: null, dissatisfied: null, who: "Only people whose household had used it" },
      { service: "roads", about: "Road maintenance", satisfied: null, dissatisfied: 62.3 },
      { service: "roads", about: "Pavement maintenance", satisfied: 24.1, dissatisfied: 63.6 },
      { service: "roads", about: "Street lighting", satisfied: null, dissatisfied: null },
      { service: "roads", about: "Public transport", satisfied: null, dissatisfied: null },
      { service: "waste", about: "Recycling and waste collections", satisfied: 55.6, dissatisfied: null },
      { service: "waste", about: "Street cleaning", satisfied: null, dissatisfied: null },
      { service: "leisure", about: "Libraries and hubs", satisfied: 71, dissatisfied: null },
      { service: "leisure", about: "Parks and open spaces", satisfied: null, dissatisfied: null },
      { service: "leisure", about: "Children's play areas", satisfied: null, dissatisfied: null },
    ],
    overall: overall({ services: [41.4, null] }),
  },
  {
    council: "carmarthenshire",
    name: "Carmarthenshire Residents' Survey 2024",
    url: "https://www.carmarthenshire.gov.wales/council-democracy/have-your-say/archives/carmarthenshire-residents-survey-2024/",
    terms: { url: "https://www.carmarthenshire.gov.wales/home/council-services/terms-and-conditions/", readOn: "2026-12-27", reuse: "open", says: '"You may use and re-use the information published on this website free of charge", under the Open Government Licence.' },
    from: "2024-05-08",
    to: "2024-06-19",
    responses: 3597,
    dontKnow: "not said",
    answers: [
      { service: "waste", about: "Waste services", satisfied: 59, dissatisfied: null },
      { service: "economy", about: "Employment support services", satisfied: null, dissatisfied: 21 },
    ],
    overall: [],
  },
  {
    council: "ceredigion",
    name: "Let's Talk: Living in Ceredigion, 2024",
    url: "https://www.ceredigion.gov.uk/media/4cpkm2hs/livinginceredigion.pdf",
    terms: { url: "https://www.ceredigion.gov.uk/resident/maps/terms-and-conditions", readOn: "2026-12-27", reuse: "not said", says: '"Unless indicated otherwise, Ceredigion County Council retains the copyright to all original material shown on this website." Nothing on reuse.' },
    from: "2024-08-01",
    to: "2024-10-31",
    responses: 1961,
    dontKnow: "counted",
    answers: national({
      education: [6 + 18, 20 + 18],
      social: [2 + 11, 20 + 23],
      housing: [2 + 7, 20 + 24],
      highways: NOT_GIVEN,
      waste: NOT_GIVEN,
      planning: NOT_GIVEN,
      leisure: NOT_GIVEN,
      health: NOT_GIVEN,
      economy: NOT_GIVEN,
    }),
    overall: overall({ runs: [9, 82], quality: [23, 76], value: NOT_GIVEN, trust: NOT_GIVEN }),
    fewer: "People aged 16 to 24 were 2% of those who answered and 15% of the county. Men were 33% and 49%.",
  },
  {
    council: "denbighshire",
    name: "Denbighshire Resident Survey 2026",
    url: "https://www.sirddinbych.gov.uk/en/documents/your-council/consultations/2026/resident-survey/results-from-the-denbighshire-resident-survey-2026.pdf",
    terms: { url: "https://www.sirddinbych.gov.uk/en/website/terms-and-conditions.aspx", readOn: "2026-12-27", reuse: "ask", says: '"Use of this website is for your own personal and non-commercial use." "Any other use requires the prior written permission of the Council."' },
    from: "2026-01-26",
    to: "2026-03-31",
    responses: 1015,
    dontKnow: "counted",
    answers: national({ education: [32.9, 19.4], social: [18.5, 27.2], housing: [13.4, 33.8], highways: NOT_GIVEN, waste: NOT_GIVEN, leisure: NOT_GIVEN, health: NOT_GIVEN }),
    overall: overall({ runs: [21.5, 60.3], quality: [41.7, 55.9], value: NOT_GIVEN, trust: NOT_GIVEN }),
    fewer: "Too few people under 35 and over 75 answered to match the county.",
  },
  {
    council: "gwynedd",
    name: "Gwynedd residents' survey 2025",
    url: "https://democracy.gwynedd.llyw.cymru/documents/s46611/Appendix%201%20-%20Annual%20Performance%20Report%20and%20Self%20Assessment%202024-25.pdf",
    terms: { url: "https://www.gwynedd.llyw.cymru/en/Council/Information/Terms-and-Conditions.aspx", readOn: "2026-12-27", reuse: "not said", says: 'Nothing on copyright or reuse.' },
    from: "2025-02-13",
    to: "2025-03-24",
    responses: null,
    dontKnow: "not said",
    answers: [],
    overall: overall({ runs: [31, null], quality: [55, null], value: [43, null], trust: [37, null] }),
  },
  {
    council: "monmouthshire",
    name: "Monmouthshire Resident Survey 2025",
    url: "https://www.letstalkmonmouthshire.co.uk/resident-survey-2025",
    terms: { url: "https://www.letstalkmonmouthshire.co.uk/terms", readOn: "2026-12-27", reuse: "ask", says: 'The council\'s survey site, run for it by Granicus, asks for written consent before anyone republishes the council\'s content. The council\'s main website is under the Open Government Licence (https://www.monmouthshire.gov.uk/open-data-2/), but has only the 2024 results.' },
    from: "2025-09-23",
    to: "2025-10-31",
    responses: 1064,
    dontKnow: "left out",
    answers: national({ education: [49, null], social: [31, null], housing: [27, null], highways: NOT_GIVEN, waste: NOT_GIVEN, planning: NOT_GIVEN, leisure: NOT_GIVEN, health: NOT_GIVEN, economy: NOT_GIVEN }),
    overall: overall({ runs: [35, null], quality: [61, null], value: NOT_GIVEN, trust: NOT_GIVEN }),
  },
  {
    council: "neath-port-talbot",
    name: "National Resident Survey 2025, Neath Port Talbot",
    url: "https://www.npt.gov.uk/council/have-your-say/national-resident-survey-2025-neath-port-talbot-responses/",
    terms: { url: "https://www.npt.gov.uk/system/terms-and-conditions/", readOn: "2026-12-27", reuse: "ask", says: 'It can be used "provided that it is not reproduced, modified or used for any financial gain". "Commercial use of this copyright protected material may only be made with our express written approval."' },
    from: "2025",
    to: "2025",
    responses: null,
    dontKnow: "counted",
    // Satisfied is as printed. Dissatisfied is worked out from the counts the page prints, where they add up.
    answers: national({
      education: [34.27, share(237 + 155, 1914)],
      social: [19.53, share(289 + 198, 1910)],
      housing: [13.13, share(297 + 249, 1912)],
      highways: NOT_GIVEN,
      waste: NOT_GIVEN,
      planning: NOT_GIVEN,
      leisure: NOT_GIVEN,
      health: NOT_GIVEN,
      economy: NOT_GIVEN,
    }),
    overall: overall({ runs: [23.91, 54.73], quality: [45.67, 51.22], value: NOT_GIVEN, trust: NOT_GIVEN }),
  },
  {
    council: "powys",
    name: "Powys residents' survey 2024",
    url: "https://powys.moderngov.co.uk/documents/g8949/Public%20reports%20pack%2015th-Jul-2025%2014.00%20Public%20Service%20Board.pdf?T=10",
    terms: { url: "https://en.powys.gov.uk/article/824/Terms-and-Conditions", readOn: "2026-12-27", reuse: "ask", says: '"Use of this website is for your own personal and non-commercial purposes." "Any other use requires the prior written permission of the Council."' },
    from: "2024-10-21",
    to: "2024-12-13",
    responses: 827,
    dontKnow: "not said",
    answers: national({ housing: [15.3, null], waste: [57.2, null] }),
    overall: overall({ runs: [24.2, 51.4], quality: [48.7, null], value: [35.5, null], trust: NOT_GIVEN }),
  },
  {
    council: "vale-of-glamorgan",
    name: "Let's Talk About Life in the Vale, 2025",
    url: "https://www.valeofglamorgan.gov.uk/Documents/_Committee%20Reports/Cabinet/2026/26-06-25/08-Responding-to-the-Let%27s-Talk-About-Life-in-the-Vale-Survey.pdf",
    terms: { url: "https://www.valeofglamorgan.gov.uk/en/our_council/disclaimers.aspx", readOn: "2026-12-27", reuse: "ask", says: 'Copying is allowed for private or educational use. Republishing needs the council\'s written permission.' },
    from: "2025-09-08",
    to: "2025-11-12",
    responses: 2507,
    dontKnow: "not said",
    answers: national({ education: [36.56, null], social: [null, 21.4], housing: [null, 28.47], highways: NOT_GIVEN, waste: NOT_GIVEN, planning: NOT_GIVEN, leisure: NOT_GIVEN, health: NOT_GIVEN, economy: NOT_GIVEN }),
    overall: overall({ runs: [25.27, 56.17], quality: [45.82, null], value: NOT_GIVEN }),
    fewer: "People aged 16 to 24, and 85 or over, were each less than 1% of those who answered.",
  },
];

/** Why a council's answers are left out, though it has published them. */
export type WhyWithheld = "ask" | "unread" | "asked to stop";

/**
 * The councils whose answers we don't give: none today. One line here switches a council off, as `powys: "asked to
 * stop"` would, and that is what to do the day a council asks. The open list reads this, so it is the only place to
 * change. Edau UK copies the open list each night: once the change is live, ask for its `council-wards` job to be run,
 * so that the answers come off there the same day.
 */
export const WITHHELD: Record<string, WhyWithheld> = {};

/** Welsh councils with no published results we could use, where there is something to say about why. The day we last looked goes with the rest. */
export const SURVEYS_LOOKED_FOR = "2026-12-24";
export const NO_SURVEY: Record<string, { text: string; url: string }> = {
  flintshire: {
    text: "The council asked residents in autumn 2025. It says fewer than 1 in 100 people took part, so the answers can't speak for the county, and it decided not to analyse them further.",
    url: "https://www.flintshire.gov.uk/en/Resident/Consultation-and-Engagement/Closed/Let%27s-Talk-Living-in-Flintshire.aspx",
  },
  pembrokeshire: {
    text: "The council asked residents again in autumn 2026, until 1 November. We found no results yet.",
    url: "https://newsroom.pembrokeshire.gov.uk/news/pembrokeshire-residents-survey-needs-your-input",
  },
  "rhondda-cynon-taf": {
    text: "The council asked residents in summer 2025. We found no published results.",
    url: "https://www.rctcbc.gov.uk/EN/GetInvolved/Consultations/CurrentConsultations/LetsTalkLivinginRCT.aspx",
  },
  torfaen: {
    text: "The council asked residents again in autumn 2026, until 6 December. We found no results yet.",
    url: "https://getinvolved.torfaen.gov.uk/residents-survey-2026",
  },
};
