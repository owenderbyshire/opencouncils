/**
 * England's part of council services (service-figures.ts): the same services in the same order, with official figures
 * from the Government's own tables, all under the Open Government Licence. The job is `council-services-england`.
 *
 * Which figures are here: nearly all are in the Government's own list of what it measures councils on, the Local
 * Outcomes Framework (MHCLG, February 2026). Nothing was chosen for how a council does on it. Left out, and why:
 *
 * - Attainment 8, the list's own measure at 16: we have no open file of it by council. The share with GCSEs in English and
 *   maths by 19 stands in for it.
 * - Repairs to council homes done in time: each landlord sets its own time limit.
 * - What a council spends on schools: most money for academies goes straight to them, so the figure says more about how
 *   many schools are academies. On housing and on economic development: see service-figures.ts.
 * - What a council spends on all of "highways and transport": parking charges come off it, so it was less than nothing
 *   for Bristol, Westminster and most districts in 2025-26. The lines for repairs, gritting and lighting are used.
 * - What a council spends on getting rid of waste: those in a joint waste authority pay through a levy that isn't in it.
 * - What a council spends on housing standards: fees from landlords' licences swing it.
 * - Spending the year before: in 2025-26 the Government changed how councils record their management costs.
 */
import type { ServiceId, ServiceMeasure, SpendingLine } from "./service-figures";

const GOVUK = "https://www.gov.uk/government";

/** The pages each file is found on. Four name their year in the address: when the next year's is out, change it here. */
export const ENGLAND_PAGES = {
  roads: `${GOVUK}/statistical-data-sets/road-condition-statistics-data-tables-rdc`,
  waste: `${GOVUK}/statistics/local-authority-collected-waste-management-annual-results`,
  homelessness: `${GOVUK}/statistical-data-sets/live-tables-on-homelessness`,
  care: `${GOVUK}/statistics/measures-from-the-adult-social-care-outcomes-framework-england-2025-to-2026`,
  tenants: `${GOVUK}/statistics/tenant-satisfaction-measures-202526`,
  spending: `${GOVUK}/statistics/local-authority-revenue-expenditure-and-financing-england-2025-to-2026-individual-local-authority-data-outturn`,
} as const;

/**
 * The Department for Education's figures, as the ONS publishes them for each council in its Explore Local Statistics
 * service: the page for people is `${ONS_LOCAL}/indicators/<name>` and the file `${ONS_LOCAL}/api/v1/data/<name>.csv`.
 * They can be a few months behind the Department's own.
 */
export const ONS_LOCAL = "https://www.ons.gov.uk/explore-local-statistics";
export const SCHOOL_INDICATORS = {
  "persistent-absence": "persistent-absences-all-pupils",
  "expected-standard-11": "pupils-at-expected-standards-end-primary-school",
  "english-maths-19": "gcses-equivalent-english-maths",
} as const;

/** The ONS's yearly estimate of how many people live in each council's area. */
export const ENGLAND_POPULATION = "/peoplepopulationandcommunity/populationandmigration/populationestimates/datasets/estimatesofthepopulationforenglandandwales";

const schools = (key: keyof typeof SCHOOL_INDICATORS) => ({ title: "Department for Education's figures, from the Office for National Statistics", url: `${ONS_LOCAL}/indicators/${SCHOOL_INDICATORS[key]}` });
const ROADS = { title: "Department for Transport, road condition statistics", url: ENGLAND_PAGES.roads };
const WASTE = { title: "Department for Environment, Food and Rural Affairs, waste collected by councils", url: ENGLAND_PAGES.waste };
const HOMELESSNESS = { title: "Ministry of Housing, Communities and Local Government, homelessness tables", url: ENGLAND_PAGES.homelessness };
const CARE = { title: "Department of Health and Social Care, adult social care outcomes", url: ENGLAND_PAGES.care };
const TENANTS = { title: "Regulator of Social Housing, tenant satisfaction measures", url: ENGLAND_PAGES.tenants };
export const ENGLAND_SPENDING_SOURCE = { title: "Ministry of Housing, Communities and Local Government, councils' spending in 2025 to 2026", url: ENGLAND_PAGES.spending };

