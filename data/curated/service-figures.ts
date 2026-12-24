/**
 * What councils do, in the one order used for every council, and the official figures that say something about each
 * service in Wales (England's are in service-figures-england.ts). Shown beside what residents told their own council
 * (residents-surveys.ts) in the campaigns tool on Edau UK, through /api/v1/council-services.
 *
 * The same measures for every council in a nation, always beside the nation's own figure. A figure is never called
 * good or bad, councils are never ranked, and a service with no official figure says so. Left out, and why:
 *
 * - Fly-tipping: the Welsh Government says how it is recorded "may vary between local authorities".
 * - How long adults wait for care: councils that send nothing are filled in from the month before.
 * - What happens after adult reablement care: councils record it in clearly different ways.
 * - Where looked-after children live: withheld for the councils with few of them.
 * - Road casualties: they depend on far more than the council.
 * - What a council spends on housing and on economic development: the first is swollen by housing benefit, and the
 *   second swings with grants passed on to others (from less than nothing to £237 a person in 2025-26).
 */

export const SERVICES = [
  { id: "schools", name: "Schools", about: "State schools, school places, school transport, and help for pupils who need more support." },
  { id: "social-care", name: "Social care", about: "Care for older and disabled adults, and help and protection for children." },
  { id: "housing", name: "Housing and homelessness", about: "Helping people who are homeless or could lose their home, and council housing where the council still has it." },
  { id: "roads", name: "Roads and transport", about: "Looking after local roads, pavements and street lights, and paying for some bus services." },
  { id: "waste", name: "Rubbish, recycling and clean streets", about: "Collecting and dealing with waste, and keeping streets clean." },
  { id: "planning", name: "Planning", about: "Deciding what can be built and where, and checking that building work is safe." },
  { id: "leisure", name: "Leisure, parks and culture", about: "Libraries, sports centres, parks, museums and tourism." },
  { id: "environmental-health", name: "Environmental health", about: "Food hygiene, noise, pollution and pests." },
  { id: "economy", name: "Jobs and the local economy", about: "Help for businesses, town centres and people looking for work." },
] as const;

export type ServiceId = (typeof SERVICES)[number]["id"];

/** How a figure reads: a share out of 100, points, a number for every 1,000 households or 10,000 people, kilograms or pounds. */
export type ServiceUnit = "percent" | "points" | "per-1000" | "per-10000" | "kg" | "pounds";

/** What a period in the table is. It decides the words for it, and which one is "the year before". */
export type ServicePeriod = "school-year" | "year" | "year-end" | "day";

export interface ServiceMeasure {
  key: string;
  service: ServiceId;
  label: string;
  /** What it counts, for someone who has never seen it. */
  explain: string;
  unit: ServiceUnit;
  /** Decimal places a page shows. */
  decimals: 0 | 1;
  period: ServicePeriod;
  /** The publisher's caution, in our words, shown with the figure. */
  note?: string;
  /** A level set in law for one year, shown only with that year's figure. */
  target?: { period: string; value: number; label: string };
  source: { title: string; url: string };
}

const STATSWALES = "https://stats.gov.wales/en-GB";

/** One published table: its id and the reference codes that leave one row for each council and period. */
export interface Table {
  dataset: string;
  filters: Record<string, string[]>;
  /** The table's column of councils. Null where the whole table is Wales. */
  area: string | null;
  period: string;
  /** The code that stands for Wales, where the table has more than one. */
  wales?: string;
}

export type WelshMeasure = ServiceMeasure & {
  read:
    | { how: "published"; councils: Table; /** Where the figure for Wales is in a table of its own. */ wales?: Table }
    /** One published count as a share of another in the same table, told apart by the code in `column`. */
    | { how: "share"; table: Table; column: string; top: string; of: string }
    /** A published count for every 10,000 people, by the latest population estimate. */
    | { how: "per-10000"; table: Table };
};

const attendance = (dataset: string, area: string | null): Table => ({ dataset, filters: { Measure: ["attend_percent"] }, area, period: "Academic year" });
const homelessness = (outcome: string): Table => ({ dataset: "e856209f-09d4-4e98-824c-19c101813f67", filters: { Measure: ["3"], Outcomes: [outcome] }, area: "Area", period: "Period" });

const IN_DEVELOPMENT = "The Welsh Government says these statistics are still in development, so take them with care.";

