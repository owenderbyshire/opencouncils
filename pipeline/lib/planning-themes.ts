/** What a planning application is for, in the words a member of the public would use, from its own description. */
export type PlanningTheme =
  | "conditions" | "certificate" | "notice" | "trees" | "adverts" | "listed" | "loft" | "shared-house" | "new-homes" | "in-principle" | "extension" | "farm"
  | "outbuilding" | "energy" | "access" | "change-of-use" | "windows-doors" | "phone-mast" | "amendment" | "other";

/** A home of any kind that isn't there yet. "The house", "public house", "care home", "home office" and "flat roof" are not. */
const HOME = String.raw`(?<!\b(?:the|existing|main|host|parent|public|guest|green|glass|summer|play|tree|pool|boat|club|coach|pump|gate|boiler|hen|poultry|care|nursing|children['’]?s|funeral|mobile|park|holiday|motor)[- ])(?:dwellings?|dwelling[- ]?houses?|(?:town[- ]?)?houses?|bungalows?|homes?(?![- ](?:office|gym|work|cinema|studio))|residential units?|flats?(?![- ]roof)|apartments?|maisonettes?)\b`;
/** Words that lead up to one: "two new detached". */
const SOME = String.raw`(?:(?:\d+(?!\d)|(?:proposed|new|replacement|a|an|one|two|three|four|five|six|seven|eight|nine|ten|single|additional|further|pair of|nos?|bed(?:room)?s?|person|storey|story|and a half|detached|semi|terraced|self[- ]build|self[- ]contained|affordable|separate|independent|private|residential|family|studio|starter|(?:use )?class c3)\b|[-,x().])\s*)`;
/** What may stand between "erection of" and the homes: up to 90 letters that name no other kind of building work. */
const BETWEEN = String.raw`(?:(?!\b(?:garages?|sheds?|outbuildings?|annexe?s?|extensions?|garden (?:room|building|studio|office)|gym|workshops?|car ?ports?|stables?|kennels?|stores?|fenc\w+|walls?|gates?|decking|balcon\w+|canopy|pergola|porch|conservatory|windows?|rooflights?|dormers?|agricultural (?:storage|buildings?)|swimming|driveway|parking|entrance|ramp|steps|hardstanding|boundary|roofs?|drainage|sewage|septic|solar|ancillary|incidental|curtilage|to (?:the )?(?:front|rear|side))\b)(?:nos?\.|[^.;])){0,90}?`;
/** Parts of a home that are converted without changing what it is used for. */
const PART = String.raw`(?:loft|attic|garage|roof ?space|roof|conservatory|basement|cellar)`;
const OLD_USE = String.raw`(?:barns?|steadings?|byres?|mills?|chapel|church|agricultural buildings?|farm buildings?|warehouse|offices?|shop|school|public house|pub|hotel|bank)`;

