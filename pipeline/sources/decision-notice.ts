/** The reasons a planning decision notice gives for refusing, from the notice's own words. */

const START = /(?:for the following reasons?(?:\(s\))?|reasons? for (?:the )?(?:refusal|decision)|on the following grounds?|grounds? of refusal|following reasons? for refusal)\s*[:;.\-]*/i;
const END = /^\s*(?:informatives?\b|notes? (?:to|for) (?:the )?applicant|positive and proactive|plans? (?:considered|refused|and documents)|(?:list of )?(?:refused|relevant) (?:plans|drawings)|the plans? (?:and|considered)|drawings? (?:nos?|numbers?|considered)|date(?:d)?\b\s*[:\d]|date of decision|signed\b|yours (?:faithfully|sincerely)|notes?:?\s*$|appeals? to the secretary|important|in accordance with (?:paragraph|the national)|statement (?:pursuant|of positive)|this decision (?:relates|refers|is based)|(?:assistant|interim|executive|service|head|director|strategic)\b.*(?:planning|director|development|place)|page \d)/i;

/** The numbered reasons, or one where the notice doesn't number them. Empty where the notice doesn't read as a refusal. */
export function refusalReasons(text: string): string[] {
  const clean = text.replace(/\f/g, "\n").replace(/[ \t]+/g, " ");
  if (!/refus/i.test(clean)) return [];
  const starts = [...clean.matchAll(new RegExp(START, "gi"))];
  for (const at of starts) {
    const lines = clean.slice(at.index + at[0].length).split("\n").map((l) => l.trim());
    const items: string[] = [];
    let numbered = false;
    for (const l of lines) {
      if (!l || /^page \d+( of \d+)?$/i.test(l) || /^\d+ of \d+$/.test(l)) continue;
      if (items.length && END.test(l)) break;
      const n = /^\(?(\d{1,2})[.):]?\)?\s+(?=\S)(.*)$/.exec(l) ?? /^\(?(\d{1,2})[.):]$/.exec(l);
      const next = items.length + (numbered ? 1 : 1);
      if (n && Number(n[1]) === (numbered ? next : 1)) {
        if (!numbered) items.length = 0;
        numbered = true;
        items.push(n[2] ?? "");
      } else if (items.length) items[items.length - 1] += ` ${l}`;
      else items.push(l);
    }
    const out = items.map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => x.length > 40);
    if (out.length) return out;
  }
  return [];
}

/** The local plan policies a reason names: "HOU8", "DM9", "H9", "SP1". */
export function policiesIn(reason: string): string[] {
  return [...new Set([...reason.matchAll(/\b([A-Z]{1,4}\d{1,2}[A-Z]?)\b/g)].map((m) => m[1]))].filter((p) => !/^(A|B|C|E|F|MA|M|TN|CT|CM|IG|RM|EN|RG|CR)\d/.test(p) || /^(EN|CR|CC|H)\d/.test(p));
}