/** What a council's figure is set beside: England's own, or councils like it where England's counts something else. */
export const BESIDE = {
  england: "England",
  district: "All district councils",
  county: "All county councils",
  unitary: "All unitary councils",
  metropolitan: "All metropolitan councils",
  "london-borough": "All London boroughs",
  "city-corporation": "All London boroughs",
  "metropolitan-shared": "Metropolitan councils that share a waste authority",
  "london-borough-shared": "London boroughs that share a waste authority",
  landlord: "The middle council landlord",
} as const;
export type Beside = keyof typeof BESIDE;

/** Said under one council's figure, where the publisher warns about it. */
export const ENGLAND_NOTES = {
  "other-method": "These roads were checked in a different way from most. The Government advises against setting the figure beside other councils' or the year before.",
  "other-method-before": "The year before, these roads were checked in a different way, so that figure isn't shown.",
  "own-collection": "This counts only what the council itself collects. What people take to recycling centres isn't in it.",
  "with-cambridge": "Cambridge and South Cambridgeshire send one figure for both. It counts only what they collect, not what people take to recycling centres.",
  "nothing-entered": "The council entered nothing under this heading. The cost may be counted under another one.",
  "with-babergh": "Babergh and Mid Suffolk send one figure for both. It counts only what they collect, not what people take to recycling centres.",
} as const;
export type EnglandNote = keyof typeof ENGLAND_NOTES;

/** The county council's work or the district's, where there are both. Everywhere else one council does all of it. */
export type Tier = "county" | "district";
export type EnglishMeasure = ServiceMeasure & { tier: Tier };

const WORN = "were worn enough for the council to think about repairs";
const ROAD_METHOD = "Councils check these roads in different ways, so the Government says to take care when comparing them.";

const ALL_SCHOOLS = "It counts every state-funded school in the area. Many are academies, which the council doesn't run.";
/**
 * The Department for Education works England out two ways for the tests at 11 (its methodology, section 4.2). Where a school
 * asks, pupils newly arrived from abroad are left out of councils' figures and of the England figure set beside them, and
 * they stay in the headline, which differs in a few smaller ways too. So for 2024/25 the ONS gives England 63% and the
 * headline is 62%. The councils' own figures, weighted by how many children of 11 live in each, come to 62.65% (worked out
 * on 1 January 2027).
 */
const ENGLAND_AS_COUNCILS = "England's figure is worked out the same way as a council's, so it can be a point away from the Department for Education's headline figure for the country.";