const RULES: Array<[PlanningTheme, RegExp]> = [
  ["amendment", /\bnon[- ]?material|\b(variation|removal|relaxation) of (the |planning )*conditions?\b|\b(vary|remove) (the |planning )*conditions?\b|without compl(ying|iance) with (the )?conditions?|minor material amendment|\bs(ection)? ?(42|73)\b/i],
  ["conditions", /discharge of|details (pursuant|reserved|submitted(?! are\b))|approval of details|\bpursuant to condition/i],
  ["trees", /\btpo\b|\btrees?\b.*(fell|crown|prun|reduc|remov|pollard)|(fell|crown|prun|reduc|pollard)\w*\b.*\b(trees?|oak|ash|sycamore|lime|beech|willow|conifer|cypress|birch|maple|pine|cedar)s?\b/i],
  ["phone-mast", /telecommunication|\bmast\b|monopole|antenna|\b5g\b/i],
  ["adverts", /\badvert|\bsignage\b|fascia sign|illuminated (sign|fascia)|hoarding sign/i],
  ["certificate", /lawful (development|use|existing|proposed|commencement|implementation)|lawfully (commenced|implemented|begun|started)|certificate of lawful|lawfulness/i],
  // Using a building or land for something else comes before anything built to go with it.
  ["shared-house", /\bhmos?\b|multiple occupation|multi[- ]occupa/i],
  ["change-of-use", /\bchang(e|ing) (of|the) use\b|newid defnydd|\bconver\w+ .{0,60}\b(salon|shop|(?<!home )office|caf[eé]|restaurant|nursery|clinic|retail|commercial)\b|^\W*((proposed|retrospective|continued|temporary|part|the|full|planning|application|permission|for) )*use (of|as) (?!(\w+ ){0,3}(garage|loft|attic|outbuilding))/i],
  ["change-of-use", new RegExp(String.raw`\b${OLD_USE} conversion|(?<!\b${PART}\s)\bconver(?:t|ted|ting|sion)\b(?! (?:of )?(?:(?:the|a|an|existing|integral|attached|detached|remaining|domestic|double|single|part) )*${PART})(?: (?:of )?(?:(?:the|a|an|existing|former|redundant|traditional|agricultural|stone|vacant|two|three) )*${OLD_USE}\b|[^;]{0,120}?\b(?:in)?to (?:(?:form|provide|create) )?${SOME}*(?:${HOME}|residential (?:use|accommodation)|holiday (?:let|accommodation|unit|cottage)))|\binto ${SOME}+${HOME}`, "i")],
  // An extension or a new roof that holds new homes is not a home extension.
  ["new-homes", new RegExp(String.raw`\b(?:to (?:provide|create|form)|comprising|containing|consisting of)(?: up to)? ${SOME}+(?:dwellings|dwelling[- ]?houses|houses|bungalows|homes|residential units|flats|apartments|maisonettes)\b`, "i")],
  ["loft", /\bloft\b|\battic\b|dormer|hip[- ]to[- ]gable|(?<!\b(flat|pitched|sloping|hipped)[- ])roof (extension|enlargement)/i],
  // Nor is a bigger shop, school or hotel.
  ["other", /^(?=.*\b(hotel|warehouse|factory|industrial|school|classrooms?|church|chapel|supermarket|restaurant|public house|care home|nursing home|surgery|hospital|village hall|community (centre|hall)|car park|clubhouse|retail|commercial|salon|mot)\b)(?!.*\b(dwelling\w*|(?<!public |guest )house|bungalow|cottage|annexe?|domestic|flats?(?![- ]roof))\b)(?=.*\b(extension|extend|garages?|shed|outbuildings?)\b)/i],
  ["other", /\bexten(?:sion|d|ding)\b(?: (?!(?:house|dwelling\w*|bungalow|cottage|lodge|farmhouse|near|at|adjacent|beside|opposite|by)\b)\w+){0,6} (?:quarry|sub-?station|cemetery)\b|\b(?:quarry|sub-?station|cemetery) extension\b/i],
  // Nor is a longer cattle shed. A barn may be someone's home by now, so the word alone doesn't tell.
  ["farm", /^(?=.*\bexten(?:sions?|d|ding)\b)(?=.*\b(?:agricultur\w*|forestry|livestock|cattle|slurry|poultry|stables?)\b)(?!.*\b(?:dwelling\w*|house|farmhouse|bungalow|cottage|lodge|annexe?|domestic|flats?|homes?|porch|conservatory|orangery|kitchen|(?:bed|living|sun|garden|utility) ?rooms?|(?<!\bnon[- ])residential|conver\w+|garage|gym)\b)/i],
  // Nor is a longer dropped kerb. Any other word on the way to "kerb" may name a building that is extended too.
  ["access", /^(?!.*\b(?:storeys?|rear|side|porch|conservatory|garage|roof|kitchen|bedrooms?)\b).*(?:\b(?:extend(?:ing)?\b[ )]*|extension (?:of|to) )(?:(?:the|an?|existing|current|approved|dropped|drop|lowered|low|vehicle|vehicular|pavement|footway|highway|public|access|driveway and) )*(?:kerbs?|cross-?overs?)\b|\b(?:kerb|cross-?over) extension\b)/i],
  // Another storey on a house is an extension of it. On a block of flats, or to make a home of its own, it is a new home.
  ["extension", /\bextension|\bextend(ing)?\b|conservatory|orangery|\bporch\b|infill to (side|rear)|^(?=.*\badditional store?ys?\b)(?=.*(?<!\b(?:new|additional|separate) )\bdwelling(?:[- ]?house)?\b)/i],
  ["new-homes", new RegExp(String.raw`\b(?:erect(?:ion|ing)?|(?:re)?construct(?:ion|ing)?|(?:re)?development|provision|(?:re)?build(?:ing of)?|creat(?:e|ion|ing)|form(?:ation)?|retention)\b${BETWEEN}\b(?<!\b(?:to|at|adjoining|serving) )${HOME}|^\W*${SOME}+${HOME}|\b(?:application|permission|principle|consent|proposal)\b.{0,80}?\bfor ${SOME}+${HOME}|\bup to (?:a maximum of )?${SOME}+${HOME}|\breplac(?:e|ing|ement)\b[^.;]{0,60}?\b(?:by|with) ${SOME}+${HOME}|\b(?:residential|housing)[- ](?:led|development)\b|\baffordable housing (?:scheme|development)\b|\b(?:local needs?|rural enterprise) dwelling|\bself[- ]build|replacement dwelling`, "i")],
  ["farm", /^(?!.*\b(conver(t|sion)|solar|photovoltaic)\b).*(agricultur|livestock|cattle|\bhay\b|slurry|silage|forestry|polytunnel|\bfarm (building|shed|track|store)|\bbarn\b|\bstables?\b|\bstock shed|\bcalf rearing|\bcalves\b|\bsheep shelter|\bfodder\b|\bstraw\b)/i],
  ["outbuilding", /outbuilding|\bgarage\b|\bshed\b|garden (room|studio|office|building|cabin|log cabin)|\bout buildings?\b|summer ?house|annexe?\b|swimming pool|\bcar ?port\b|greenhouse/i],
  ["energy", /solar|photovoltaic|\bpv\b|heat pump|battery storage|ev charg|electric vehicle/i],
  ["access", /dropped kerb|vehicular access|vehicle access|crossover|hardstanding|driveway|\bfenc(e|ing)|boundary wall|\bgates?\b/i],
  ["change-of-use", /\bconver(t|sion)|sub-?divi(de|sion)|amalgamat/i],
  ["windows-doors", /window|\bdoors?\b|render|cladding|re-?roof|roof tiles/i],
  ["listed", /listed building/i],
];

