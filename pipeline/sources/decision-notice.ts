/** The reasons a planning decision notice gives for refusing, from the notice's own words. */

/** Where the reasons begin: the notice's own heading first, then the sentence that leads into them. */
const STARTS = [
  /refusal reasons?\s*:?\s*(?:\(\d{1,2}\))?/gi,
  /^[ \t]*refusal\(s\)\s*\(\d{1,2}\)/gim,
  /reasons?(?:\(s\))? for the council[’']s decision to refuse[^:]{0,60}:\s*(?:reasons:)?/gi,
  /^[ \t]*reasons?\(s\) for decision\s*:?/gim,
  /are refused for\s+the reasons?(?:\(s\))? set out below\.?/gi,
  /(?:for the following reasons?(?:\(s\))?|reasons?(?:\(s\))? for (?:the )?refusal|on the following grounds?|grounds? of refusal|for the reason(?:s|\(s\))? (?:given|listed|set out) below)\s*[:;.\-]*/gi,
  // Wrexham's: a heading, then a box about the application, then the reasons.
  /^[ \t]*reason\(s\)[ \t]*\n[\s\S]{0,900}?decision date\s+\d{2}\/\d{2}\/\d{4}/gim,
  /^[ \t]*reason\(s\)[ \t]*$/gim,
];
const END =
  /^(?:informatives?\b|you are further informed|part \d: (?!reason)|the applicant is advised|(?:first|second) schedule\b|note\(s\)|notes? (?:to|for) (?:the )?applicant|positive and proactive|the following (?:drawings|plans|documents)|(?:list of )?(?:refused|relevant) (?:plans|drawings)|plans? (?:considered|refused)|the plans? (?:and|considered)|drawings? (?:nos?|numbers?|considered)|dated?\s*[:\d]|date of decision|signed\b|yours (?:faithfully|sincerely)|notes?:?$|appeals? to the secretary|important\b|(?:\d{1,2}[.)] ?)?if (?:you are|the applicant is) (?:aggrieved|unhappy)|the local planning authority[’']s reasons for its decision|statement (?:pursuant|of positive)|in coming to its decision|other important information|your attention is drawn|this decision (?:relates|refers|is based)|(?:assistant|interim|executive|service|head|planning services|director|strategic)\b.*\b(?:director|manager|head of|officer)\b)/i;

/** The numbered reasons, or one where the notice doesn't number them. Empty where they can't be told apart from the rest. */
export function refusalReasons(text: string): string[] {
  const clean = text.replace(/\f/g, "\n").replace(/[ \t ]+/g, " ");
  for (const start of STARTS) {
    for (const at of clean.matchAll(start)) {
      const lines = clean.slice(at.index + at[0].length).split("\n").map((l) => l.trim()).filter((l) => l && !/^page \d+( of \d+)?$/i.test(l) && !/^\d+ of \d+$/.test(l));
      const items: string[] = [];
      let numbered = false;
      for (const [i, l] of lines.entries()) {
        if (END.test(l)) break;
        const bare = /^\(?(\d{1,2})[.):]?\)?$/.exec(l);
        const n = bare ?? /^\(?(\d{1,2})(?:[.):]\)?\s*|\s+)([A-Z].*)$/.exec(l);
        const expected = numbered ? items.length + 1 : items.length ? 0 : 1;
        if (n && Number(n[1]) === expected && (!bare || /^[A-Z]/.test(lines[i + 1] ?? ""))) {
          numbered = true;
          items.push(n[2] ?? "");
        } else if (bare) continue; // a page number
        else if (items.length) items[items.length - 1] += ` ${l}`;
        else items.push(l);
      }
      // Some notices repeat the heading, or letter their reasons: "(a) … (b) …".
      const out = items
        .map((x) => x.replace(/\s+/g, " ").replace(/^\s*(?:refusal reasons?\s*:?|(?:\(s\):?\s*)?(?:part \d:\s*)?reasons?\(s\) for refusal:?|reason(?:s)? for refusal:|reason description)\s*/i, "").trim())
        // The officer's signature, straight after the last sentence.
        .map((x) => x.replace(/([.)])\s+[A-Z][a-z]+(?: [A-Z][A-Za-z'’-]+){1,2}$/, "$1"))
        .flatMap((x) => (/^\(a\) /.test(x) ? x.split(/(?:^|\s)\([a-h]\) (?=[A-Z])/) : [x]))
        .filter((x) => x.length > 40);
      if (out.length) return out;
    }
  }
  return [];
}

/**
 * A notice repeats its own reference at the head of each page, and that lands mid-sentence in a reason that runs over
 * the page. Kept where the words before it show the council meant it ("application PA/2026/1").
 */
export function withoutPageHeads(reason: string, reference: string): string {
  const ref = reference.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return reason
    .replace(new RegExp(`(\\S+)?\\s*(?<![\\w/])${ref}(?![\\w/])`, "gi"), (all, before: string | undefined) => (/^(?:applications?|permission|consent|references?|ref\.?:?|nos?\.?:?|numbers?|under|to|of|and|&|\()$/i.test(before ?? "") ? all : (before ?? "")))
    .replace(/\s+/g, " ")
    .trim();
}

// "HOU8", "LP 33", or a bare number ("Policy 37 of the Bromley Local Plan"), with any part in brackets after it.
const CODE = "(?:[A-Z]{1,5}\\s?\\d{1,2}[a-z]?|\\d{1,3})(?![\\w])(?:\\s?\\([a-z\\d]{1,3}\\))*";
const CODES = `polic(?:y|ies)\\s+(${CODE}(?:(?:\\s*(?:,|and|&)\\s*)+(?:policy\\s+)?${CODE})*)`;
const POLICY = new RegExp(`(?<!nppf\\s|framework\\s|core strategy\\s)${CODES}\\s*,?\\s+(?:(?:of|in|within|from)\\s+)?(?:the\\s+)?(.{0,70}?)(local plan|core strategy|unitary development plan|national planning policy framework|nppf|london plan|neighbourhood plan)`, "gi");
/** The plan named first: "NPPF policies F4 and F7", "Core Strategy policy 10". */
const NAMED_FIRST = new RegExp(`(nppf|framework|core strategy)\\s+${CODES}`, "gi");

/** The policies a reason names, kept apart by whether they are the council's own local plan's. */
export function policiesIn(reason: string): { local: string[]; national: string[] } {
  const out = { local: new Set<string>(), national: new Set<string>() };
  const add = (plan: string, codes: string) => {
    const to = /local plan|core strategy|unitary/i.test(plan) ? out.local : /framework|nppf/i.test(plan) ? out.national : null;
    for (const c of codes.matchAll(/[A-Z]{1,5}\s?\d{1,2}[a-z]?|(?<![\w(])\d{1,3}(?![\w)])/g)) to?.add(c[0].replace(/\s/g, ""));
  };
  for (const m of reason.matchAll(POLICY)) add(m[3], m[1]);
  for (const m of reason.matchAll(NAMED_FIRST)) add(m[1], m[2]);
  return { local: [...out.local], national: [...out.national] };
}

/** What a reason is about, in plain terms. One reason can be about several things. */
export const REASON_KINDS = {
  character: /character|appearance|street ?scene|visual(ly)? (amenity|intrusi|harm|dominan)|out of keeping|incongruous|poor design|bulk|overly dominant|unsympathetic|host (dwelling|building|property)/i,
  neighbours: /neighbours?\b|neighbouring (occup|propert|amenit|resident|dwelling|garden)|adjoining (occupi|propert|resident)|overlook|loss of (privacy|light|daylight|sunlight|outlook)|overbearing|overshadow|residential amenity|noise and disturbance/i,
  greenBelt: /green belt/i,
  heritage: /listed building|conservation area|heritage|historic/i,
  nature: /\btrees?\b|arboricultur|ecolog|biodiversity|habitat|protected species|special area of conservation|\bSAC\b|hedgerow/i,
  traffic: /parking|highway safety|highway network|public highway|(safe|vehicular) access|visibility splay|traffic|cycle (parking|storage)/i,
  water: /flood|surface water|drainage (strategy|scheme|system|details)|groundwater|sewage|foul (water|drainage)|nutrient|stodmarsh/i,
  living: /(future|prospective|intended) (occupi|resident)|internal space|space standard|living conditions of|amenity space/i,
  location: /unsustainable location|outside (of )?(the |any )?(settlement|built[- ]up|defined)|open countryside|principle of (the )?development|countryside location/i,
  information: /insufficient (information|evidence|detail)|absence of (sufficient |adequate |satisfactory )?(information|details|evidence|a )|fail(s|ed)? to demonstrate|not been demonstrated|no (information|evidence) (has|was)|inadequate information/i,
  rules: /(not|fails? to) (comply|meet|satisfy|constitute|benefit|fall)[^.]*permitted development|(not|fails? to) (comply|meet|satisfy)[^.]*(schedule|class [A-Z]+)/i,
  change: /(not|than) a? ?non-material|(material change|material amendment)s? to|(beyond|outside) the (scope|geographical extent)/i,
  contributions: /legal agreement|section 106|\bs106\b|affordable housing|planning obligation/i,
} as const;
export type ReasonKind = keyof typeof REASON_KINDS;
export const reasonKinds = (reason: string): ReasonKind[] => (Object.keys(REASON_KINDS) as ReasonKind[]).filter((k) => REASON_KINDS[k].test(reason));
