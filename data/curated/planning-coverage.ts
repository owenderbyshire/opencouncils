/**
 * Councils outside Wales whose planning applications OpenCouncils reads from the council's own planning register
 * (pipeline/jobs/arcus.ts). A council is listed here once a read of its register from the pipeline has worked;
 * its planning pages are routed from this list (src/lib/planning-coverage.ts). `register` is the public search
 * the council's own website links to, checked 15 December 2026.
 */
export interface CoveredRegister {
  /** The council's id. */
  id: string;
  nation: "england";
  register: string;
}

const row = (id: string, register: string): CoveredRegister => ({ id, nation: "england", register });

export const COVERED_REGISTERS: CoveredRegister[] = [
  row("ashford", "https://ashfordboroughcouncil.my.site.com/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("burnley", "https://burnleycouncil.my.site.com/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("cumberland", "https://cumberlandcouncil.my.site.com/pr3/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("epping-forest", "https://eppingforestdc.my.site.com/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("folkestone-and-hythe", "https://folkestonehythedc.my.site.com/PR3/s/be-register-view?c__r=Arcus_BE_Public_Register"),
  row("haringey", "https://londonboroughofharingey.my.site.com/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("havant", "https://service.havant.gov.uk/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("manchester", "https://arcusbe.manchester.gov.uk/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("reading", "https://publicregister.reading.gov.uk/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("rochdale", "https://account.rochdale.gov.uk/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
  row("salford", "https://salfordcitycouncil.my.site.com/pr/s/register-view?c__r=Arcus_BE_Public_Register"),
];

export const coveredRegister = (id: string) => COVERED_REGISTERS.find((r) => r.id === id);