/** Wales: the Welsh Government's own tables (StatsWales), Open Government Licence. */
export const WELSH_MEASURES: WelshMeasure[] = [
  {
    key: "attendance-secondary",
    service: "schools",
    label: "School attendance, ages 11 to 15",
    explain: "Out of every 100 half-days these pupils could have been in school, how many they were. State schools, from September to the late May holiday.",
    unit: "percent",
    decimals: 1,
    period: "school-year",
    source: { title: "Welsh Government, attendance of pupils of secondary school age", url: `${STATSWALES}/c12083b4-a874-45d4-bf25-0653f5564223` },
    read: { how: "published", councils: attendance("c12083b4-a874-45d4-bf25-0653f5564223", "Local authority"), wales: attendance("6eab4af9-8892-4361-88f4-4d60544993b1", null) },
  },
  {
    key: "attendance-primary",
    service: "schools",
    label: "School attendance, ages 5 to 10",
    explain: "The same for younger pupils, but over the whole school year, so it can't be compared with the figure for older ones.",
    unit: "percent",
    decimals: 1,
    period: "school-year",
    source: { title: "Welsh Government, attendance of pupils of primary school age", url: `${STATSWALES}/47663be1-3155-41f2-81a2-d68cd490aba9` },
    read: { how: "published", councils: attendance("47663be1-3155-41f2-81a2-d68cd490aba9", "Local authority"), wales: attendance("e3cb588b-b2c5-4d2a-9795-a8d970be08f7", null) },
  },
  {
    key: "exam-points",
    service: "schools",
    label: "Exam points for each pupil, end of Year 11",
    explain: "Each pupil's nine best results, turned into points and averaged. They have to include English or Welsh, maths and science. A grade C is worth 40 points, so nine Cs make 360.",
    unit: "points",
    decimals: 1,
    period: "school-year",
    source: { title: "Welsh Government, examination results by council", url: `${STATSWALES}/38e7000c-e2d0-4935-89e0-b705093a4683` },
    read: { how: "published", councils: { dataset: "38e7000c-e2d0-4935-89e0-b705093a4683", filters: { "Measure Labels": ["Capped 9 rev"], Gender: ["P"], FSMeligible: ["Tot"] }, area: "Local authority", period: "Year" } },
  },
  {
    key: "child-assessments",
    service: "social-care",
    label: "Children's assessments finished in time",
    explain: "When a child may need care or support, the council works out what help they need. It has 42 working days to finish. This is the share it finished in time.",
    unit: "percent",
    decimals: 1,
    period: "year",
    note: IN_DEVELOPMENT,
    source: { title: "Welsh Government, children's contacts and assessments in social services", url: `${STATSWALES}/4e6e2c82-3a7d-4abf-b19d-c475a24534cf` },
    read: { how: "share", table: { dataset: "4e6e2c82-3a7d-4abf-b19d-c475a24534cf", filters: { RefCode: ["1011", "411"] }, area: "Local Authority", period: "Year" }, column: "Data description", top: "1011", of: "411" },
  },
  {
    key: "children-looked-after",
    service: "social-care",
    label: "Children the council looks after, for every 10,000",
    explain: "Children in foster care, children's homes and other care on 31 March, for every 10,000 people under 18. It shows how much care is needed. It says nothing about how good that care is.",
    unit: "per-10000",
    decimals: 0,
    period: "year-end",
    note: IN_DEVELOPMENT,
    source: { title: "Welsh Government, children looked after by local authorities", url: `${STATSWALES}/7c684fb9-452b-4ca5-9dee-1c4baec412ff` },
    read: { how: "published", councils: { dataset: "7c684fb9-452b-4ca5-9dee-1c4baec412ff", filters: { MeasureRef: ["CLAPerPop"] }, area: "Local Authority", period: "Year" } },
  },
  {
    key: "homelessness-prevented",
    service: "housing",
    label: "Homelessness prevented",
    explain: "Of the households at risk of losing their home that the council had to help, the share left with somewhere to live that was likely to last six months or more.",
    unit: "percent",
    decimals: 0,
    period: "year",
    source: { title: "Welsh Government, homelessness by outcome", url: `${STATSWALES}/e856209f-09d4-4e98-824c-19c101813f67` },
    read: { how: "published", councils: homelessness("2") },
  },
  {
    key: "homelessness-relieved",
    service: "housing",
    label: "Homeless households found a home",
    explain: "Of the households already homeless that the council had to help, the share found somewhere to live that was likely to last six months or more.",
    unit: "percent",
    decimals: 0,
    period: "year",
    source: { title: "Welsh Government, homelessness by outcome", url: `${STATSWALES}/e856209f-09d4-4e98-824c-19c101813f67` },
    read: { how: "published", councils: homelessness("4") },
  },
  {
    key: "temporary-accommodation",
    service: "housing",
    label: "Homeless people in temporary housing, for every 10,000",
    explain: "People the council had placed in hostels, hotels and other short-term housing on that day, for every 10,000 people living in the area.",
    unit: "per-10000",
    decimals: 0,
    period: "day",
    source: { title: "Welsh Government, homeless people in temporary accommodation", url: `${STATSWALES}/35713e0f-e755-4444-ab14-915d8d9432e1` },
    read: { how: "per-10000", table: { dataset: "35713e0f-e755-4444-ab14-915d8d9432e1", filters: { AccommodationType: ["10"], Measure: ["1"] }, area: "Area", period: "Period" } },
  },
  {
    key: "recycling",
    service: "waste",
    label: "Waste recycled, reused or composted",
    explain: "The share of all the waste the council collected, from homes and from other places.",
    unit: "percent",
    decimals: 1,
    period: "year",
    note: "The Welsh Government says too much wood was counted as recycled. It thinks the true figure for Wales is at least one point lower, and between one and five points lower in some councils, so it can't be used to compare one council with another.",
    target: { period: "202425", value: 70, label: "The target set in law for 2024-25" },
    source: { title: "Welsh Government, local authority municipal waste", url: `${STATSWALES}/f9314a75-6c2b-4baf-b8ef-383a2bc06125` },
    read: { how: "published", councils: { dataset: "f9314a75-6c2b-4baf-b8ef-383a2bc06125", filters: { measure_code_sw3: ["13"] }, area: "Area", period: "Year" } },
  },
  {
    key: "rubbish-per-person",
    service: "waste",
    label: "Rubbish left after recycling, for each person",
    explain: "What homes threw away over the year that wasn't recycled, reused or composted.",
    unit: "kg",
    decimals: 0,
    period: "year",
    source: { title: "Welsh Government, residual household waste for each person", url: `${STATSWALES}/080804d5-8454-4f50-ae9e-5e0a2a4d22cd` },
    read: { how: "published", councils: { dataset: "080804d5-8454-4f50-ae9e-5e0a2a4d22cd", filters: { variable_code: ["8"] }, area: "Area", period: "Year" } },
  },
];

