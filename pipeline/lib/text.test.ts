import { describe, expect, it } from "vitest";
import { decodeEntities, htmlToText, marksInPlace, oneLine, plainText, textLanguage } from "./text";

// The opening of the answer to WQ100318, published in Welsh on the English Order Paper.
const WELSH_ANSWER =
  "Mae Llywodraeth Cymru yn gwella ac yn diogelu ansawdd y dŵr yn Afon Taf drwy waith partneriaeth gyda Cyfoeth Naturiol Cymru (CNC), Dŵr Cymru, awdurdodau lleol a rhanddeiliaid eraill.\n\nMae CNC wedi nodi bod dalgylch Taf/Elái yn ddalgylch cyfle drwy eu Datganiad Ardal ar gyfer Canol De Cymru. Mae hyn yn cefnogi dull hirdymor sy’n seiliedig ar ddalgylch, wedi’i alinio â’r Cynlluniau Rheoli Basnau Afonydd.";

const ENGLISH_ANSWER =
  "Natural Resources Wales (Cyfoeth Naturiol Cymru) and Dŵr Cymru are working with local authorities to improve water quality in the River Taff. We have provided funding for this work and will continue to monitor progress with our partners across the catchment.";

describe("textLanguage", () => {
  it("recognises a Welsh answer", () => {
    expect(textLanguage(WELSH_ANSWER)).toBe("cy");
  });

  it("recognises English text that names Welsh bodies", () => {
    expect(textLanguage(ENGLISH_ANSWER)).toBe("en");
  });

  it("won't guess on short or mixed text", () => {
    expect(textLanguage("Substantive response")).toBeNull();
    expect(textLanguage("Yes.")).toBeNull();
    expect(textLanguage(null)).toBeNull();
    expect(
      textLanguage(`${WELSH_ANSWER}\n\n${ENGLISH_ANSWER} ${ENGLISH_ANSWER}`),
    ).toBeNull();
  });
});

describe("a web page's codes", () => {
  it("are read by name, whatever the letter or sign", () => {
    expect(decodeEntities("fa&ccedil;ade, 20&deg;C, El Ni&ntilde;o, 35&micro;g/m&sup3;, &frac12; an acre, &copy; Crown, 10&nbsp;am")).toBe(
      "façade, 20°C, El Niño, 35µg/m³, ½ an acre, © Crown, 10 am",
    );
    expect(decodeEntities("&Eacute;cole, t&ycirc;, T&Ycirc;, &#8217;&#x2019;")).toBe("École, tŷ, TŶ, ’’");
  });

  it("give nothing that a database refuses", () => {
    expect(decodeEntities("&#xD83D;&#xDE00; and &#xD83D; alone, &#56832; too, &#x110000; and &#0;")).toBe("\u{1f600} and  alone,  too, &#x110000; and &#0;");
  });

  it("aren't looked for where someone only typed an ampersand and a semicolon", () => {
    expect(decodeEntities("T&Cs; Q&A; B&Bs; R&D")).toBe("T&Cs; Q&A; B&Bs; R&D");
  });
});

describe("the marks of a list from Word's own fonts", () => {
  it("are read as bullets at the start of a line", () => {
    const minute = "<p>Agreed that:</p><p>&Oslash;&nbsp;&nbsp;officers report back;</p><p>&sect; new homes are built;</p><p>\uf0a7 one</p><p>\uf0b7two</p><p>\uf02d three</p>";
    expect(htmlToText(minute)).toBe("Agreed that:\n\n• officers report back;\n\n• new homes are built;\n\n• one\n\n• two\n\n- three");
    // Straight against the word, and on a line of its own.
    expect(plainText("ØThe budget\n\n§\n\nThe plan \uf0b7")).toBe("• The budget\n\n• The plan");
  });

  it("aren't seen in a name, in a section's number or within a line", () => {
    for (const text of ["Ørsted gave a presentation.", "ØRSTED WIND FARM", "Schedule 1 (§2.1) and Ø 50 mm pipe", "§ 106 agreement", "§106 agreement", "A level \uf0a3 45 dB"]) expect(plainText(text)).toBe(text);
    expect(marksInPlace("  §   106 agreement\n  §   new homes")).toBe("  §   106 agreement\n  •   new homes");
  });
});

describe("a title or a place", () => {
  it("is read on one line, without the tags typed into it", () => {
    expect(oneLine('Council Chamber, Town Hall, and <a href="https://www.youtube.com/user/Example"> YouTube  </a>')).toBe("Council Chamber, Town Hall, and YouTube");
    expect(oneLine("Land at Example Road,<br/>Exampleton &amp; <b>Net zero</b>: CO<sub>2</sub>")).toBe("Land at Example Road, Exampleton & Net zero: CO2");
  });

  it("keeps a sign that is no tag", () => {
    expect(oneLine("Contracts <£50k and (A<B)")).toBe("Contracts <£50k and (A<B)");
  });
});
