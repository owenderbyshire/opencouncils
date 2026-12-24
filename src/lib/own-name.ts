/**
 * Councils that share a website put their own name in front of a body's: "Lewes District Council Cabinet" beside
 * "Eastbourne Borough Council Cabinet", "Adur Council" beside "Worthing Council". Taken off, the name says what the
 * body is. No imports: the pipeline and the website both use this file.
 */
export interface OwnName {
  nameEn: string;
  shortEn: string;
  /** Another short name it goes by: "City of Edinburgh" for Edinburgh. */
  also?: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const KIND = "(?:county borough|metropolitan borough|royal borough|london borough|borough|district|city|county|metropolitan|unitary)";

/** A body's name without its council's name in front, or its council's initials in brackets behind: "Council (HPBC)". */
export function withoutOwnName(title: string, council?: OwnName): string {
  const t = title.replace(/\s+/g, " ").trim().replace(/\s*\([A-Z]{2,6}\)$/, "");
  if (!council) return t;
  const names = [council.shortEn, ...(council.also ? [council.also] : [])];
  const place = `(?:${names.map((n) => escape(n.replace(/^the\s+/i, "")).replace(/ and /gi, " (?:and|&) ").replace(/['’]/g, "['’]?")).join("|")})`;
  // "Lewes District Council Cabinet" loses all three words. "Cornwall Council" keeps "Council": that is the body.
  return t.replace(new RegExp(`^(?:the\\s+)?${place}(?:\\s+(?:${KIND}\\s+)?council(?=\\s+\\S))?\\s+(?=\\S)`, "i"), "");
}
