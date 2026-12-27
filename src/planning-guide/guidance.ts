/**
 * What the planning guide says about each English authority's advice, checks and local plan, typed in from the
 * authority's own pages and checked against them line by line on 24 December 2026. Check again when a council changes its fees or
 * its plan, and before 1 April 2027, when national fees rise. A link is written [words](https://address), as in
 * src/i18n/rich.tsx.
 */
export type TypedPlan = {
  /** The plan in force, and the one on the way. */
  now: string;
  coming: string;
  /** The council's page about them, and the words of the link. */
  url: string;
  link: string;
};
export type Guidance = {
  /** What happens when an application arrives. */
  checks: string;
  /** What the council looks for in a home extension. */
  design: string;
  /** Where to start with a development site. */
  sites: string;
  /** Advice before applying: a home project, one to nine homes, ten or more, the page about it and the words of the link. */
  advice: { home: string; small: string; major: string; url: string; link: string };
  /** Said of changes to a live application, of large schemes and of local limits, where the council has something of its own. */
  changes?: string;
  large?: string;
  limits?: string;
  /** Null: not typed in, so the Government's list is used. */
  plan: TypedPlan | null;
};

const a = (url: string, text: string) => `[${text}](${url})`;
const plan = (now: string, coming: string, url: string, link: string): TypedPlan => ({ now, coming, url, link });

const CHECKS = "The {council} checks the application first, and the clock starts once it is complete. Look for its list of required documents before you send anything.";
const EXTENSIONS = "Read what the local plan says about house extensions. Most councils look at size, materials and the effect on the homes next door.";
const SITES = "Look for the site in the plan's maps first. Land already set aside for homes, or inside a town or village boundary, is the simpler start.";
const JOINT = "Places for Everyone, a joint plan for nine Greater Manchester councils, in force since 21 March 2024";
const READING_LIMITS = `In parts of the town, changing a home to a small shared house needs an application. The council plans to widen this from 1 December 2027 and is taking comments until 26 January 2027. ${a("https://www.reading.gov.uk/planning-and-building-control/article-4-directions", "Where local limits apply")}.`;
const FEES = "Fees and how to ask";
const usual = { checks: CHECKS, design: EXTENSIONS, sites: SITES };
const same = (text: string) => ({ home: text, small: text, major: text });

/** An authority that isn't a council, with its own page about advice, because GOV.UK's council finder leaves it out. */
const authority = (home: string, url: string, link = FEES, homes = home): Guidance => ({
  ...usual,
  large: "The members of the authority's planning committee may decide a large scheme at a public meeting, if it raises significant issues.",
  advice: { home, small: homes, major: homes, url, link },
  plan: null,
});

/** For every other council in England. */
export const GENERAL: Guidance = {
  ...usual,
  advice: { ...same("Most councils charge for written advice before you apply. Look for “pre-application advice” on the {council}'s website."), url: "https://www.gov.uk/find-local-council", link: "Find the council's website" },
  plan: null,
};

