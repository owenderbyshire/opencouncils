import { describe, expect, it } from "vitest";
import { policiesIn, reasonKinds, refusalReasons, withoutPageHeads } from "./decision-notice";

const ONE = "The proposed extension would be out of keeping with the character of the street and harm its appearance.";
const TWO = "The proposed extension would cause a loss of privacy for the neighbours, contrary to Policy DM9 of the Epping Forest District Local Plan 2011-2033.";

describe("refusal reasons", () => {
  it("reads numbered reasons under their heading, without the signature or drawings", () => {
    const t = `DECISION: REFUSE for the following reasons\nSigned A PERSON\nPLANNING SERVICES DIRECTOR\nRefusal Reasons: (2)\n1 ${ONE}\n2 The proposed extension would cause a loss of\nprivacy for the neighbours, contrary to Policy DM9 of the Epping Forest District Local Plan 2011-2033.\nThe following drawings and documents have been marked as refused`;
    expect(refusalReasons(t)).toEqual([ONE, TWO]);
  });
  it("reads numbers on their own line, and drops page numbers", () => {
    expect(refusalReasons(`Refusal Reasons:\n1.\n${ONE}\n2.\n${TWO}\nInformatives`)).toEqual([ONE, TWO]);
    expect(refusalReasons(`Refusal Reasons:\n${ONE}\n1\f\nIf you are aggrieved by the decision`)).toEqual([ONE]);
  });
  it("reads a sentence that leads into the reasons", () => {
    expect(refusalReasons(`refuses planning permission for the following reason(s):\n${ONE}\nInformatives\n1. Appeals`)).toEqual([ONE]);
  });
  it("splits lettered reasons, and numbers with no space after them", () => {
    expect(refusalReasons(`Refusal Reasons:\nRefusal Reasons: (a) ${ONE} (b) ${TWO}`)).toEqual([ONE, TWO]);
    expect(refusalReasons(`Refusal Reasons:\n1.${ONE}\n2.${TWO}`)).toEqual([ONE, TWO]);
  });
  it("reads the headings other councils use, and stops at the small print", () => {
    expect(refusalReasons(`DECISION: REFUSE PERMISSION\nRefusal(s) (1)\n1 ${ONE}\nThe Local Planning Authority’s reasons for its decision are set out in the report`)).toEqual([ONE]);
    expect(refusalReasons(`Refusal of Planning Permission\nReason(s) for decision\n1) ${ONE}\n2) ${TWO}\n1. If the applicant is aggrieved by the decision`)).toEqual([ONE, TWO]);
    expect(refusalReasons(`The reason(s) for the Council's decision to refuse consent is/are:\nReasons:\n1. ${ONE}\nIn coming to its decision, the Council considered the plans\n2. Your attention is drawn to`)).toEqual([ONE]);
  });
  it("gives nothing where there is no reason to read", () => {
    expect(refusalReasons("Permission is granted subject to conditions about refuse storage.")).toEqual([]);
  });
});

describe("a notice's own reference", () => {
  it("goes where it is a page head, and stays where the council wrote it", () => {
    expect(withoutPageHeads("avoid harm or secure any necessary mitigation, PA/2026/1388 compensation or", "PA/2026/1388")).toBe("avoid harm or secure any necessary mitigation, compensation or");
    expect(withoutPageHeads("The works in application PA/2026/1388 would harm trees.", "PA/2026/1388")).toBe("The works in application PA/2026/1388 would harm trees.");
    expect(withoutPageHeads("PA/2026/1388 The works, unlike PA/2026/13881, harm trees.", "PA/2026/1388")).toBe("The works, unlike PA/2026/13881, harm trees.");
  });
});

describe("policies and kinds", () => {
  it("keeps local plan policies apart from national ones", () => {
    const r = "Trees T5 and T10 would be lost, contrary to Policies SP6, HOU3a and ENV14 of the Ashford Local Plan 2030 and Policies DP3, HE4 and N3(1) of the National Planning Policy Framework (2026).";
    expect(policiesIn(r)).toEqual({ local: ["SP6", "HOU3a", "ENV14"], national: ["DP3", "HE4", "N3"] });
  });
  it("says what a reason is about", () => {
    expect(reasonKinds(ONE)).toEqual(["character"]);
    expect(reasonKinds(TWO)).toEqual(["neighbours"]);
    expect(reasonKinds("The unit's associated drainage and fixings would harm the listed building.")).toEqual(["heritage"]);
    expect(reasonKinds("The extension would not comply with j)iii) of Class A, Part 1, Schedule 2 of the Order.")).toEqual(["rules"]);
  });
});

describe("other councils' notices", () => {
  const why = "The extension, by reason of its height and depth, would harm the light and outlook of the home next door.";
  it("skips the box about the application in Wrexham's", () => {
    expect(refusalReasons(`Particulars of decision : REFUSED\nReason(s)\nIn pursuance\nof its powers\nApplicant\nA Person\nReference\nP/2026/0001\nDecision Date\n23/12/2026\n1. ${why}\n2. ${why}`)).toEqual([why, why]);
  });
  it("stops at the next part of Erewash's, and at Bromley's list of documents", () => {
    expect(refusalReasons(`Part 3: Reason(s) For Refusal\n${why}\nPart 4: Positive and proactive statement\nThe council has worked with the applicant.`)).toEqual([why]);
    expect(refusalReasons(`Reason for refusal:\n${why}\nYou are further informed that:\nThe application has been assessed`)).toEqual([why]);
  });
  it("leaves out the column headings in Bracknell Forest's", () => {
    expect(refusalReasons(`Reasons for refusal\nReason Description\n${why}`)).toEqual([why]);
  });
});

describe("policies as other councils write them", () => {
  it("reads spaced codes, bare numbers and older plans", () => {
    expect(policiesIn("contrary to policies LP 28, LP 30 of the Bracknell Forest Local Plan and policy F6 of the NPPF").local).toEqual(["LP28", "LP30"]);
    expect(policiesIn("contrary to Policies 6 and 37 of the Bromley Local Plan Policy D3 of the London Plan and the Urban Design Guide").local).toEqual(["6", "37"]);
    expect(policiesIn("conflicts with policies EC9 and GDP1 of the Wrexham Unitary Development Plan").local).toEqual(["EC9", "GDP1"]);
  });
  it("reads the plan named first", () => {
    expect(policiesIn("contrary to NPPF policies F4 and F7, Core Strategy policy 10 and Saved Policy DC7 (Flood Risk).")).toEqual({ local: ["10"], national: ["F4", "F7"] });
  });
});

describe("the end of a notice", () => {
  it("leaves out the officer's signature and the schedules", () => {
    const why = "The extension would harm the light and outlook of the home next door.";
    expect(refusalReasons(`Reasons for refusal\n${why}\nPat Example\nSecond Schedule\n1 High Street`)).toEqual([why]);
  });
});