/** The letters a reference ends with, which say what kind of application it is: "26/00123/CLP" gives "CLP", "LDP/123/26" "LDP". */
export const applicationCode = (reference: string): string => /[A-Za-z]{2,}(?=[^A-Za-z]*$)/.exec(reference)?.[0] ?? "";
/** Asking the council to certify that something is lawful, so needs no permission. Many descriptions name only the building work. */
const CERTIFICATE = /^(?:CL(?:[DEPU]|D[EP]|[EP]U|[EP]?UD|UP|W[EP]|OPUD)?|CPL|LAW|LDC[EP]?|LD[EP]U?|L[UW][EP]|PLU)$/i;
/** The same, by letters that can name an area where they come first: Croydon's LP and LE, Enfield's CEA and CEU, County Durham's CPO. */
const CERTIFICATE_LAST = /(?<![a-z])(?:CE[AU]|COL|CP[EO]|CPRO|[EP]LD|L[EP]|LUC[EP]|PCL[EO])$/i;
/**
 * Manchester's certificates say so nowhere but in the register's own kind of application, which our reader kept as "Other"
 * until January 2027, together with notices and other matters. Those are numbered NOT and OTH there, so what is numbered
 * PLA is a certificate: all 123 held on 29 December. For applications not read since then.
 */
const MANCHESTERS = /^PLA-\d{4}-\d+$/;
/** A register's own name for a kind of application, where it asks the council to certify that something is lawful. */
export const certificateKind = (kind: string): boolean => /certificate|\blawful/i.test(kind);
/** Work on somebody's own home. */
export const HOMES: PlanningTheme[] = ["extension", "notice", "loft", "outbuilding", "access", "windows-doors"];
/** What some councils answer to one, whatever the application says: "Is Lawful (proposed)", "Certificate Refused", "CLOPUD - Approval". */
const SAYS_CERTIFICATE = /\bcert(?:ificate)?\b|\blawful\b|\bCL(?:E|OP)UD\b/i;
/**
 * Notice of a larger extension at the back of a home, which needs no application in England: the council asks the neighbours and has
 * 42 days to say no. Four things tell it, whatever type the council or UK PlanIt gives it: what it calls itself, the measurements it
 * has to give, the answer, and the letters in its reference (Enfield's PRH, Ealing's PALHE, Leeds's DHH). Among the extensions held on
 * 24 December 2026 none of the 6,293 filed as full applications had any of these, and 569 others did, eight of them not at a home.
 */