export const ENGLISH_MEASURES: EnglishMeasure[] = [
  {
    key: "persistent-absence",
    service: "schools",
    tier: "county",
    label: "Pupils who missed a tenth or more of school",
    explain: `The share of pupils away for at least one in ten of the half-days they could have been in school, for any reason. ${ALL_SCHOOLS}`,
    unit: "percent",
    decimals: 1,
    period: "school-year",
    source: schools("persistent-absence"),
  },
  {
    key: "expected-standard-11",
    service: "schools",
    tier: "county",
    label: "Pupils up to standard in reading, writing and maths at 11",
    explain: `The share of pupils who met the expected standard in all three at the end of primary school. ${ALL_SCHOOLS} ${ENGLAND_AS_COUNCILS}`,
    unit: "percent",
    decimals: 0,
    period: "school-year",
    source: schools("expected-standard-11"),
  },
  {
    key: "english-maths-19",
    service: "schools",
    tier: "county",
    label: "Young people with GCSEs in English and maths by 19",
    explain: "The share of young people with a grade 4 or above in both by the age of 19, or a qualification at the same level. It counts those who were at a state-funded school in the area at 15.",
    unit: "percent",
    decimals: 1,
    period: "school-year",
    source: schools("english-maths-19"),
  },
  {
    key: "homelessness-prevented",
    service: "housing",
    tier: "district",
    label: "Homelessness prevented",
    explain: "Of the households at risk of losing their home that the council had to help, the share left with somewhere to live that was likely to last six months or more.",
    unit: "percent",
    decimals: 0,
    period: "year",
    source: HOMELESSNESS,
  },
  {
    key: "homelessness-relieved",
    service: "housing",
    tier: "district",
    label: "Homeless households found a home",
    explain: "Of the households already homeless that the council had to help, the share found somewhere to live that was likely to last six months or more.",
    unit: "percent",
    decimals: 0,
    period: "year",
    source: HOMELESSNESS,
  },
  {
    key: "temporary-accommodation",
    service: "housing",
    tier: "district",
    label: "Homeless households in temporary housing, for every 1,000",
    explain: "Households the council had placed in hostels, hotels and other short-term housing on that day, for every 1,000 households in the area.",
    unit: "per-1000",
    decimals: 1,
    period: "day",
    source: HOMELESSNESS,
  },
  {
    key: "homes-not-decent",
    service: "housing",
    tier: "district",
    label: "Council homes below the Decent Homes Standard",
    explain: "The standard asks that a home is safe, in reasonable repair, has reasonably modern facilities and can be kept warm. Half of council landlords had a lower share than the one in the middle, and half a higher one.",
    unit: "percent",
    decimals: 1,
    period: "year-end",
    source: TENANTS,
  },
  {
    key: "roads-a",
    service: "roads",
    tier: "county",
    label: "A roads in poor condition",
    explain: `The share of the A roads the council looks after that ${WORN}. National Highways looks after the motorways and the biggest A roads.`,
    unit: "percent",
    decimals: 0,
    period: "year",
    source: ROADS,
  },
  {
    key: "roads-bc",
    service: "roads",
    tier: "county",
    label: "B and C roads in poor condition",
    explain: `The share of the B and C roads that ${WORN}. These are the smaller roads between towns and villages, and the busier ones within them.`,
    unit: "percent",
    decimals: 0,
    period: "year",
    source: ROADS,
  },
  {
    key: "roads-minor",
    service: "roads",
    tier: "county",
    label: "Smaller roads in poor condition",
    explain: `The share of all other roads that ${WORN}. Most residential streets and country lanes are in this group.`,
    unit: "percent",
    decimals: 0,
    period: "year",
    note: ROAD_METHOD,
    source: ROADS,
  },
  {
    key: "recycling",
    service: "waste",
    tier: "district",
    label: "Waste from homes recycled, reused or composted",
    explain: "The share of all the waste collected from homes.",
    unit: "percent",
    decimals: 1,
    period: "year",
    source: WASTE,
  },
  {
    key: "rubbish-per-home",
    service: "waste",
    tier: "district",
    label: "Rubbish left after recycling, for each home",
    explain: "What homes threw away over the year that wasn't recycled, reused or composted.",
    unit: "kg",
    decimals: 0,
    period: "year",
    source: WASTE,
  },
];

/** What people who use a service say about it, in a survey that asks the same question everywhere, so it can be set beside England's answer. */
export interface EnglishSurvey {
  key: string;
  service: ServiceId;
  tier: Tier;
  /** "64% of {who} {said}." */
  who: string;
  said: string;
  /** How the survey is done, for someone who has never heard of it. */
  explain: string;
  note?: string;
  source: { title: string; url: string };
}

export const ENGLISH_SURVEYS: EnglishSurvey[] = [
  {
    key: "care-users",
    service: "social-care",
    tier: "county",
    who: "adults who get care or support through the council",
    said: "were very or extremely satisfied with it",
    explain: "Every council asks a sample of them the same questions each year.",
    source: CARE,
  },
  {
    key: "carers",
    service: "social-care",
    tier: "county",
    who: "unpaid carers the council knows of",
    said: "were very or extremely satisfied with the help they and the person they look after had",
    explain: "Every council asks a sample of them the same questions every two years.",
    source: CARE,
  },
  {
    key: "tenants",
    service: "housing",
    tier: "district",
    who: "council tenants",
    said: "were satisfied with the council as their landlord",
    explain: "Every council with 1,000 homes or more has to ask. Half of them had a lower share than the one in the middle, and half a higher one.",
    note: "Each council chooses whether to ask by phone, by post, online or at the door, and that can change the answers.",
    source: TENANTS,
  },
];

