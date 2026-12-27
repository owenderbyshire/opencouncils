import { describe, expect, it } from "vitest";
import { splitSentences } from "../../src/lib/summary";
import { groundedPair, prepareSource } from "./grounding";
import { isPlainOpening, openingFor, startsMidThought, withOpeningIfMidThought, withWelshOpeningName } from "./openings";

describe("the plain first sentence", () => {
  it("words the opening for any committee name, in both languages", () => {
    expect(openingFor("The Cabinet", "Y Cabinet", "2026-11-10")).toEqual({ en: "The Cabinet met in November 2026.", cy: "Cyfarfu'r Cabinet ym mis Tachwedd 2026." });
    expect(openingFor("Public Protection Sub Committee", null, "2026-10-07")).toEqual({
      en: "The Public Protection Sub Committee met in October 2026.",
      cy: "Cyfarfu'r Public Protection Sub Committee ym mis Hydref 2026.",
    });
  });
  it("words an opening that the check itself would keep", () => {
    const src = prepareSource(`Meeting: Public Protection Sub Committee, Cardiff Council, 2026-10-07`);
    const o = openingFor("Public Protection Sub Committee", null, "2026-10-07");
    expect(groundedPair(o.en, o.cy, src)).toMatchObject({ en: o.en, cy: o.cy, removed: 0 });
  });
  it("doesn't say that one person, or a procedure, met", () => {
    for (const name of ["Cabinet Member for Housing", "Portfolio Holder Decisions", "Leader of the Council", "Cabinet Urgency Procedure", "Delegated Officer Decisions"])
      expect(openingFor(name, null, "2026-12-08"), name).toEqual({ en: "These decisions were made in December 2026.", cy: "Gwnaed y penderfyniadau hyn ym mis Rhagfyr 2026." });
    expect(openingFor("Executive Member Decision Panel", null, "2026-12-08").en).toBe("The Executive Member Decision Panel met in December 2026.");
  });
  it("leaves out a name that isn't a body's: the page has it as its heading", () => {
    for (const name of ["Licensing", "Scrutiny - Place", "Annual General Meeting"])
      expect(openingFor(name, null, "2026-11-10"), name).toEqual({ en: "This meeting was held in November 2026.", cy: "Cynhaliwyd y cyfarfod hwn ym mis Tachwedd 2026." });
  });
  it("is known again, whichever form it took", () => {
    for (const name of ["Cabinet", "Leader Decisions", "Licensing"]) expect(isPlainOpening(openingFor(name, null, "2026-12-08").en), name).toBe(true);
    for (const s of ["The Cabinet met in December 2026 to agree the budget.", "The Cabinet approved the budget in December 2026.", "These decisions were made in private."]) expect(isPlainOpening(s), s).toBe(false);
  });
});

describe("a stored overview that starts mid-thought", () => {
  const opening = openingFor("Council", "Cyngor", "2026-10-22");
  it("is recognised only when its opening plainly leans on an earlier sentence", () => {
    for (const s of [
      "It also let a Borth beach dog order expire.",
      "They then examined the draft strategy.",
      "It granted one driver's application.",
      "The other two objectives are a Safe and Prosperous Merthyr Tydfil.",
      "However, the minute records no decision.",
    ])
      expect(startsMidThought(s)).toBe(true);
    for (const s of [
      "It was agreed to defer the item.",
      "It seemed the report was late.",
      "Its annual report was noted.",
      "The committee approved three applications.",
      "Cabinet met on 15 October 2026.",
      "",
    ])
      expect(startsMidThought(s)).toBe(false);
  });
  it("gets the plain opening in both languages, as Ceredigion's Council meeting of 22 October needs", () => {
    const stored = {
      en: "It also let a Borth beach dog order expire, merged two licensing committees and made three appointments.",
      cy: "Gadawodd i Orchymyn cŵn traeth Borth ddod i ben, unodd y ddau bwyllgor trwyddedu a gwnaeth dri phenodiad.",
    };
    expect(withOpeningIfMidThought(stored, opening)).toEqual({
      en: `${opening.en} ${stored.en}`,
      cy: `${opening.cy} ${stored.cy}`,
      added: true,
    });
  });
  it("drops a Welsh first sentence the English had lost, so the two stay in step", () => {
    const stored = {
      en: "It granted one driver's application. Three matters were deferred.",
      cy: "Ystyriodd yr Is-bwyllgor faterion trwyddedu. Caniataodd gais un gyrrwr. Gohiriwyd tri mater.",
    };
    const out = withOpeningIfMidThought(stored, opening);
    expect(out.cy).toBe(`${opening.cy} Caniataodd gais un gyrrwr. Gohiriwyd tri mater.`);
    expect(splitSentences(out.en)).toHaveLength(splitSentences(out.cy).length);
  });
  it("leaves an overview that stands on its own, and changes nothing the second time", () => {
    const fine = { en: "The Council approved the budget.", cy: "Cymeradwyodd y Cyngor y gyllideb." };
    expect(withOpeningIfMidThought(fine, opening)).toEqual({ ...fine, added: false });
    const once = withOpeningIfMidThought({ en: "It also agreed its work programme.", cy: "Cytunodd hefyd ar ei raglen waith." }, opening);
    expect(withOpeningIfMidThought(once, opening).added).toBe(false);
  });
});

describe("the Welsh plain opening", () => {
  it("uses the standard Welsh name when the council publishes none", () => {
    expect(openingFor("Council", null, "2026-09-24").cy).toBe("Cyfarfu'r Cyngor llawn ym mis Medi 2026.");
    expect(openingFor("Thriving Communities Overview and Scrutiny Committee", null, "2026-09-24").cy).toBe(
      "Cyfarfu'r Thriving Communities Overview and Scrutiny Committee ym mis Medi 2026.",
    );
  });
  it("mends an opening already written with the English name, and leaves others alone", () => {
    const opening = openingFor("Council", null, "2026-09-24");
    expect(withWelshOpeningName("Cyfarfu'r Council ym mis Medi 2026. Gadawodd i'r gorchymyn ddod i ben.", "Council", opening)).toBe(
      "Cyfarfu'r Cyngor llawn ym mis Medi 2026. Gadawodd i'r gorchymyn ddod i ben.",
    );
    expect(withWelshOpeningName("Cymeradwyodd y Cyngor y gyllideb.", "Council", opening)).toBe("Cymeradwyodd y Cyngor y gyllideb.");
    const named = openingFor("Planning Committee", "Pwyllgor Cynllunio", "2026-10-07");
    expect(withWelshOpeningName("Cyfarfu'r Pwyllgor Cynllunio ym mis Hydref 2026. Caniataodd dri chais.", "Planning Committee", named)).toBe(
      "Cyfarfu'r Pwyllgor Cynllunio ym mis Hydref 2026. Caniataodd dri chais.",
    );
  });
});