export const WELSH_POPULATION: Table = { dataset: "82d9faea-b515-41cd-aedb-8f4594f66ce5", filters: { AgeCode: ["AllAges"], SexCode: ["P"], Measure: ["1"] }, area: "Area", period: "Year" };

/**
 * What a council spends on a service for each person living there: the lines of its yearly accounts that belong to the
 * service, added up and divided by the population. It is money after fees and other income, and it includes what
 * grants paid for. Adding the lines up gives the Welsh Government's own figure per head where it publishes one.
 */
export interface SpendingLine {
  key: string;
  service: ServiceId;
  label: string;
  /** Codes of the lines in the table. */
  lines: string[];
  /** Said under the figure, where a line leaves something out. */
  note?: string;
}

/** Wales here is the 22 councils together. The table's own "Total Wales" has the police, fire services and national parks in it too. */
export const WELSH_SPENDING: Table = { dataset: "b483d2c5-e60e-4dfb-b03a-49df9e1931a0", filters: { ColumnRef: ["4"] }, area: "Authority", period: "Year", wales: "W92000004" };
export const WELSH_SPENDING_SOURCE = { title: "Welsh Government, revenue outturn expenditure", url: `${STATSWALES}/${WELSH_SPENDING.dataset}` };

export const WELSH_SPENDING_LINES: SpendingLine[] = [
  { key: "spend-education", service: "schools", label: "Schools and other education", lines: ["1", "2"] },
  { key: "spend-social-care", service: "social-care", label: "Social care for adults and children", lines: ["6", "6.5", "7", "8"] },
  { key: "spend-roads", service: "roads", label: "Roads and transport", lines: ["3", "4", "5"] },
  { key: "spend-waste", service: "waste", label: "Rubbish and recycling", lines: ["23.1"] },
  // The table's own name for it is "Street cleansing (not chargeable to highways)": 49p a person in Flintshire, £35 in Merthyr Tydfil.
  { key: "spend-streets", service: "waste", label: "Street cleaning", lines: ["18"], note: "Councils can pay for some street cleaning from their roads budget. That part is counted with roads." },
  { key: "spend-planning", service: "planning", label: "Planning and building control", lines: ["25", "26", "27"] },
  { key: "spend-leisure", service: "leisure", label: "Libraries, museums, sport, parks and tourism", lines: ["10", "11", "12", "13", "14"] },
  { key: "spend-environmental-health", service: "environmental-health", label: "Environmental health", lines: ["17"] },
];

/** A service no official figure covers: said on the page, with where that comes from. */
export const WELSH_GAPS: Partial<Record<ServiceId, { text: string; source?: { title: string; url: string } }>> = {
  roads: {
    text: "There is no official figure for how good each council's roads are. The Welsh Government says it no longer collects one.",
    source: { title: "Welsh Government, road lengths and conditions, 2025 to 2026", url: "https://www.gov.wales/road-lengths-and-conditions-april-2025-march-2026-html" },
  },
  leisure: { text: "We have no official figure for these services yet." },
  "environmental-health": { text: "We have no official figure for this service yet." },
  economy: { text: "We know of no official figure for this service. How many people are in work depends on far more than the council." },
};
