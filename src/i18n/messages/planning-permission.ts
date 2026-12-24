/** Strings for "Planning permission" on a council's page, which leads to its page in the planning guide. English only, as the rest of OpenCouncils. */
import { defineMessages } from "../server";

const en = {
  title: "Planning permission",
  label: "Planning applications decided in the year to {month}",
  of: "{approved} of {total} approved",
  share: "That is {share}. Across {nation} it was {average}.",
  approved: "Approved",
  refused: "Refused",
  sourceFrom: "From",
  withdrawn: "Applications that were withdrawn are left out.",
  before: "Before you build, extend or convert",
  guide: "Our planning guide shows {shows}.",
  link: "Planning permission {where}",
};

export const planningPermissionMessages = defineMessages<typeof en>({ en, cy: en });
