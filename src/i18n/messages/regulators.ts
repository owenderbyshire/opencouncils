/**
 * Strings for "What the inspectors say" on a council's page: the care
 * regulator's rating, and any intervention or Best Value Notice from the Government. English
 * only, as the rest of OpenCouncils.
 */
import { defineMessages } from "../server";

const en = {
  title: "What the inspectors say",
  ratings: { outstanding: "Outstanding", good: "Good", "requires improvement": "Requires improvement", inadequate: "Inadequate" } as Record<string, string>,
  scale: "{rating}: step {n} of 4 on the regulator's scale, where 1 is the best",
  cqcName: "Adult social care",
  cqcBy: "Care Quality Commission",
  cqcHelp: "The Care Quality Commission checks how the council meets its duties to adults who need care and support, and gives one overall rating.",
  cqcLink: "The Commission's reports on this council",
  cqcPublished: "Latest assessment published {date}.",
  cqcAsOf: "Rating as the Commission listed it on {date}.",
  ofstedName: "Children's services",
  ofstedBy: "Ofsted",
  ofstedRatings: { outstanding: "Outstanding", good: "Good", "requires improvement": "Requires improvement to be good", inadequate: "Inadequate" } as Record<string, string>,
  ofstedHelp: "Ofsted inspects how the council helps and protects children, and looks after children in care and care leavers, and gives one overall judgement.",
  ofstedLink: "Ofsted's reports on this council",
  ofstedWhen: "Inspected {date}.",
  ofstedAsAt: "From Ofsted's list of judgements as at {date}.",
  noticeName: "Best Value Notice",
  noticeBy: "UK Government",
  noticeHelp: "A Best Value Notice is the Government's formal way of telling a council it has concerns about how it is run, and asking it to show it is putting them right.",
  noticeUpdated: "Page last changed {date}",
  intervention: {
    intervention: { lead: "The Government has stepped in at this council", help: "A statutory intervention means ministers have used their legal powers here, usually by sending commissioners or envoys to oversee how the council is run or by giving it directions it must follow." },
    inspection: { lead: "The Government has ordered an inspection of this council", help: "A Best Value Inspection is an independent inspection ordered by ministers, who then decide whether to step in." },
  } as Record<string, { lead: string; help: string }>,
  interventionBy: "UK Government",
  all: "All inspections and interventions",
  scaleEnds: ["Outstanding", "Inadequate"] as [string, string],
  page: {
    title: "Inspections and interventions",
    lede: "The Government has stepped in at {interventions} English councils or combined authorities, is inspecting {inspections} more and has put {notices} on notice.",
    ledeCare: "The care regulator has rated adult social care at {rated} councils.",
    ledeChildren: "Ofsted has judged children's services at {children}.",
    notYet: "The regulators' lists have not been read yet.",
    mapTitle: "Where the Government has acted",
    mapLabel: "Every UK council as a dot, with the English councils the Government has stepped in at, is inspecting or has put on notice marked",
    keyIntervention: "Stepped in or inspecting",
    keyNotice: "On notice",
    keyRest: "Neither",
    interventionsTitle: "Stepped in",
    interventionsHelp: "Ministers have used their legal powers at these councils, usually by sending commissioners or envoys or by giving directions.",
    inspectionsTitle: "Being inspected",
    inspectionsHelp: "Ministers have ordered an independent Best Value Inspection and will then decide whether to step in.",
    noticesTitle: "On notice",
    noticesHelp: "A Best Value Notice tells a council the Government has concerns about how it is run and asks it to show it is putting them right.",
    govPage: "Government's page",
    changed: "changed {date}",
    cqcTitle: "Adult social care, council by council",
    cqcLede: "The Care Quality Commission gives each English council with social care duties one overall rating. {rated} of {total} have one so far.",
    ofstedTitle: "Children's services, council by council",
    ofstedLede: "Ofsted gives each English council with children's services one overall judgement. These are its latest as at {date}.",
    councils: "{n} councils",
    showCouncils: "Show the {n} councils",
    scope: "England only. This comes from the Government's, the Care Quality Commission's and Ofsted's own pages, last checked on {date}. Scotland, Wales and Northern Ireland have their own inspectors, which are not shown here yet.",
  },
  interventionLink: "The Government's page on this, with every direction and report",
};

export const regulatorsMessages = defineMessages({ en, cy: en });
