import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sha1 } from "../lib/util";
import { replyHash } from "./meetings";

const reply = (name: string) => readFileSync(join(__dirname, "../fixtures/moderngov", name), "utf8");

describe("what a meeting's reply is remembered by", () => {
  it("is the reply itself where it holds no published decision, so those meetings aren't saved again", () => {
    const empty = "<agendaitem><decisionnonemptyhtmlbody></decisionnonemptyhtmlbody></agendaitem><agendaitem><decisionnonemptyhtmlbody>\n  </decisionnonemptyhtmlbody></agendaitem>";
    for (const xml of ["<meeting><meetingid>1</meetingid></meeting>", empty]) expect(replyHash(xml)).toBe(sha1(xml));
  });
  it("is another where it does, so a meeting read before they were kept is saved once more", () => {
    const xml = reply("mg-meeting-decisions.xml");
    expect(replyHash(xml)).not.toBe(sha1(xml));
    expect(replyHash(xml)).toBe(replyHash(xml));
  });
});
