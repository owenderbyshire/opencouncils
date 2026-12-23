/**
 * What the planning guide may show about somebody's home. Councils publish applications and decision notices by law,
 * with names and addresses on them. The guide needs the reason, not the person, so addresses come out of the council's
 * words, and a record that touches on health, family or faith is counted but never shown.
 */
export const REMOVED = "[address removed]";

const STREET = "(?:Road|Street|Lane|Avenue|Close|Drive|Way|Gardens|Crescent|Place|Court|Terrace|Rise|Grove|Walk|Mews|Row|Square|Parade|Cottages|Hill(?! [A-Z]))";
const NUM = "(?:nos?\\.? ?)?\\d{1,4}[a-zA-Z]?(?:\\s*(?:-|–|,|/|&|and|to)\\s*(?:nos?\\.? ?)?\\d{1,4}[a-zA-Z]?)*";
/** Words before a number that make it something other than a house number. */
const NOT_A_HOUSE = "(?<!(?:polic(?:y|ies)|conditions?|class(?:es)?|parts?|schedule|sections?|articles?|chapters?|paragraphs?|grade|figure|table|appendix|sheet|drawings?|plans?|phase|a|b|of|up to|provide|erection|from|to|for|than|least|the|and|by|x|,|-)\\s)";
/** Capitalised words that follow a number without being a street. */
const NOT_A_STREET = "(?!(?:January|February|March|April|May|June|July|August|September|October|November|December|Contaminated|Surface|Biodiversity|Additional|Plan|Materials?|Landscap|Drainage|Detail|Local|National|Town|Class|Bed|No\\b|Dwelling|Flats?\\b|Units?\\b|The\\b|Proposed|Grade|Listed|Advert))";

const RULES: RegExp[] = [
  /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g,
  // "31 and 33 High Street", "Pilgrims Way": a street, with or without its numbers.
  new RegExp(`\\b(?:${NUM},? )?(?:(?:[A-Z][a-z’']+|St\\.?) ){1,3}${STREET}\\b(?! (?:Conservation|Neighbourhood))`, "g"),
  // "adjacent to 12 Westmede": a number and a name that isn't called a street.
  new RegExp(`${NOT_A_HOUSE}\\b${NUM},? ${NOT_A_STREET}[A-Z][a-z’']+(?: [A-Z][a-z’']+){0,2}`, "g"),
  new RegExp(`(?<=\\b(?:of|to|at|by|with|from) )(?:${NUM},? )${NOT_A_STREET}[A-Z][a-z’']+(?: [A-Z][a-z’']+){0,2}`, "g"),
  // "the occupiers of 47": a number on its own, where only a home can be meant.
  new RegExp(`(?<=\\b(?:occupiers|occupants|residents|neighbours|amenit(?:y|ies)|rear|side|front|garden|windows?|curtilage|boundary|property|properties|shared|loss of light|impact|adjacent|next|harm|associated)(?: [a-z]+){0,2} (?:of|to|at|with|for) )${NUM}\\b(?! ?(?:%|m\\b|metres?|sq|no\\b|x\\b|storey|bed|dwell|new|homes?|flats?|units?))`, "gi"),
  /\bNos?\.? ?\d{1,4}[a-zA-Z]?\b(?! (?:new|dwell|flat|unit|bed|[a-z]))/g,
  // A named house: "Whiston House", "Mill House Farm".
  /\b(?!(?:[A-Z][a-z]+ )*(?:Dwelling|Dwelling House|Public|Bingo|Town|Village|Church|Parish|Community|The|Replacement|Single|Existing|Proposed|Former|New|Agricultural|Guest|Care|Manor|Country|Listed) (?:House|Hall|Barn|Bungalow|Cottage|Farm|Lodge|Dwelling))(?:[A-Z][a-z’']+ ){1,3}(?:House|Farm|Cottage|Lodge|Barn|Manor|Hall|Villa|Bungalow|Farmhouse)\b(?! (?:Extension|Design))/g,
];

/** Numbers that are never a house: application references, plan and framework years, and numbered parts of the law. */
const KEEP = new RegExp(
  [
    String.raw`\b[A-Z]{2,4}/[\w/.-]*\d[\w/.-]*`,
    String.raw`\b(?:Plan|Framework|NPPF|Act|Order|Document|Guide|Regulations)\b,? \(?\d{4}(?:\s?[-–]\s?\d{4})?\)?`,
    String.raw`\b(?:Polic(?:y|ies)|Conditions?|Class(?:es)?|Parts?|Schedule|Sections?|Articles?|Chapters?|Paragraphs?|Criteri(?:on|a)|Plot|Phase|Units?)\s\d+[a-z]?(?:\([\w]+\))*(?:\s?(?:,|and|&|-|–)\s?\d+[a-z]?(?:\([\w]+\))*)*`,
    String.raw`\b\d+ ?no\b\.?`,
  ].join("|"),
  "gi",
);
const KEPT = /\uE000(.)\uE001/g;

/** The council's words with home addresses taken out, each marked where it was. */
export function withoutAddresses(text: string): string {
  const kept: string[] = [];
  let t = text.replace(/\s+/g, " ").trim().replace(KEEP, (m) => `\uE000${String.fromCharCode(0xe100 + kept.push(m) - 1)}\uE001`);
  for (const r of RULES) t = t.replace(r, REMOVED);
  return t.replace(/(?:\[address removed\](?:\s*(?:,|-|–|and|&)\s*)?){2,}/g, `${REMOVED} `).replace(/ {2,}/g, " ").replace(/ ([.,;:)])/g, "$1").trim().replace(KEPT, (_, c: string) => kept[c.charCodeAt(0) - 0xe100]);
}

const PRIVATE =
  /\b(disab\w*|wheelchair|medical\w*|illness|ill health|health (?:needs?|conditions?|issues?|problems?)|dementia|autis\w*|carers?|special needs|mobility|personal circumstances|bereave\w*|children?’?'?s? (?:needs|interests)|interests of the child\w*|gyps(?:y|ies)|travellers?|romany|showpeople|religio\w*|faith|nationality|asylum|domestic abuse)\b/i;
const NAMED = /\b(?:Mr|Mrs|Ms|Miss|Dr|Mx|Sir|Lady)\b\.? ?(?:and|&|[A-Z])/;

/** False for a record that says something about a person's health, family, faith or background, or names them. */
export const mayShow = (text: string): boolean => !PRIVATE.test(text) && !NAMED.test(text);

/** An application about one existing home, whatever its type: "details of materials for a rear extension". */
export const aboutAHome = (text: string): boolean =>
  /\b(extensions?|extend|dwelling ?house|householder|dormers?|loft|porch|conservatory|annexe?s?|outbuildings?|garage|garden room|summer ?house|bungalow|cottage|farmhouse|driveway|dropped kerb|existing (?:dwelling|house|home))\b/i.test(text);