/** By the authority's id. Where a park or a corporation has the same words as councils, {council} says which it is (planning-places.ts). */
export const GUIDANCE: Record<string, Guidance> = {
  ashford: {
    checks: `Ashford checks an application in three to five working days. If something is missing you have three months to send it. If you don't, the council keeps 10% of the fee. The most common faults include missing documents, basic errors, the wrong fee, plans that don't match each other and no clear red line around the site. ${a("https://www.ashford.gov.uk/planning-and-development/planning-applications/make-an-application/validation", "See how to avoid them")}.`,
    design: "Policy HOU8 of the local plan is about home extensions. The council looks for an extension that suits the house in size, scale and materials, and doesn't harm the neighbours' light or privacy.",
    sites: SITES,
    advice: {
      home: "Ashford charges £195 for written advice on a home project, or £365 with a meeting. It aims to answer within a month. It is not offering this for listed homes at the moment.",
      small: "For one to four homes Ashford charges £574 for written advice, or £861 with a meeting. For five to nine it is £971 or £1,386. It aims to answer within eight weeks.",
      major: "Ashford charges £1,985 for written advice on 10 to 49 homes, or £3,307.50 with a meeting, and aims to answer within two months.",
      url: "https://ashford.gov.uk/planning-and-development/planning-applications/pre-application-advice/pre-application-fees-and-process",
      link: FEES,
    },
    plan: plan("Local Plan 2030, adopted in February 2019.", "Ashford Local Plan 2044. You can comment on its proposed content from 27 January to 10 March 2027. The council aims to adopt it in March 2029.", "https://www.ashford.gov.uk/planning-and-development/our-planning-policies/emerging-local-plan-and-design-code/local-plan-timetable-and-how-to-get-involved/", "Ashford's timetable and how to take part"),
  },
  burnley: {
    ...usual,
    advice: {
      home: "Burnley charges £141 for advice on a home project, including VAT.",
      small: "Burnley charges £416 for advice on a scheme of fewer than ten homes, including VAT.",
      major: "Burnley charges from £832 for advice on a scheme of ten homes or more, including VAT.",
      url: "https://burnley.gov.uk/?p=17938",
      link: FEES,
    },
    plan: plan("Burnley's Local Plan 2012 to 2032, adopted on 31 July 2018.", "the council gave notice on 22 December 2026 that it is starting a new plan.", "https://burnley.gov.uk/planning/planning-policies/", "Burnley's planning policies"),
  },
  "epping-forest": {
    checks: `Epping Forest aims to check an application within five working days. If something is missing you have three months to send it. ${a("https://www.eppingforestdc.gov.uk/planning-and-building/planning-application-validation-requirements", "See its 2026 checklist")}.`,
    design: "The local plan has policies on design quality (DM9) and on the Green Belt (DM4). The council also publishes sustainability guidance for home projects.",
    sites: "The local plan has policies on design quality (DM9) and on the Green Belt (DM4). Much of the district is Green Belt, where new building is tightly limited.",
    advice: {
      ...same("Epping Forest charges £250 an hour, including VAT. It aims to answer within six weeks, but says it can take up to ten."),
      major: "Epping Forest charges £250 an hour, including VAT. Large schemes usually agree their own timetable with the council.",
      url: "https://www.eppingforestdc.gov.uk/planning-and-building/apply-for-pre-application-advice",
      link: FEES,
    },
    changes: `Get it right first time. The council says it will not generally accept changes to a live application unless it asked for them. ${a("https://www.eppingforestdc.gov.uk/planning-and-building/development-management-service-charter", "Service charter")}.`,
    large: `Since 15 June 2026 you can choose to send a large application straight to the national Planning Inspectorate. The Government gave developers this choice because of how many of the council's large decisions were overturned on appeal. ${a("https://www.gov.uk/government/publications/epping-forest-district-council-notice-of-designation", "Government notice")}.`,
    plan: plan("Local Plan 2011 to 2033, adopted on 6 March 2023.", "we have not found dates for a new plan. The council's timetable was last set in 2025.", "https://www.eppingforestdc.gov.uk/planning-and-building/planning-policy/local-development-scheme/", "Epping Forest's plan timetable"),
  },
  "folkestone-and-hythe": {
    ...usual,
    advice: {
      home: "Folkestone and Hythe charges £175 for written advice on a home project, including VAT. It is £300 if the home is listed.",
      small: "For one to four homes Folkestone and Hythe charges £465 for written advice, or £760 with a meeting. For five to nine it is £815 or £1,170. These include VAT.",
      major: "Folkestone and Hythe charges £3,625 for a meeting and written advice on 10 to 49 homes, including VAT.",
      url: "https://www.folkestone-hythe.gov.uk/planning-application-process/making-planning-pre-application/3",
      link: FEES,
    },
    plan: plan("the Places and Policies Local Plan, adopted in September 2020, and the Core Strategy Review, adopted in March 2022.", "a new plan, which the council aims to adopt in April 2029.", "https://www.folkestone-hythe.gov.uk/planning-policy/local-plan-timetable", "Folkestone and Hythe's plan timetable"),
  },
  haringey: {
    ...usual,
    advice: {
      home: "Haringey charges £480 for advice on a home project, including VAT. It aims to write to you within 20 working days of the meeting.",
      small: "Haringey charges £1,200 for advice on one new home and up to £2,762.88 for six to nine, including VAT. It aims to write to you within 20 working days of the meeting.",
      major: "Haringey charges from £7,198.80 for advice on ten homes or more, including VAT.",
      url: "https://secure.haringey.gov.uk/housing-and-planning/planning/planning-applications/pre-application-planning-advice-services",
      link: FEES,
    },
    plan: plan("Haringey's Local Plan, whose main policies were last updated in July 2017. The London Plan applies too.", "a new plan. The Government has told the council to send it to an independent inspector by 31 March 2027.", "https://haringey.gov.uk/planning-building-control/planning/planning-policy/local-plan/new-local-plan-2025/draft-local-plan", "Haringey's new local plan"),
  },
  havant: {
    ...usual,
    advice: {
      ...same("Havant charges for advice on new homes. Its page links to the current list."),
      home: "Havant charges £50.04 to tell you if a home project needs permission, and £75.07 to say if it is likely to get it.",
      url: "https://www.havant.gov.uk/preapplication",
      link: FEES,
    },
    plan: plan("the Core Strategy, adopted in March 2011, and the Allocations Plan, adopted in July 2014.", "the Building a Better Future Plan. The council expected to send it to an independent inspector before the end of 2026.", "https://www.havant.gov.uk/local-plan", "Havant's new plan"),
  },
  manchester: {
    ...usual,
    advice: { ...same("We could not find Manchester's current charges for advice before you apply, so ask the council."), url: "https://www.manchester.gov.uk/planning", link: "Manchester's planning pages" },
    plan: plan(`Manchester's Core Strategy, and ${JOINT}.`, "a new Manchester Local Plan. The council planned to send it to an independent inspector by 31 December 2026.", "https://www.manchester.gov.uk/planning-and-regeneration/planning/local-development-scheme-lds", "Manchester's plan timetable"),
  },
  reading: {
    checks: "Check the council's list of required documents before you send anything. An application only starts its clock once it is complete.",
    design: `Reading has a ${a("https://images.reading.gov.uk/2019/12/Design-Guide-to-House-Extensions-SPD-adopted-March-2021.pdf", "design guide to house extensions")}. It uses a 45 degree line from the neighbour's window for two storeys and 60 degrees for one. An extension that goes back more than 4 metres needs a good reason. It asks for 20 metres between facing backs, a side extension set back from the front, matching materials and dormers that sit within the roof.`,
    sites: READING_LIMITS,
    advice: {
      home: "Reading charges £224.40 for advice on a home project, including VAT, and aims to answer within eight weeks.",
      small: "Reading charges £555 for each home on schemes of one to nine, including VAT, and aims to answer within eight weeks.",
      major: "Reading's charge for a large scheme starts at £4,800, plus £555 for each home, including VAT.",
      url: "https://www.reading.gov.uk/planning-and-building-control/planning-applications/before-making-a-planning-application/pre-application-planning-advice/pre-application-planning-fees",
      link: FEES,
    },
    limits: READING_LIMITS,
    plan: plan("Reading Borough Local Plan, adopted on 4 November 2019.", "a partial update. An independent inspector found it sound on 2 December 2026. The council expects to adopt it in early 2027, so check which version applies on the day you apply.", "https://www.reading.gov.uk/planning-and-building-control/planning-policy/local-plan/local-plan-examination", "Reading's plan examination"),
  },
  rochdale: {
    ...usual,
    advice: { ...same("Rochdale charges for most kinds of advice before you apply."), url: "https://www.rochdale.gov.uk/planning-permission/pre-application-planning-advice-charges", link: FEES },
    plan: plan(`Rochdale's Core Strategy, and ${JOINT}.`, "a new Local Plan, sent to an independent inspector on 18 December 2026.", "https://www.rochdale.gov.uk/localplan", "Rochdale's new plan"),
  },
  salford: {
    ...usual,
    advice: {
      home: "Salford charges £208 before VAT for advice on a home project. It aims to answer within 30 working days.",
      small: "Salford charges £468 before VAT for advice on one home, £623 for two to four and £1,376 for five to nine. It aims to answer within 30 working days.",
      major: "Salford charges from £5,813 before VAT for advice on ten homes or more. It aims to answer within 30 working days.",
      url: "https://www.salford.gov.uk/planning-building-and-regeneration/planning-applications/get-planning-advice/pre-application-advice",
      link: FEES,
    },
    plan: plan(`part one of the Salford Local Plan, adopted on 18 January 2023, and ${JOINT}.`, "part two, sent to an independent inspector on 18 December 2026. The council aims to adopt it by the end of 2027.", "https://www.salford.gov.uk/planning-building-and-regeneration/planning-policies/local-planning-policy/salfords-development-plan/salford-local-plan/part-two-salford-local-plan", "Salford's plan, part two"),
  },
  "dartmoor-national-park": authority("The park authority charges for advice before you apply. It normally answers within six weeks, or eight for a large scheme.", "https://www.dartmoor.gov.uk/living-and-working/planning/planning-advice"),
  "exmoor-national-park": authority("The park authority charges for advice before you apply.", "https://www.exmoor-nationalpark.gov.uk/planning/planning-advice"),
  "lake-district-national-park": authority("A duty planner answers short questions by phone on weekday mornings. The park authority charges for written advice.", "https://www.lakedistrict.gov.uk/planning/planning_necessary/gettingplanningadvice"),
  "new-forest-national-park": authority("A duty officer answers questions by phone on some mornings, free of charge. The park authority charges for written advice.", "https://www.newforestnpa.gov.uk/planning/pre-application-advice"),
  "north-york-moors-national-park": authority("The park authority charges for advice before you apply. It aims to answer within ten working days.", "https://www.northyorkmoors.org.uk/planning/planning-and-administration-advice"),
  "northumberland-national-park": authority("The park authority charges for all advice before you apply. It aims to answer within 28 days.", "https://www.northumberlandnationalpark.org.uk/planning/planning-permission/planning-pre-application-advice-charging-scheme/"),
  "peak-district-national-park": authority("The park authority charges for advice before you apply. It aims to answer within 25 working days.", "https://www.peakdistrict.gov.uk/planning/advice/pre-application-advice"),
  "south-downs-national-park": authority("A duty planning officer answers general questions by phone, free of charge. Most written advice is charged for. In some parts of the park you ask the local council instead.", "https://www.southdowns.gov.uk/planning-applications/advice/how-to-request-pre-application-advice"),
  "yorkshire-dales-national-park": authority("The park authority gives free advice on home projects at its planning surgeries.", "https://www.yorkshiredales.org.uk/planning/planning-advice-service/", "How to ask", "The park authority charges for written advice on new homes. It aims to answer within 21 days, or 28 with a site visit."),
  "the-broads-authority": authority("The Broads Authority has charged for advice before you apply since 1 April 2026. It aims to answer within 20 working days.", "https://www.broads-authority.gov.uk/planning/planning-permission/getting-advice-before-you-apply"),
  "ebbsfleet-development-corporation": authority("The corporation does not charge for advice before you apply at the moment.", "https://ebbsfleetdc.org.uk/planning-and-design/", "How to ask"),
  "hartlepool-development-corporation": authority("The corporation does not charge for advice before you apply.", "https://teesvalley-ca.gov.uk/about/mayoral-development-corporation/pre-application-advice/", "How to ask"),
  "middlesbrough-development-corporation": authority("The corporation does not charge for advice before you apply.", "https://teesvalley-ca.gov.uk/about/mayoral-development-corporation/pre-application-advice/", "How to ask"),
  "old-oak-and-park-royal-development-corporation": authority("The corporation does not charge for advice on home projects.", "https://www.oldoakandparkroyal.co.uk/planning/planning-applications/pre-application-advice", FEES, "The corporation charges for advice on new homes, by the size of the scheme."),
};

