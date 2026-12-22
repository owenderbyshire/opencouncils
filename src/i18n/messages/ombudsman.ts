/** Strings for "Complaints to the ombudsman" on an English council's page. English only, as the rest of OpenCouncils. */
import { defineMessages } from "../server";

const en = {
  title: "Complaints to the ombudsman",
  what: "The Local Government and Social Care Ombudsman is the last step for a complaint about a council in England, once the council has had its own chance to answer. It is independent and free to use.",
  label: "Investigated complaints about {name} that were upheld, {from} to {to}",
  of: "{upheld} of {investigated}",
  none: "None investigated",
  noneLabel: "Complaints about {name}, {from} to {to}",
  upheldHelp: "Upheld means the ombudsman found the council at fault, or the council had already offered a fair way to put things right.",
  similar: "At councils of the same type, {pct} of investigated complaints were upheld.",
  few: "With so few cases, this says little about the council as a whole.",
  followedUp: "The ombudsman checked {cases} cases to see whether the council did what it had agreed to do. It was satisfied in {done}.",
  followedUpOne: "The ombudsman checked one case to see whether the council did what it had agreed to do. It was {done}.",
  all: "all of them",
  satisfied: "satisfied",
  notSatisfied: "not satisfied",
  dealt: "What happened to all {n} complaints",
  dealtOne: "What happened to the one complaint",
  investigated: "Investigated",
  closed: "Closed after a first look",
  notForUs: "Too early, or not for this ombudsman",
  source: "The ombudsman's figures for this council",
  sourceBy: "Local Government and Social Care Ombudsman, read {date}.",
};

export const ombudsmanMessages = defineMessages({ en, cy: en });
