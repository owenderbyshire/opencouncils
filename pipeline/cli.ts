/**
 * Pipeline command line. Copied from OpenSenedd and adapted.
 *
 *   pnpm pipeline <job> [--flag value ...]
 *   pnpm pipeline daily            # everything the nightly schedule runs
 *   pnpm pipeline list             # show available jobs
 *   pnpm pipeline daily --council cardiff
 *   pnpm pipeline daily --after meeting-details   # only the jobs after that one, to finish a run that broke off there
 *
 * Each job records its outcome in the pipeline_runs table. When jobs change
 * data, the CLI tells the website which cached pages to refresh (if
 * SITE_URL and REVALIDATE_SECRET are set).
 */
import "dotenv/config";
import type { Job } from "./lib/job";
import { runPipeline } from "./lib/run";
import { seedJob } from "./jobs/seed";
import { committeesJob } from "./jobs/committees";
import { councillorsJob } from "./jobs/councillors";
import { authoritiesJob } from "./jobs/authorities";
import { meetingDetailsJob, meetingsJob } from "./jobs/meetings";
import { summariesJob } from "./jobs/summaries";
import { ldpFindJob, ldpJob, ldpReportJob } from "./jobs/ldp";
import { ldpAreasJob } from "./jobs/ldp-areas";
import { ldpWatchJob } from "./jobs/ldp-watch";
import { planningHistoryJob } from "./jobs/planning-history";
import { planningProbeJob } from "./jobs/planning-probe";
import { planningJoinReportJob } from "./jobs/planning-join-report";
import { planningSourcesReportJob } from "./jobs/planning-sources-report";
import { planningDraftReportJob } from "./jobs/planning-draft-report";
import { planningFiguresJob } from "./jobs/planning-figures";
import { planningGuideJob } from "./jobs/planning-guide";
import { planningReasonsJob } from "./jobs/planning-reasons";
import { planningOfficialJob } from "./jobs/planning-official";
import { planningAppealsJob } from "./jobs/planning-appeals";
import { planningPlanitJob } from "./jobs/planning-planit";
import { planningPlansJob } from "./jobs/planning-plans";
import { planningRegistersJob } from "./jobs/planning-registers";
import { planningWalesJob } from "./jobs/planning-wales";
import { topicBriefsJob } from "./jobs/topic-briefs";
import { councilBriefsJob } from "./jobs/council-briefs";
import { councilPapersJob } from "./jobs/council-papers";
import { indexJob } from "./jobs/index";
import { probeJob } from "./jobs/probe";
import { refusalReportJob } from "./jobs/refusal-report";
import { recordsReportJob } from "./jobs/records-report";
import { misplacedRecordsJob } from "./jobs/misplaced-records";
import { compositionsJob } from "./jobs/compositions";
import { climateJob } from "./jobs/climate";
import { wdtkJob } from "./jobs/wdtk";
import { placesJob } from "./jobs/places";
import { DAILY_SEQUENCE } from "./sequences";
import { councilDataJob } from "./jobs/council-data";
import { digestJob } from "./jobs/digest";
import { briefingsJob } from "./jobs/briefings";
import { expireSubscribersJob } from "./jobs/expire-subscribers";
import { planningJob } from "./jobs/planning";
import { statsWalesProbeJob } from "./jobs/statswales-probe";
import { performanceJob } from "./jobs/performance";
import { historyJob } from "./jobs/history";
import { byElectionsJob } from "./jobs/by-elections";
import { electionResultsJob } from "./jobs/election-results";
import { electionDayJob } from "./jobs/election-day";
import { wardByElectionsJob } from "./jobs/ward-by-elections";
import { wardResultsJob } from "./jobs/ward-results";
import { peopleStoredJob } from "./jobs/people-stored";
import { withheldNamesJob } from "./jobs/withheld-names";
import { pastResultsJob } from "./jobs/past-results";
import { wardProfilesJob } from "./jobs/ward-profiles";
import { censusAreasJob } from "./jobs/census-areas";
import { regulatorsJob } from "./jobs/regulators";
import { councilServicesJob } from "./jobs/council-services";
import { councilServicesEnglandJob } from "./jobs/council-services-england";
import { councilTaxJob } from "./jobs/council-tax";
import { ombudsmanJob } from "./jobs/ombudsman";
import { ombudsmanWalesJob } from "./jobs/ombudsman-wales";
import { idoxProbeJob } from "./jobs/idox-probe";
import { idoxJob } from "./jobs/idox";
import { planningRegisterJob } from "./jobs/planning-register";
import { arcusJob } from "./jobs/arcus";
import { consultationsJob } from "./jobs/consultations";
import { valeJob } from "./jobs/vale";
import { pastDecisionsJob } from "./jobs/past-decisions";
import { strayCodesJob } from "./jobs/stray-codes";
import { cmisJob } from "./jobs/cmis";
import { cmisPapersJob } from "./jobs/cmis-papers";
import { issuesJob } from "./jobs/issues";
import { alertsJob } from "./jobs/alerts";
import { regroundJob } from "./jobs/summaries";
import { welshFixesJob } from "./jobs/welsh-fixes";
import { checksJob } from "./jobs/checks";
import { executivePostsJob } from "./jobs/executive-posts";
import { forwardPlansJob } from "./jobs/forward-plans";
import { watchdogsJob } from "./jobs/watchdogs";
import { censusJob } from "./jobs/census";
import { censusProbeJob } from "./jobs/census-probe";
import { pageOutlineJob } from "./jobs/page-outline";
import { readDaysJob } from "./jobs/read-days";