/** What the policies cited most in these councils' refusals are about. */
export const POLICIES: Record<string, Record<string, string>> = {
  ashford: {
    SP1: "Strategic objectives",
    SP2: "Approach to housing delivery",
    SP6: "High quality design",
    SP7: "Separation of settlements",
    HOU1: "Affordable housing",
    HOU3a: "New homes within settlements",
    HOU5: "New homes in the countryside",
    HOU7: "Replacement homes in the countryside",
    HOU8: "Residential extensions",
    HOU9: "Standalone annexes",
    HOU10: "Building on gardens",
    HOU12: "Space standards",
    HOU15: "Private outdoor space",
    ENV1: "Biodiversity",
    ENV3a: "Landscape character and design",
    ENV3b: "Landscape in the AONBs",
    ENV5: "Rural features",
    ENV6: "Flood risk",
    ENV8: "Water quality and supply",
    ENV9: "Sustainable drainage",
    ENV13: "Heritage",
    ENV14: "Conservation areas",
    TRA3a: "Parking for homes",
    TRA7: "Road network",
    EMP5: "New employment premises in the countryside",
  },
  "epping-forest": {
    DM1: "Habitats and biodiversity",
    DM2: "Epping Forest and Lee Valley habitats",
    DM3: "Landscape character",
    DM4: "Green Belt",
    DM5: "Green and blue infrastructure",
    DM7: "Historic environment",
    DM9: "High quality design",
    DM10: "Housing design and quality",
    DM12: "Basements",
    DM13: "Advertisements",
    DM14: "Shopfronts",
    DM15: "Flood risk",
    DM16: "Sustainable drainage",
    DM21: "Pollution and land contamination",
    DM22: "Air quality",
    SP5: "Green Belt and local green space",
    SP6: "Natural environment",
    H1: "Housing mix",
    T1: "Sustainable transport",
  },
  reading: {
    CC7: "Design and the public realm",
    CC8: "Safeguarding amenity",
    CC5: "Waste storage",
    CR2: "Design in central Reading",
    CR6: "Living in central Reading",
    EN1: "Historic environment",
    EN3: "Conservation areas",
    EN4: "Locally important heritage",
    EN6: "New building in a historic context",
    EN14: "Trees, hedges and woodland",
    EN15: "Air quality",
    EN16: "Pollution and water",
    EN17: "Noise",
    EN18: "Flooding and drainage",
    H3: "Affordable housing",
    H5: "Standards for new housing",
    H8: "Residential conversions",
    H9: "House extensions",
    H10: "Outdoor space",
    OU4: "Advertisements",
    OU5: "Shopfronts",
    TR3: "Access and highways",
    TR5: "Parking",
  },
};
