import { describe, expect, it } from "vitest";
import { decidedText, decisionOf } from "./decided";

/** Made-up minutes, each set out the way a council sets out its own. */
describe("decidedText", () => {
  it("takes the plain sentence a minute ends with, where nothing marks the decision", () => {
    expect(decidedText("The officer outlined the scheme.\n\nThe Committee granted planning permission, subject to conditions.")).toBe("The Committee granted planning permission, subject to conditions.");
    expect(decidedText("The report was long.\n\nAfter discussion, the Committee noted the update and agreed that a further report be submitted.")).toMatch(/^After discussion, the Committee noted/);
    expect(decidedText("The report was long.\n\nThe Chairperson put the recommendation to the Committee and the Committee agreed to grant permission.")).toMatch(/^The Chairperson put/);
    expect(decidedText("The report was long.\n\nThereafter, the Integration Joint Board agreed to note the audit plan.")).toMatch(/^Thereafter/);
    const list = "The Committee:\n\ni. noted the update; and\n\nii. approved the tender for the new boiler.";
    expect(decidedText(`Members asked about cost.\n\n${list}`)).toBe(list);
    const two = "The Committee approved the lease.\n\nThe Committee also agreed that the rent be reviewed in 2028.";
    expect(decidedText(`Members asked about cost.\n\n${two}`)).toBe(two);
  });

  it("takes no such sentence that decides nothing, or that comes before the last word", () => {
    expect(decidedText("The Committee:\n\ni. noted the update; and\n\nii. thanked the officers.")).toBeNull();
    expect(decidedText("The Committee agreed that a pilot be run.\n\nThe pilot had since ended.\n\nThe Committee noted the report.")).toBeNull();
    expect(decidedText("The Committee agreed to hear from the applicant.")).toBeNull();
    expect(decidedText("The Council approved the scheme.", "Questions from members of the public")).toBeNull();
    expect(decisionOf({ title: "Standing Order 14 - Submission of Minutes", minutes: "The Committee agreed that the minutes be submitted to the Council.", decision: null })).toBeNull();
    expect(decisionOf({ title: "Public Sector Equality Duty", minutes: "The Committee agreed that it would have due regard to the duty.", decision: null })).toBeNull();
  });

  it("keeps what the minute marks as resolved, as before", () => {
    expect(decidedText("The Leader introduced the report.\n\nRESOLVED – That the budget be approved.")).toBe("RESOLVED – That the budget be approved.");
  });

  it("reads what follows a line that says Decision", () => {
    expect(decidedText("Members considered the plan for the high street.\n\nDecision\n\nTo approve the plan in Appendix 1.\n\nTo ask for a report in the spring.")).toBe(
      "To approve the plan in Appendix 1.\n\nTo ask for a report in the spring.",
    );
    expect(decidedText("The Panel heard from the ward councillor.\n\nDECISIONS:\n\n1. To note the update.")).toBe("1. To note the update.");
    expect(decidedText("4.1 The report set out three options.\n4.2 Decision: that option two be taken forward.")).toBe("that option two be taken forward.");
    expect(decidedText("Trafodwyd yr adroddiad.\n\nPenderfyniad:\n\nCymeradwyo'r cynllun ar gyfer y llyfrgelloedd.")).toBe("Cymeradwyo'r cynllun ar gyfer y llyfrgelloedd.");
  });

  it("reads a paragraph that begins Resolved, whatever comes before the decision itself", () => {
    expect(decidedText("The scheme was explained.\n\nResolved\n\nThat the scheme be adopted from April.")).toBe("Resolved\n\nThat the scheme be adopted from April.");
    expect(decidedText("A vote was taken.\n\nResolved (by 9 votes to 2) that permission be granted.")).toBe("Resolved (by 9 votes to 2) that permission be granted.");
    expect(decidedText("Questions were answered.\n\nResolved unanimously: (1) to renew the lease.")).toBe("Resolved unanimously: (1) to renew the lease.");
  });

  it("reads a sentence in which the body resolves or agrees", () => {
    expect(decidedText("The report was presented.\n\nCabinet resolved to:\n\n1. Approve the housing strategy.")).toBe("Cabinet resolved to:\n\n1. Approve the housing strategy.");
    expect(decidedText("After a short debate, the Committee unanimously resolved to grant planning permission.")).toBe("After a short debate, the Committee unanimously resolved to grant planning permission.");
    expect(decidedText("Bids were compared.\n\nThe Licensing Sub-Committee agreed:\n\na) to vary the licence.")).toBe("The Licensing Sub-Committee agreed:\n\na) to vary the licence.");
    expect(decidedText("Discussion followed.\n\nThe Board agreed to approve the grant to the village hall.")).toBe("The Board agreed to approve the grant to the village hall.");
  });

  it("reads what one body recommends to another, and Middlesbrough's word for a decision", () => {
    expect(decidedText("The scheme was reviewed.\n\nRECOMMENDED TO COUNCIL\n\nThat the scheme stay as it is.")).toBe("RECOMMENDED TO COUNCIL\n\nThat the scheme stay as it is.");
    expect(decidedText("The scheme was reviewed.\n\nRecommendation to Council:\n\nThat the scheme stay as it is.")).toBe("Recommendation to Council:\n\nThat the scheme stay as it is.");
    expect(decidedText("The scheme was reviewed.\n\nORDERED that Executive approve the scheme.")).toBe("ORDERED that Executive approve the scheme.");
  });

  it("takes a minute that is nothing but the decision", () => {
    expect(decidedText("That the report be noted.")).toBe("That the report be noted.");
    expect(decidedText("That is why the report was late, the officer said.")).toBeNull();
  });

  it("does not take a discussion, a motion or an officer's promise for a decision", () => {
    expect(decidedText("The Committee noted the report and thanked officers for their work.")).toBeNull();
    expect(decidedText("The officer agreed to send members the figures by ward.")).toBeNull();
    expect(decidedText("It was moved:\n\nThis Council resolves to write to the minister.\n\nThe motion was lost.")).toBeNull();
    expect(decidedText("The date for a decision on the funding had not been set.")).toBeNull();
    expect(decidedText("The following appeals were noted.\n\nDecision: Dismissed\n\nDecision: Appeal allowed")).toBeNull();
  });

  it("does not take an earlier decision for this one", () => {
    expect(decidedText("On 17 September, Cabinet resolved that the consultation should run for eight weeks.")).toBeNull();
    expect(decidedText("Last year the City Council resolved to fly the flag on the town hall.")).toBeNull();
    expect(decidedText("The Council had resolved to look at this again.")).toBeNull();
    expect(decidedText("In answer, the Leader said the Cabinet resolved to keep the pool open.", "Questions from members of the public")).toBeNull();
  });

  it("looks past a move into private for the decision itself", () => {
    const minute =
      "The Committee resolved to exclude the press and public from the meeting.\n\nThe Committee returned to public session.\n\nThe Committee resolved to accept the lowest tender.";
    expect(decidedText(minute)).toBe("The Committee resolved to accept the lowest tender.");
    expect(decidedText("The Committee resolved to exclude the press and public from the meeting.")).toBeNull();
  });

  it("stops where the reasons, the options turned down or the discussion begin", () => {
    expect(decidedText("Decision:\n\nThat the strategy be approved.\n\nReasons for the decision:\n\nTo meet the duty in the Act.")).toBe("That the strategy be approved.");
    expect(decidedText("Decision\n\nThat the policy be approved.\n\nAlternative Options Considered and Rejected\n\nNone.")).toBe("That the policy be approved.");
    expect(decidedText("Decision:\n\nThat formal consultation takes place.\n\nThe Senior Licensing Officer presented the report and set out the law.")).toBe("That formal consultation takes place.");
    const conditions = "Decision:\n\nTo approve, subject to conditions:\n\n1. The development hereby approved shall be built as considered and updated in the plans.";
    expect(decidedText(conditions)).toBe("To approve, subject to conditions:\n\n1. The development hereby approved shall be built as considered and updated in the plans.");
  });

  it("is quick on text with nothing in it to find", () => {
    const start = performance.now();
    decidedText("After members had the committee noted and ".repeat(10_000));
    decidedText("The Committee:\n".repeat(20_000));
    decidedText(`Decision${" ".repeat(200_000)}x`);
    decidedText("the committee considered that the report which members had last year ".repeat(10_000));
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("decisionOf", () => {
  const item = { title: "Housing Strategy", minutes: null, decision: null };

  it("prefers a minute that says RESOLVED, then the decision published on its own, then the rest of the minute", () => {
    const decision = "(1) That Cabinet approved the strategy.";
    expect(decisionOf({ ...item, decision })).toBe(decision);
    expect(decisionOf({ ...item, decision, minutes: "RESOLVED that the strategy be approved." })).toBe("RESOLVED that the strategy be approved.");
    expect(decisionOf({ ...item, decision, minutes: "Cabinet resolved to approve the strategy, as amended." })).toBe(decision);
    expect(decisionOf({ ...item, minutes: "Cabinet resolved to approve the strategy, as amended." })).toBe("Cabinet resolved to approve the strategy, as amended.");
    expect(decisionOf(item)).toBeNull();
  });

  it("doesn't take a form that nobody has filled in for a decision", () => {
    expect(decisionOf({ ...item, minutes: "RESOLVED that XXXX be appointed for the year." })).toBeNull();
    expect(decisionOf({ ...item, minutes: "RESOLVED that XXXX be appointed for the year.", decision: "That the strategy be approved." })).toBe("That the strategy be approved.");
  });

  it("leaves out what every meeting has", () => {
    const decision = "That the minutes be signed as a correct record.";
    for (const title of ["Minutes", "MINUTES", "Unrestricted Minutes of the Cabinet Committee", "Exempt Minutes", "To receive the minutes of the last meeting", "Apologies for absence", "Election of Chairman", "Date of Next Meeting"])
      expect(decisionOf({ ...item, title, decision }), title).toBeNull();
    for (const title of ["Election of Leader of the Council", "Minute Taking Service Contract", "Winter gritting: minutes per route"]) expect(decisionOf({ ...item, title, decision }), title).toBe(decision);
    for (const nothing of ["There were no urgent items.", "No deputations, petitions or questions were received by the Committee.", "N/A", "None."]) expect(decisionOf({ ...item, decision: nothing }), nothing).toBeNull();
    for (const short of ["Approved", "No objection be raised to the neighbouring council's plan."]) expect(decisionOf({ ...item, decision: short }), short).toBe(short);
    expect(decisionOf({ ...item, title: "Items for later", decision: "That the press and public be excluded for the next item." })).toBeNull();
  });
});
