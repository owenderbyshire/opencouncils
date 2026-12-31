import type { Locale } from "@/i18n/config";

/**
 * Parties on UK councils (the Welsh site's list, with Scottish and Northern Irish parties added). Councils record each councillor's party in their
 * own words; national parties are mapped to an ID (pipeline/sources/moderngov.ts)
 * for colour and a consistent name. Local groups keep the council's label.
 */
const NAMES: Record<string, { en: string; cy: string }> = {
  lab: { en: "Labour", cy: "Llafur" },
  con: { en: "Conservative", cy: "Ceidwadwyr" },
  pc: { en: "Plaid Cymru", cy: "Plaid Cymru" },
  ld: { en: "Liberal Democrat", cy: "Democratiaid Rhyddfrydol" },
  green: { en: "Green", cy: "Gwyrdd" },
  reform: { en: "Reform UK", cy: "Reform UK" },
  snp: { en: "SNP", cy: "SNP" },
  alba: { en: "Alba", cy: "Alba" },
  sf: { en: "Sinn Féin", cy: "Sinn Féin" },
  dup: { en: "DUP", cy: "DUP" },
  alliance: { en: "Alliance", cy: "Alliance" },
  uup: { en: "UUP", cy: "UUP" },
  sdlp: { en: "SDLP", cy: "SDLP" },
  tuv: { en: "TUV", cy: "TUV" },
  pbp: { en: "People Before Profit", cy: "People Before Profit" },
  ind: { en: "Independent", cy: "Annibynnol" },
};

/**
 * CSS colour for a party's data marks. Resolves to a light or dark variant via CSS variables.
 * Give the council's label too where there is one: a local group (no national party, but a
 * label) then takes the independent grey, as it does in the chamber diagrams.
 */
export function partyColour(id: string | null | undefined, label?: string | null): string {
  if (id && id in NAMES) return `var(--party-${id})`;
  const local = !!label?.trim() && label.trim() !== "No party recorded";
  return local ? "var(--party-ind)" : "var(--party-unknown)";
}

/** Whether an ID is one of the national parties, as opposed to an independent or a local group. */
export function isNationalParty(id: string | null | undefined): boolean {
  return Boolean(id && id in NAMES && id !== "ind");
}

/** English names for the parties whose label ("Conservative", "SNP") can't stand before a verb. */
const SUBJECTS: Record<string, { name: string; plural?: boolean }> = {
  con: { name: "the Conservatives", plural: true },
  ld: { name: "the Liberal Democrats", plural: true },
  green: { name: "the Green Party" },
  snp: { name: "the SNP" },
  alba: { name: "the Alba Party" },
  dup: { name: "the DUP" },
  alliance: { name: "the Alliance Party" },
  uup: { name: "the UUP" },
  sdlp: { name: "the SDLP" },
  tuv: { name: "the TUV" },
  ind: { name: "independent councillors", plural: true },
};

/** A local group named after its people takes "have": "Ashfield Independents", "Residents for Uttlesford". One named as a body takes "has": "Rother Association of Independent Councillors". */
const PEOPLE = /(?:independents|residents|associations|councillors|members|representatives|patriots)$/i;

/** A party as the subject of an English sentence: "the Conservatives have", "Labour has". A local group keeps the council's label. */
export function partySubject(id: string | null | undefined, label: string | null | undefined): { name: string; plural: boolean } {
  const s = id ? SUBJECTS[id] : undefined;
  if (s) return { name: s.name, plural: Boolean(s.plural) };
  const name = partyName("en", id, label);
  return { name, plural: !id && PEOPLE.test(name.replace(/ (?:of|for|4) .*$/, "")) };
}

/** A phrase at the start of a sentence: "The Conservatives". */
export const atStart = (phrase: string) => phrase.charAt(0).toUpperCase() + phrase.slice(1);

/** A party or group as a council writes it, without brackets around the whole or a full stop after it: Hertfordshire's list gives "(Restore Britain)". */
export const tidyParty = (label: string) => label.trim().replace(/^\(([^()]*)\)$/, "$1").replace(/\.$/, "").trim();

/** Words that say someone belongs to no group. A label made only of these is an independent; one with a name in it is a group. */
const NEUTRAL = new Set(
  "a affiliated alinio aligned alone an any council councillor councillors ei group grouped groups heb in independent independents individual is member members no non nonaligned not of or other parties party political stand the to unaffiliated unaligned ungrouped with".split(" "),
);

/** Whether a council's wording says only that someone is in no party or group: "Unaffiliated", "Not a member of any political group". */
export function isNeutral(label: string): boolean {
  const words = label.toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.length > 0 && words.every((w) => NEUTRAL.has(w));
}

/** Words only the Welsh half of a group's name has. Plaid Cymru has the one name in both languages. */
const WELSH = /\b(?:plaid|blaid|gr[wŵ]p|annibynnol|aelodau|cynghrair|gyntaf|heb|tir)\b/i;

/** Some councils in Wales give a group's name in both languages, "Gwynedd yn Gyntaf / Gwynedd First": the half in this one. */
function inOneLanguage(locale: Locale, label: string): string {
  const halves = label.split(/\s*\/\s*/);
  const welsh = halves.map((h) => WELSH.test(h.replace(/plaid cymru/i, "")));
  if (halves.length !== 2 || welsh[0] === welsh[1]) return label;
  return halves[welsh.indexOf(locale === "cy")];
}

/** A councillor's party: the national party's name, or the council's own label for local groups. */
export function partyName(locale: Locale, id: string | null | undefined, label: string | null | undefined): string {
  if (id && NAMES[id]) return NAMES[id][locale];
  return label ? inOneLanguage(locale, label) : locale === "cy" ? "Dim plaid wedi'i chofnodi" : "No party recorded";
}