const SAYS_NOTICE = /\bprior (?:approval|notif)|\blarger (?:home|house|householder)\b|\bhouseholder (?:prior|notif)/i;
const MEASURED = /^(?=.*\beaves\b)(?=(?:.*?\d ?(?:mm?|metres?|meters?)\b){2})/i;
const ANSWERS_NOTICE = /\bprior (?:approval|notif)|\bG?P ?DO?\b|\bgen(?:eral)? permitted|\blarger home|\b(?:PA|approval) (?:is )?(?:not )?required\b|^\W*not required\b/i;
const NOTICE_CODE = /^(?:DHH|GPD[OE]?|HH(?:E|NOT)|HPN|NOT|PALHE|PDE|PN[AEHX]?|PNHH|PREHH|PRH)$/i;
/** Such a notice is for a single storey. Where the words speak of more, only the answer or the reference can say that it is one. */
const HIGHER = /^(?!.*\bsingle[- ]store?y).*(?:\b(?:two|double|2)[- ]?store?y|\bfirst[- ]floor\b)/i;
/** Another storey on a house is asked for in much the same words, but the council has eight weeks for that, as for an application. */
const isNotice = (d: string, reference: string, decision: string): boolean =>
  !/\badditional store?y/i.test(d) && (((SAYS_NOTICE.test(d) || MEASURED.test(d)) && !HIGHER.test(d)) || ANSWERS_NOTICE.test(decision) || NOTICE_CODE.test(applicationCode(reference)));
/** Signs that an application is about an earlier one: how the council files it, or a mention of what was approved. */
const FILED_AS_CHANGE = /(?<![a-z])(?:P?(?:NM|VAR)[a-z]*|(?:AMEND|MINOR|MOD|NONMAT|VOC|VRC)[a-z]*|S(?:42|73)[a-z]?)[^a-z]*$/i;
const NAMES_EARLIER = /\b\d{2,4}\/\d{2,}|(?<!\bas )\bamend|(?<!\bprior )\bapprov(?:ed|al)\b|\bprevious|\brenewal\b|\bsubstitut|\bin place of\b|\bchanges? (?:in|to)\b(?! (?:the )?use\b)/i;

/**
 * What goes on already, which people ask the council to certify: "Use of premises as five flats", "Existing use as a small HMO".
 * Not "Use of offices (class E) as a place of worship (class F1)", which names two uses.
 */
const GOES_ON = /^(?!.*\bchang(?:e|ing)\b)(?!.*\bclass\b.*\bas\b.*\bclass\b)(?:\W*(?:the )?(?:(?:existing|continued|continuing) )?use (?:of|as)\b|.*\bexisting use\b|.*\(existing\))/i;

export function planningTheme(description: string | null, reference = "", type: string | null = null, decision: string | null = null): PlanningTheme {
  // Ours alone: stored where the council's own register says so.
  if (type === "Certificate") return "certificate";
  if (type === "Trees" || /\/TPO$|\/TCA$/i.test(reference)) return "trees";
  if (type === "Heritage") return "listed";
  if (type === "Advertising") return "adverts";
  if (type === "Conditions") return "conditions";
  if (type === "Telecoms") return "phone-mast";
  if (type === "Other" && MANCHESTERS.test(reference)) return "certificate";
  const d = (description ?? "").replace(/\s+/g, " ");
  const words = RULES.find(([, r]) => r.test(d))?.[0] ?? "other";
  if (CERTIFICATE.test(applicationCode(reference)) || CERTIFICATE_LAST.test(reference) || SAYS_CERTIFICATE.test(decision ?? "")) return "certificate";
  // On a home, "Permitted Development" answers the question whether permission is needed. Elsewhere, and where the extension's
  // depth and height to the eaves are given, it answers a notice of work that the rules allow.
  if (/(?<!\bgen(?:eral)? )\bpermitted development\b/i.test(decision ?? "") && HOMES.includes(words) && !/\beaves\b|\bprior (?:approval|notif)/i.test(d)) return "certificate";
  const work = words === "extension" && isNotice(d, reference, decision ?? "") ? "notice" : words;
  // UK PlanIt also gives this type to certificates of what goes on already, changes of use and applications made after the
  // work: about a third of a sample of 400 on 29 December 2026.
  if (type === "Amendment" && words !== "certificate") return FILED_AS_CHANGE.test(reference) || NAMES_EARLIER.test(d) ? "amendment" : GOES_ON.test(d) ? "certificate" : work;
  return work;
}
