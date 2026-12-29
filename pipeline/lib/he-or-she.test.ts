import { describe, expect, it } from "vitest";
import { agreeing, guesses, heOrShe, withoutGuesses } from "./he-or-she";

const NEITHER = { he: false, she: false };
/** What our text becomes where the papers say neither. */
const they = (text: string) => withoutGuesses(text, NEITHER);

describe("heOrShe", () => {
  it("knows the words for a man and for a woman", () => {
    for (const text of ["He said the bridge would open in May.", "Members thanked him.", "The Leader set out his priorities."]) expect(heOrShe(text), text).toEqual({ he: true, she: false });
    for (const text of ["She said the bridge would open in May.", "Members thanked her.", "The idea was hers."]) expect(heOrShe(text), text).toEqual({ he: false, she: true });
  });

  it("knows a name, a title or a short form that only looks like one", () => {
    for (const text of ["His Majesty's Inspectorate reported in May.", "Her Royal Highness opened it.", "His Worship the Mayor was present.", "FE and HE providers", "The report covers Herne and Hinxworth."])
      expect(heOrShe(text), text).toEqual(NEITHER);
  });

  it("takes “he or she” for nobody in particular", () => {
    for (const text of ["The applicant must say why he or she is suitable.", "The Member may send his/her apologies.", "(S)he may speak for three minutes.", "s/he must sign it"]) expect(heOrShe(text), text).toEqual(NEITHER);
  });
});

describe("a guess turned into “they”", () => {
  it.each([
    ["She said the bridge would open in May.", "They said the bridge would open in May."],
    ["He also asked for a report.", "They also asked for a report."],
    ["She was elected Chair.", "They were elected Chair."],
    ["He is satisfied with progress.", "They are satisfied with progress."],
    ["She has asked for more detail.", "They have asked for more detail."],
    ["He does not support the scheme.", "They do not support the scheme."],
    ["She wasn’t present.", "They weren’t present."],
    ["He'd written to residents.", "They'd written to residents."],
    ["She carries the housing brief.", "They carry the housing brief."],
    ["He discusses it with officers each week.", "They discuss it with officers each week."],
    ["She now chairs the panel.", "They now chair the panel."],
    ["The Chair said she would write to the operator.", "The Chair said they would write to the operator."],
    ["He proposes a new crossing.", "They propose a new crossing."],
    ["She therefore believes it is too late.", "They therefore believe it is too late."],
    ["He no longer supports the scheme.", "They no longer support the scheme."],
    ["She often attends.", "They often attend."],
    ["He and the Vice-Chair were thanked.", "They and the Vice-Chair were thanked."],
    ["The Chair suggested that she raise it there.", "The Chair suggested that they raise it there."],
    ["He would have agreed, had he known.", "They would have agreed, had they known."],
  ])("changes the verb with it: %s", (guess, right) => expect(they(guess)).toBe(right));

  it("knows the plain form of every verb the present is made from", () => {
    const verbs = `abstain accept accuse address advise agree analyse announce apologise appear apply argue ask assess attend become believe buy carry catch chair
      challenge chase choose clash close come confirm consider continue cross declare deny describe die disagree discharge disclose discuss dismiss disclose
      echo encourage endorse enjoy establish exercise explain express finish fix focus furnish give go guess hope increase intend judge know lead lease leave
      lie live lose manage miss notice object oppose organise organize owe own pass pay plan play praise press process produce promise propose publish purchase
      push raise reach realise recognise recuse refuse release rely remain reply represent request respond revise rise run say see seize sell serve sign sit
      speak specialise stress study suggest supervise supply support teach tie try undergo understand urge use veto vie watch welcome wish witness work write`.split(/\s+/);
    const present = (v: string) => (/[^aeiou]y$/.test(v) ? `${v.slice(0, -1)}ies` : /(?:s|sh|ch|x|z|o)$/.test(v) ? `${v}es` : `${v}s`);
    expect(verbs.filter((v) => agreeing(present(v)) !== v)).toEqual([]);
  });

  it.each([
    ["Members thanked him for his work.", "Members thanked them for their work."],
    ["Members thanked her for her work.", "Members thanked them for their work."],
    ["Officers told her that the road was closed.", "Officers told them that the road was closed."],
    ["Members wished her well.", "Members wished them well."],
    ["The Cabinet Member set out her priorities.", "The Cabinet Member set out their priorities."],
    ["The amendment was his.", "The amendment was theirs."],
    ["The amendment was hers.", "The amendment was theirs."],
    ["He excused himself from the vote.", "They excused themselves from the vote."],
    ["The complaint against her was dismissed.", "The complaint against them was dismissed."],
    ["A friend of his who lives there objected.", "A friend of theirs who lives there objected."],
    ["Her in laws own the shop.", "Their in laws own the shop."],
  ])("tells whose from whom: %s", (guess, right) => expect(they(guess)).toBe(right));

  it("leaves a sentence whose other verb may go with it too: a guess, and one for the AI to write again", () => {
    for (const text of ["He took the chair and was thanked for doing so.", "She works for the trust and sits on its board.", "He, as Chair, was asked to write.", "She herself had asked for it.", "Nor was he told of it.", "He both owns and runs the shop.", "He thanked officers and believes it will work.", "He just wants a crossing and says so."]) {
      expect(they(text), text).toBe(text);
      expect(guesses(text, NEITHER), text).toBe(true);
    }
  });

  it("isn't one where the papers say the word, or where our own words say which", () => {
    expect(withoutGuesses("She thanked him.", { he: true, she: false })).toBe("They thanked him.");
    expect(withoutGuesses("She thanked him.", { he: true, she: true })).toBe("She thanked him.");
    for (const text of ["Mr Example asked about parking. He was told it was full.", "Mrs Example spoke against. Her concerns were noted."]) {
      expect(they(text), text).toBe(text);
      expect(guesses(text, NEITHER), text).toBe(false);
    }
    expect(they("She asked about parking. Mrs Example was told it was full.")).toBe("They asked about parking. Mrs Example was told it was full.");
  });

  it("changes nothing else, and nothing the second time", () => {
    const text = "Cabinet approved the plan.  He said it would cost £4.2m.\nIt starts in May.";
    const once = they(text);
    expect(once).toBe("Cabinet approved the plan.  They said it would cost £4.2m.\nIt starts in May.");
    expect(they(once)).toBe(once);
    expect(guesses(once, NEITHER)).toBe(false);
  });
});
