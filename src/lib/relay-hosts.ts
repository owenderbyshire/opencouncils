/**
 * Council sites the data pipeline can't reach properly from GitHub's
 * machines, so it asks the website (hosted in London) to fetch them instead.
 * The relay fetches these hosts only, so it can't be used for anything else.
 */

/** Refuse connections from GitHub's machines: the pipeline always goes through the relay. */
export const PIPELINE_RELAY_HOSTS = new Set([
  "democracy.caerphilly.gov.uk",
  "moderngov.denbighshire.gov.uk",
  "committeemeetings.flintshire.gov.uk",
  "moderngov.wrexham.gov.uk",
  // Development plan documents that refuse GitHub's machines (November 2026).
  "swansea.gov.uk",
  "en.powys.gov.uk",
  "caerphilly.gov.uk",
  // Caerphilly's planning register refuses GitHub's machines (November 2026).
  "publicaccess.caerphilly.gov.uk",
  // Brighton and Hove's ModernGov site times out for GitHub's machines (checked 29 November 2026).
  "democracy.brighton-hove.gov.uk",
]);

/**
 * Hosts the relay must never fetch, whatever else lists them. The relay is for sites whose networks drop cloud
 * machines. It is never a way past a bot check, a firewall's explicit refusal or a robots.txt that closes our
 * paths. Checked in the pipeline's reader and in the relay itself (tests/relay-scope.test.ts).
 */
export const RELAY_NEVER: Readonly<Record<string, string>> = {
  "committees.bolsover.gov.uk": "answers with a bot-check page (Cloudflare, HTTP 403); we do not get past bot checks",
  "democracy.wandsworth.gov.uk": "its robots.txt closes the paths the reader uses",
  "democracy.anglesey.gov.wales": "its firewall answers with an explicit 403 (CloudFront, request blocked); only with the owner's say-so after seeing that",
  "democratic.bridgend.gov.uk": "its certificate does not match its address; the council has to fix that",
};

/** Refuse report downloads from GitHub's machines. Checked by hand through the relay before the pipeline uses it. */
const REPORT_HOSTS = [
  "cardiff.moderngov.co.uk",
  "powys.moderngov.co.uk",
  "powysw.moderngov.co.uk",
  "torfaen.moderngov.co.uk",
  "rctcbc.moderngov.co.uk",
  "democracy.blaenau-gwent.gov.uk",
  "democracy.npt.gov.uk",
  // Planning registers that refuse GitHub's machines (checked by hand).
  "www.cardiffidoxcloud.wales",
  "publicaccess.newport.gov.uk",
  "property.swansea.gov.uk",
  "amg.gwynedd.llyw.cymru",
  "ceredigion-online.tascomi.com",
  "developmentservices.blaenau-gwent.gov.uk",
  "planning.denbighshire.gov.uk",
];

/** Every host the relay will fetch. */
export const RELAY_HOSTS = new Set([...PIPELINE_RELAY_HOSTS, ...REPORT_HOSTS].filter((h) => !(h in RELAY_NEVER)));
