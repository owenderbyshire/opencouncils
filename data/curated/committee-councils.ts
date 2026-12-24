/**
 * Councils run by committees of councillors, with no Cabinet. Each was checked by hand on the day given, on the page
 * named: the council's own, its auditor's report, the Government's letter to it, or Open Council Data UK's list of how
 * councils are run. A council's own records come first: one that turns out to have a Cabinet is shown with it, and the
 * nightly checks ask for it to be taken off this list (pipeline/jobs/checks.ts).
 *
 * Most of the English ones will go. The English Devolution and Community Empowerment Act 2026 (section 61 and Schedule 29)
 * asks most councils run this way to change to a leader and Cabinet by 29 June 2027.
 *
 * Which of its committees take the main decisions is worked out from their names (src/lib/main-committees.ts). `main` is
 * for a council whose names don't show it: a pattern for those committees and no others, whatever kind each is filed
 * under. The website and the database both read it, so keep to plain words, "|", "^" and "$".
 */
export interface CommitteeCouncil {
  /** The page that says so. */
  source: string;
  /** The day it was checked. */
  checked: string;
  /** Its main committees by name, where the general rule would miss some or take in others. */
  main?: string;
}

const CHECKED = "2026-12-24";
/** Open Council Data UK's lists for 2026: run by committees, or by an arrangement of the council's own with no Cabinet. */
const COMMITTEE_LIST = "https://opencouncildata.co.uk/governance.php?model=CO";
const OWN_ARRANGEMENT_LIST = "https://opencouncildata.co.uk/governance.php?model=AA";