export interface EnglishSpendingLine extends SpendingLine {
  tier: Tier;
  /** The return the lines are in: the summary of services, highways and transport, or culture, environment and planning. */
  form: "RSX" | "RO2" | "RO5";
}

export const ENGLISH_SPENDING_LINES: EnglishSpendingLine[] = [
  { key: "spend-social-care", service: "social-care", tier: "county", form: "RSX", label: "Social care for adults and children", lines: ["Children Social Care", "Adult Social Care"] },
  {
    key: "spend-roads",
    service: "roads",
    tier: "county",
    form: "RO2",
    label: "Repairing, gritting and lighting roads",
    lines: [
      "Structural maintenance - principal roads",
      "Structural maintenance - other LA roads",
      "Structural maintenance - bridges",
      "Environmental, safety and routine maintenance - principal roads",
      "Environmental, safety and routine maintenance - other LA roads",
      "Winter service",
      "Street lighting (including energy costs)",
    ],
    note: "This is day-to-day work. Rebuilding roads and bridges is often paid for from a separate budget for big projects, which isn't counted here.",
  },
  {
    key: "spend-waste",
    service: "waste",
    tier: "district",
    form: "RO5",
    label: "Collecting rubbish and recycling",
    lines: ["Waste collection", "Trade waste", "Recycling", "Waste minimisation"],
    note: "Getting rid of the waste afterwards isn't counted, because some councils pay for that through a joint authority or the county council.",
  },
  { key: "spend-streets", service: "waste", tier: "district", form: "RO5", label: "Street cleaning", lines: ["Street cleansing (not chargeable to Highways)"], note: "Councils can pay for some street cleaning from their roads budget. That part isn't counted here." },
  {
    key: "spend-planning",
    service: "planning",
    tier: "district",
    form: "RO5",
    label: "Planning and building control",
    lines: ["Building control", "Development control", "Conservation and listed buildings planning policy", "Other planning policy"],
  },
  { key: "spend-leisure", service: "leisure", tier: "district", form: "RO5", label: "Culture, sport and parks", lines: ["TOTAL CULTURAL AND RELATED SERVICES"], note: "Libraries are counted where the council runs them." },
  {
    key: "spend-environmental-health",
    service: "environmental-health",
    tier: "district",
    form: "RO5",
    label: "Environmental health",
    lines: ["Food safety", "Environmental protection; noise and nuisance", "Health and safety", "Pest control", "Animal and public health; infectious disease control"],
  },
];

/**
 * Where there is both a county council and a district council: which of them runs the service, and what the other one
 * does that belongs to it. "{county}" is the county council's name. The sentences go on both councils' pages.
 */
export const TWO_TIERS: Record<ServiceId, { run: Tier | "both"; other?: string }> = {
  schools: { run: "county" },
  "social-care": { run: "county" },
  housing: { run: "district" },
  roads: { run: "county", other: "Car parks are mostly run by district councils." },
  waste: { run: "district", other: "{county} is responsible for getting rid of the waste once it has been collected, and for the recycling centres." },
  planning: { run: "district", other: "{county} decides applications for quarries, waste sites and its own buildings." },
  leisure: { run: "district", other: "{county} is responsible for the libraries." },
  "environmental-health": { run: "district" },
  economy: { run: "both", other: "{county} and the district councils there all do some of this." },
};

export const ENGLISH_GAPS: Partial<Record<ServiceId, string>> = {
  leisure: "We have no official figure for these services yet.",
  "environmental-health": "We have no official figure for this service yet.",
  economy: "We know of no official figure for this service. How many people are in work depends on far more than the council.",
};

/** The three landlord figures have no row for a council that isn't on the regulator's list. */
export const NOT_A_LANDLORD = "The regulator publishes figures for councils that own 1,000 homes or more. This council isn't on its list.";