const JOBS: Record<string, Job> = {
  seed: seedJob,
  committees: committeesJob,
  councillors: councillorsJob,
  meetings: meetingsJob,
  "meeting-details": meetingDetailsJob,
  summaries: summariesJob,
  authorities: authoritiesJob,
  ldp: ldpJob,
  "ldp-report": ldpReportJob,
  "ldp-find": ldpFindJob,
  "ldp-areas": ldpAreasJob,
  "ldp-watch": ldpWatchJob,
  "planning-history": planningHistoryJob,
  "planning-probe": planningProbeJob,
  "planning-join-report": planningJoinReportJob,
  "planning-sources-report": planningSourcesReportJob,
  "planning-draft-report": planningDraftReportJob,
  "planning-figures": planningFiguresJob,
  "planning-guide": planningGuideJob,
  "planning-reasons": planningReasonsJob,
  "planning-official": planningOfficialJob,
  "planning-appeals": planningAppealsJob,
  "planning-planit": planningPlanitJob,
  "planning-plans": planningPlansJob,
  "planning-registers": planningRegistersJob,
  "planning-wales": planningWalesJob,
  "topic-briefs": topicBriefsJob,
  "council-briefs": councilBriefsJob,
  "council-papers": councilPapersJob,
  index: indexJob,
  probe: probeJob,
  "refusal-report": refusalReportJob,
  "records-report": recordsReportJob,
  "misplaced-records": misplacedRecordsJob,
  compositions: compositionsJob,
  climate: climateJob,
  wdtk: wdtkJob,
  places: placesJob,
  "council-data": councilDataJob,
  digest: digestJob,
  briefings: briefingsJob,
  "expire-subscribers": expireSubscribersJob,
  "read-days": readDaysJob,
  planning: planningJob,
  "statswales-probe": statsWalesProbeJob,
  performance: performanceJob,
  history: historyJob,
  "by-elections": byElectionsJob,
  "election-results": electionResultsJob,
  "election-day": electionDayJob,
  "ward-results": wardResultsJob,
  "past-results": pastResultsJob,
  "ward-by-elections": wardByElectionsJob,
  "withheld-names": withheldNamesJob,
  "people-stored": peopleStoredJob,
  "ward-profiles": wardProfilesJob,
  "census-areas": censusAreasJob,
  regulators: regulatorsJob,
  "council-services": councilServicesJob,
  "council-services-england": councilServicesEnglandJob,
  "council-tax": councilTaxJob,
  ombudsman: ombudsmanJob,
  "ombudsman-wales": ombudsmanWalesJob,
  "idox-probe": idoxProbeJob,
  idox: idoxJob,
  "planning-register": planningRegisterJob,
  arcus: arcusJob,
  consultations: consultationsJob,
  vale: valeJob,
  "past-decisions": pastDecisionsJob,
  "stray-codes": strayCodesJob,
  cmis: cmisJob,
  "cmis-papers": cmisPapersJob,
  issues: issuesJob,
  alerts: alertsJob,
  reground: regroundJob,
  "welsh-fixes": welshFixesJob,
  checks: checksJob,
  "executive-posts": executivePostsJob,
  "forward-plans": forwardPlansJob,
  watchdogs: watchdogsJob,
  census: censusJob,
  "census-probe": censusProbeJob,
  "page-outline": pageOutlineJob,
};

const SEQUENCES: Record<string, string[]> = {
  daily: [...DAILY_SEQUENCE],
  // Three times a day: new planning applications, then alerts about them.
  "planning-alerts": ["planning", "idox", "planning-register", "arcus", "alerts"],
  // History: `pnpm pipeline backfill --council cardiff --from 2022-05-01`.
  // Safe to run again: meetings already settled are skipped.
  backfill: ["seed", "committees", "councillors", "meetings", "meeting-details", "summaries", "index"],
  // Every six hours: more councils' meeting history, as many as fit in four hours (pipeline/jobs/history.ts).
  "history-runs": ["history"],
};

export function registerJob(job: Job) {
  JOBS[job.name] = job;
}

export function registerSequence(name: string, steps: string[]) {
  SEQUENCES[name] = steps;
}

runPipeline(JOBS, SEQUENCES);