export const COMMITTEE_COUNCILS: Readonly<Record<string, CommitteeCouncil>> = {
  // England
  arun: { source: "https://www.arun.gov.uk/annual-governance-statement-202425", checked: CHECKED },
  brentwood: { source: "https://brentwood.moderngov.co.uk/mgListCommittees.aspx?bcr=1", checked: CHECKED },
  "city-of-bristol": { source: "https://www.bristol.gov.uk/council/how-council-decisions-are-made/committee-system/policy-committees", checked: CHECKED, main: "policy committee$" },
  "city-of-london": { source: COMMITTEE_LIST, checked: CHECKED },
  "derbyshire-dales": { source: OWN_ARRANGEMENT_LIST, checked: CHECKED, main: "^(governance & resources|community & environment|local plan) committee$" },
  "epsom-and-ewell": { source: "https://democracy.epsom-ewell.gov.uk/documents/s36643/Constitution%20of%20Epsom%20and%20Ewell%20Borough%20Council.pdf", checked: CHECKED },
  // Its committees are called boards.
  gosport: { source: OWN_ARRANGEMENT_LIST, checked: CHECKED, main: "^(policy and organisation|housing|community & environment|economic regeneration and skills) board$" },
  "kingston-upon-thames": { source: "https://www.kingston.gov.uk/your-council/decision-making-consultations-committees/how-we-make-decisions/committees", checked: CHECKED },
  maldon: { source: "https://democracy.maldon.gov.uk/mgListCommittees.aspx?bcr=1", checked: CHECKED },
  // Its Executive Committee takes most decisions, and is one of its committees: the Government's letter counts it among councils run by them.
  "malvern-hills": { source: "https://www.gov.uk/government/publications/local-government-reorganisation-committee-system-letter-to-worcestershire-leaders", checked: CHECKED, main: "^executive committee$" },
  // The same for its Executive Board.
  "north-warwickshire": { source: "https://www.gov.uk/government/publications/local-government-reorganisation-committee-system-letter-to-north-warwickshire-leader", checked: CHECKED, main: "^(executive|resources|community and environment) board$" },
  // Two of them are filed as planning and as scrutiny by their names.
  reading: { source: "https://www.reading.gov.uk/about-reading/voluntary-and-community-support/council-decision-making/", checked: CHECKED, main: "^(policy|strategic environment, planning and transport|housing, neighbourhoods and leisure|adult social care, children.s services and education) committee$" },
  // Named without the word "Committee". Economic Development was dissolved on 8 December 2026.
  "ribble-valley": { source: "https://www.ribblevalley.gov.uk/council/constitution-code-conduct", checked: CHECKED, main: "^(policy and finance|health and housing|community services)$" },
  rochford: { source: "https://www.rochford.gov.uk/the-council-and-its-committees", checked: CHECKED, main: "^(strategy, finance, policy & economic development|community and housing|environment)( committee)?$" },
  runnymede: { source: "https://www.runnymede.gov.uk/downloads/file/3084/annual-governance-statement-2025-26", checked: CHECKED, main: "^(corporate management|environment and sustainability|community services|housing) committee$" },
  sheffield: { source: "https://www.sheffield.gov.uk/your-city-council/about-committee-system-local-area-committees", checked: CHECKED, main: "policy committee$" },
  "south-derbyshire": { source: "https://www.southderbyshire.gov.uk/assets/attach/13993/Local-Code-of-Corporate-Governance.pdf", checked: CHECKED },
  spelthorne: { source: "https://democracy.spelthorne.gov.uk/documents/s57099/Part1%20-%20Introduction%20to%20the%20Constitution.pdf", checked: CHECKED },
  "st-albans": { source: "https://www.stalbans.gov.uk/decision-making-constitution-and-scrutiny", checked: CHECKED, main: "^(strategy & resources|public realm|housing & inclusion|planning policy & climate) committee$" },
  stroud: { source: "https://www.gov.uk/government/publications/local-government-reorganisation-committee-system-letter-to-stroud-leader", checked: CHECKED, main: "^(strategy and resources|environment|housing|community services and licensing) committee$" },
  sutton: { source: "https://www.sutton.gov.uk/-/retention-of-the-committee-system-governance-arrangement", checked: CHECKED },
  swale: { source: "https://swale.gov.uk/your-council/welcome-to-swale/our-responsibilities2", checked: CHECKED },
  tandridge: { source: "https://tandridge.moderngov.co.uk/mgListCommittees.aspx?bcr=1", checked: CHECKED },
  "three-rivers": { source: "https://moderngov.threerivers.gov.uk/documents/s7084/Council+Appendix+1+-+Proposed+Amendmentspart+2+-+Articles+of+the+Constitution+February+2024+Clean.pdf", checked: CHECKED },
  "west-lancashire": { source: "https://www.westlancs.gov.uk/news/west-lancashire-borough-council-embarks-on-new-governance-structure.aspx", checked: CHECKED },
  wirral: { source: "https://democracy.wirral.gov.uk/mgListCommittees.aspx?bcr=1", checked: CHECKED },
  // Scotland
  aberdeenshire: { source: "https://aberdeenshire.gov.uk/council-and-democracy/scheme-of-governance/", checked: CHECKED },
  "argyll-and-bute": { source: "https://www.argyll-bute.gov.uk/my-council/argyll-and-bute-council-constitution/Part%20C%20-%20Scheme%20of%20Administration%20and%20Delegations", checked: CHECKED },
  "city-of-edinburgh": { source: "https://audit.scot/uploads/docs/report/2020/bv_201126_edinburgh.pdf", checked: CHECKED },
  "east-dunbartonshire": { source: "https://audit.scot/uploads/docs/report/2021/bv_210929_east_dun.pdf", checked: CHECKED },
  moray: { source: "https://www.moray.gov.uk/council-and-government/committees-and-meetings/", checked: CHECKED },
  "west-dunbartonshire": { source: "https://audit.scot/uploads/2026-10/bv_261006_west_dunbartonshire_council.pdf", checked: CHECKED },
  // Northern Ireland
  belfast: { source: "https://minutes.belfastcity.gov.uk/documents/s107627/Governance%20Arrangements%20for%20the%20new%20Council%202023-27.pdf", checked: CHECKED },
};
