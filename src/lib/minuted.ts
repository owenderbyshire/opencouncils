import { isRoutineItem, stripNumber } from "./agenda";

/*
 * Whether we hold the minutes of what a meeting dealt with, told from the words held under each item of its agenda.
 *
 * Some councils' systems hold a few words under the items every meeting has, and the council publishes the minutes
 * themselves as a document: its blank form for approving the last minutes ("the meeting of XXXX held on XXXX"), or the
 * public's questions and nothing more. Taken for the meeting's own minutes, they had pages say on 25 December 2026 that
 * the minutes record no decision on a Cabinet's budget, when we didn't hold the minutes at all.
 */

export interface ItemMinute {
  title: string;
  minutes: string | null | undefined;
}

/** Where officers have yet to put a name, a date or a number: "held on XXXX", "[xx]", "Councillor … was appointed". */
const BLANK = /\bx{3,}\b|\[x{2,}\]|(?:^|\s)…(?=[\s,.]|$)/i;
/** A real minute can keep one blank that nobody filled in. The forms are short. */
const FORM_LETTERS = 400;

/** The council's form for a minute, not yet filled in. It says nothing about this meeting. */
export function isBlankForm(minute: string): boolean {
  return minute.length <= FORM_LETTERS && BLANK.test(minute);
}

/**
 * With the routine items: what a meeting hears, and what it does about itself. Their minutes say nothing of its other
 * business. A "Statement of Accounts" or a petitions scheme is business.
 */
const ASIDE =
  /^(?:questions?\b|petitions?\b(?! (?:scheme|policy|review)\b)|deputations?\b|statements?\b(?! of (?!outstanding business|the (?:leader|mayor|chair)))|(?:the )?(?:public|members['’]?|councillors['’]?) (?:questions?|participation|speaking|statements?|petitions?)\b|(?:\w+ )?decision records?\b|decision notices?\.?$|resolution to consider in private\b|local review body\b.*\bprocedure\b)|\bannouncements?\.?$/i;
export const isAside = (title: string): boolean => isRoutineItem(title) || ASIDE.test(stripNumber(title));

/** Items that take a line or two. A long minute under one is the whole meeting's, entered there by the council. */
const SHORT_BY_NATURE = /^(?:apolog|attendance|minutes?\b|declarations?\b|disclosures?\b|welcome\b)/i;
const LONG_MINUTE = 1500;

/**
 * Whether the words held are minutes of the meeting's business. A meeting whose whole agenda is routine, such as one
 * that goes straight into private, has been minuted when those items have.
 */
export function businessMinuted(items: readonly ItemMinute[]): boolean {
  const said = items.filter((i) => i.minutes && !isBlankForm(i.minutes));
  return (
    said.some((i) => !isAside(i.title) || (i.minutes!.length > LONG_MINUTE && SHORT_BY_NATURE.test(stripNumber(i.title)))) ||
    (said.length > 0 && items.every((i) => isAside(i.title)))
  );
}
