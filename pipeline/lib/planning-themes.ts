/** What a planning application is for, in the words a member of the public would use, from its own description. */
export type PlanningTheme =
  | "conditions" | "certificate" | "trees" | "adverts" | "listed" | "loft" | "shared-house" | "flats" | "new-homes" | "extension"
  | "outbuilding" | "energy" | "access" | "change-of-use" | "windows-doors" | "phone-mast" | "amendment" | "other";

const RULES: Array<[PlanningTheme, RegExp]> = [
  ["amendment", /\bnon[- ]?material|\bvar(y|iation) of condition|\bvary condition|minor material amendment|section 73\b|\bs73\b/i],
  ["conditions", /discharge of|details (pursuant|reserved|submitted)|approval of details|\bpursuant to condition/i],
  ["trees", /\btpo\b|\btrees?\b.*(fell|crown|prun|reduc|remov|pollard)|(fell|crown|prun|reduc|pollard)\w*\b.*\b(trees?|oak|ash|sycamore|lime|beech|willow|conifer|cypress|birch|maple|pine|cedar)s?\b/i],
  ["phone-mast", /telecommunication|\bmast\b|monopole|antenna|\b5g\b/i],
  ["adverts", /\badvert|\bsignage\b|fascia sign|illuminated (sign|fascia)|hoarding sign/i],
  ["certificate", /lawful (development|use|existing|proposed)|certificate of lawful|lawfulness/i],
  ["shared-house", /\bhmo\b|multiple occupation|multi[- ]occupa/i],
  ["loft", /\bloft\b|dormer|hip[- ]to[- ]gable|roof extension|roof enlargement/i],
  ["extension", /\bextension|\bextend(ing)?\b|conservatory|orangery|\bporch\b|infill to (side|rear)/i],
  ["new-homes", /(erection|construction|development|provision|build)\b.{0,60}\b(dwelling|house|bungalow|home|residential unit)s?\b|residential development|\bself[- ]build|replacement dwelling/i],
  ["flats", /\bflats?\b|apartment|self[- ]contained/i],
  ["outbuilding", /outbuilding|\bgarage\b|\bshed\b|garden room|summer ?house|annexe?\b|swimming pool|stable|\bcar ?port\b|greenhouse/i],
  ["energy", /solar|photovoltaic|\bpv\b|heat pump|battery storage|ev charg|electric vehicle/i],
  ["access", /dropped kerb|vehicular access|vehicle access|crossover|hardstanding|driveway|\bfenc(e|ing)|boundary wall|\bgates?\b/i],
  ["change-of-use", /change of use|\bconversion\b|\bconvert/i],
  ["windows-doors", /window|\bdoors?\b|render|cladding|re-?roof|roof tiles/i],
  ["listed", /listed building/i],
];

export function planningTheme(description: string | null, reference = "", type: string | null = null): PlanningTheme {
  if (type === "Trees" || /\/TPO$|\/TCA$/i.test(reference)) return "trees";
  if (type === "Heritage") return "listed";
  if (type === "Advertising") return "adverts";
  if (type === "Conditions") return "conditions";
  if (type === "Amendment") return "amendment";
  const d = description ?? "";
  return RULES.find(([, r]) => r.test(d))?.[0] ?? "other";
}
