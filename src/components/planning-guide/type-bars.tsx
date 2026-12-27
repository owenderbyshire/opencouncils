import type { NationFigures } from "../../../pipeline/jobs/planning-figures";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { approvedShare, sum } from "@/lib/planning-sums";
import { Bars } from "./parts";

const { types } = planningGuideMessages.en.front.england;

/** The share of each kind of application that England's councils approved. */
export function TypeBars({ total }: { total: NationFigures["total"] }) {
  const kinds = Object.entries(types) as [keyof typeof types, string][];
  return <Bars bars={kinds.flatMap(([k, label]) => (total[k] ? [{ key: k, label, part: total[k][0] / sum(total[k]), text: approvedShare(total[k]) }] : []))} />;
}
