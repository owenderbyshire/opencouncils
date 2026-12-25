/**
 * What was decided on an agenda item, word for word.
 *
 * Councils set a decision apart in their own ways: "RESOLVED – That…", a line that says "Decision", "Cabinet resolved
 * to:", "The Committee agreed:". resolvedText knew the first way alone, so until the end of 2026 no decision was found
 * in the minutes of nine councils, Manchester, Edinburgh and Oxford among them, and few in many others'.
 *
 * Only what the council itself marks as the decision counts. "The Committee noted the report" at the end of a
 * discussion doesn't, nor does what officers agreed to look into, nor a motion's own "This Council resolves to", which
 * is what its mover asked for and may have been voted down.
 */
import { agreesMinutes } from "../../src/lib/agenda";
import { isBlankForm } from "../../src/lib/minuted";
import { isProceduralItem, resolvedText, type MeetingItem } from "../sources/moderngov";

/** White space within a line: some, or none. No more than a few, so that a line of nothing but spaces can't hold the reading up. */
const GAP = String.raw`[^\S\n]{1,4}`;
const ANY = String.raw`[^\S\n]{0,4}`;
/** The start of a paragraph, past the number or bullet that some councils give each one. */
const PARAGRAPH = String.raw`(?:^|\n)${ANY}(?:[•·*§–-]${ANY})?(?:\d+(?:\.\d+)*[.)]?${GAP})?`;
/** Who decides. Not officers, whose promises to look into things aren't decisions. */
const BODY = String.raw`(?:(?:cabinet|executive)(?: members?(?: for [^\n.:;]{3,90}?)?)?|council|(?:sub-? ?)?committee|panel|board|members|councillors|commission|conservators|forum|assembly|trustees|authority|we)`;
/** "Decision", "DECISIONS", "Decision(s) taken", "The Committee's decision", "Penderfyniad". */
const HEADING = String.raw`(?:(?:the|delegated|cabinet|council|executive|(?:sub-)?committee|panel)(?:['’]s)?${GAP}){0,2}(?:decisions?${ANY}(?:\(s\))?(?:${GAP}(?:taken|made|and recommendations?))?|penderfyniad(?:au)?)`;
/** How the vote went, between "resolved" and what was: "(by 9 votes to 1)", "unanimously". */
const VOTE = String.raw`(?:${ANY}(?:[:;]${ANY}(?=\())?(?:\([^)\n]{1,80}\)|unanimously|by [^\n:]{1,60}?(?=:|\n)),?)*`;
/** What can't follow a heading: a planning inspector's decision in a list of appeals, and the columns of a table. */
const NOT_ITS_OWN = String.raw`(?!\s*(?:appeals?\b|dismiss|allowed|delegated|n/a|none\b|(?:decision )?maker|log\b|notices?\b|records?\b|status\b|date\b))`;
/** The start of a list. */
const LIST = String.raw`(?:[•·*§–-]\s|\(?(?:\d+(?:\.\d+)*|[a-z]|[ivx]+)[.)]\s|R\d+\b)`;
/** A sentence about another day's decision: "On 17 September, Cabinet resolved that…", "Council had resolved to…". */
const NOT_ANOTHER_DAY = String.raw`(?!(?:on|at|in|since) |[^\n]{0,200}?\b(?:last|previous(?:ly)?|earlier|ha[ds]|have|when|which|that|\d{4})\b[^\n]{0,200}?\bresolved\b)`;

interface Form {
  pattern: RegExp;
  /** A sentence, where the others are a heading or a set phrase. */
  sentence: boolean;
}

/** Each pattern matches what comes before the decision, and the decision starts where the match ends. */
const form = (source: string, { sentence = false, exact = false } = {}): Form => ({ pattern: new RegExp(source, exact ? "g" : "gi"), sentence });

/** How a minute marks its decision, the plainest first. */
const FORMS: readonly Form[] = [
  // "Decision", alone on its line, then on the same line as the decision.
  form(`${PARAGRAPH}${HEADING}${ANY}[:;.–—-]*${ANY}(?=\\n)${NOT_ITS_OWN}`),
  form(`${PARAGRAPH}${HEADING}${ANY}(?::|${GAP}[–—-])${ANY}(?=\\S)${NOT_ITS_OWN}`),
  form(`${PARAGRAPH}${HEADING}${GAP}(?=${LIST}|that\\b)`),
  form(`${PARAGRAPH}(?=DECISION to (?!be\\b))`, { exact: true }),
  // "Resolved", at the start of a paragraph.
  form(`${PARAGRAPH}(?=resolved${VOTE}${ANY}(?:[:;,.–—-]|\\n|(?:that|to)\\b|${LIST}))`),
  // "The Committee resolved to…", "it was unanimously resolved that…".
  form(
    `${PARAGRAPH}${NOT_ANOTHER_DAY}(?=(?:[^\\n]{0,160}[ ,])?(?:${BODY}|it was|and|was)(?: (?:unanimously|therefore|then|also|subsequently|duly))* resolved${VOTE}${ANY}[:;,]?\\s*(?:to|that|${LIST}))`,
    { sentence: true },
  ),
  // "The Committee agreed:", before a list or a line of its own.
  form(
    `${PARAGRAPH}(?=(?:the |this )?(?:[a-z’'&-]+ ){0,5}?(?:${BODY}|it was)(?: unanimously)? agreed(?: unanimously)?(?: to| that)?${ANY}(?::${ANY}[-–—]?|[-–—]|\\n)\\s*\\S)`,
    { sentence: true },
  ),
  // "RECOMMENDED TO COUNCIL": what a committee decided to ask others to do. "ORDERED" is Middlesbrough's word for it.
  form(`${PARAGRAPH}(?=RECOMMEND(?:ED|S)\\b|ORDERED\\b|Recommended(?: to [^\\n:]{3,60})?:)`, { exact: true }),
  form(`${PARAGRAPH}(?=recommendations? to (?:the )?(?:full )?(?:council|cabinet|executive)${ANY}[:–—-]?${ANY}\\n)`),
  // "Cabinet agreed to approve…", as a sentence of its own.
  form(
    `${PARAGRAPH}(?=(?:the )?(?:[a-z’'&-]+ ){0,5}?${BODY}(?: unanimously)? agreed(?: unanimously)? to (?:approve|grant|refuse|adopt|endorse|recommend|support|appoint|defer|delegate)\\b)`,
    { sentence: true },
  ),
  // Nothing but the decision: "That the report be noted."
  form(`^\\s*(?=(?:${LIST}\\s*)?That (?!is\\b|was\\b))`, { exact: true }),
];

/** Items where people ask, and what was once decided is quoted back to them: a sentence isn't enough there. */
const ASKING = /\bquestions?\b|\bpublic (?:involvement|participation|speaking|forum)\b|\bdeputations?\b|\bpetitions?\b|^from (?:county )?councillor\b/i;

/** Where the decision stops and the minute goes on: the reasons and the options turned down, each under a heading. */
const NEXT_HEADING =
  /\n\s*(?:\d+(?:\.\d+)*[.)]?\s+)?(?:reasons? for (?:the |this )?(?:decisions?|recommendations?)|(?:other|any|alternative|any alternative) options?\b|options considered|implementation of (?:the )?decisions?)[\s\S]*$/i;

/** Someone with a post or a name, at the start of a paragraph: "The Leader of the Council", "Councillor Jones", "Members". */
const SPEAKER = String.raw`(?:The (?:(?:[A-Z][\w’'&/-]*|of|for|and|the|to)[, ]+){1,16}|(?:County )?(?:Councillor|Cllr\.?|Mr|Mrs|Ms|Miss|Dr)(?: [A-Z][\w’'.-]*){1,4},? |(?:The )?(?:Members|Officers|Councillors) )`;
/**
 * The start of the discussion, at councils that put the decision first: "The Leader introduced the report…". The verb
 * has to follow the speaker at once, so a planning condition ("The development hereby approved shall…") stays in.
 */
const DISCUSSION = new RegExp(
  String.raw`\n\s*(?:\d+(?:\.\d+)*[.)]?\s+)?${SPEAKER}(?:then |also |briefly |first |read out |had )*(?:introduced|presented|outlined|explained|advised|asked|queried|questioned|welcomed|thanked|reported|highlighted|commented|summarised|responded|confirmed|raised|stated|said|spoke|informed|updated|discussed|considered)\b[\s\S]*$`,
);

/** Going into private to talk about an exempt report isn't a decision about the area. */
const INTO_PRIVATE =
  /^[^\n]{0,240}\b(?:exclu(?:de|ded|ding|sion)\b[^\n]{0,80}\b(?:press|public|resolution)|(?:press|public)\b[^\n]{0,80}\bexcluded|(?:into|in) (?:private|closed|confidential) session|exclusion resolution)/i;

/** The shortest thing taken for a decision: "Resolved." with nothing after it says nothing. */
const SHORTEST = 12;

/** The decision in a minute, or null. What resolvedText finds stands, so that decisions already held keep their wording. */
export function decidedText(minute: string | null | undefined, title = ""): string | null {
  const resolved = resolvedText(minute);
  if (resolved || !minute) return resolved;
  const asking = ASKING.test(title);
  for (const { pattern, sentence } of FORMS) {
    if (sentence && asking) continue;
    for (const m of minute.matchAll(pattern)) {
      const text = minute
        .slice(m.index + m[0].length)
        .trim()
        .replace(NEXT_HEADING, "")
        .replace(DISCUSSION, "")
        .trim();
      if (text.length >= SHORTEST && !INTO_PRIVATE.test(text)) return text;
    }
  }
  return null;
}

/**
 * With "Minutes", the items every meeting has that isProceduralItem lets by: "Election of Chair", "Date of next
 * meeting". The decisions already held for them stay for now, so only what is found in the newer ways is left out.
 */
const EVERY_MEETING =
  /\belection of (?:an? |the )?(?:(?:vice|deputy|co|joint)[\s-]*)?chair|\bdates? (?:and \w+ )?of (?:the )?(?:next|future)\b/i;

/** Published as a decision, and says that nothing came up: "There were no urgent items.", "No representations were received." */
const NOTHING =
  /^(?:(?:n\/?a|none|nil|tbc|not applicable|[-–.])\.?|there (?:were|was|are|is) no\b[^\n]*|no [^\n]{1,80}? (?:were|was|(?:has|have|had) been) (?:received|raised|made|considered|declared|submitted|heard|reported|put|registered)\b[^\n]*)$/i;

/**
 * The decision on an agenda item, or null: from its minute where the minute says "RESOLVED", then as the council
 * published it on its own, then from the other ways a minute can put it.
 */
export function decisionOf(item: Pick<MeetingItem, "title" | "minutes" | "decision">): string | null {
  if (isProceduralItem(item.title)) return null;
  // The council's form with nobody's name in it yet: "RESOLVED that XXXX be appointed".
  const minutes = item.minutes && isBlankForm(item.minutes) ? null : item.minutes;
  const resolved = resolvedText(minutes);
  if (resolved) return resolved;
  if (agreesMinutes(item.title) || EVERY_MEETING.test(item.title)) return null;
  const published = item.decision?.trim();
  if (published && !INTO_PRIVATE.test(published) && !NOTHING.test(published)) return published;
  return decidedText(minutes, item.title);
}
