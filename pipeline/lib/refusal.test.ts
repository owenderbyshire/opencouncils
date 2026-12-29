import { describe, expect, it } from "vitest";
import { CLEAR_NO, readAnswer } from "./refusal";

describe("what a council site's answer means", () => {
  it("reads a clear no from robots.txt, a bot check or a firewall", () => {
    expect(readAnswer(false, { status: 200, body: "<committees>" })).toBe("robots");
    expect(readAnswer(true, { status: 403, body: "<title>Just a moment...</title>" })).toBe("bot-check");
    expect(readAnswer(true, { status: 200, body: "<title>Just a moment...</title>" })).toBe("bot-check");
    // South Hams, and Worcester.
    expect(readAnswer(true, { status: 405, body: "Human Verification body { font-family: \"Arial\"; }" })).toBe("bot-check");
    expect(readAnswer(true, { status: 307, body: "You are being redirected... Javascript is required." })).toBe("bot-check");
    expect(readAnswer(true, { status: 403, body: "403 ERROR The request could not be satisfied. Request blocked." })).toBe("forbidden");
    for (const a of ["robots", "bot-check", "forbidden", "in-writing"] as const) expect(CLEAR_NO.has(a)).toBe(true);
  });

  it("does not call silence or a fault a refusal", () => {
    expect(readAnswer(true, { status: null, body: "", code: "UND_ERR_CONNECT_TIMEOUT" })).toBe("no-answer");
    expect(readAnswer(true, { status: null, body: "", code: "ERR_TLS_CERT_ALTNAME_INVALID" })).toBe("faulty");
    expect(readAnswer(true, { status: null, body: "", code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" })).toBe("faulty");
    expect(readAnswer(true, { status: 500, body: "Server Error" })).toBe("faulty");
    expect(readAnswer(true, { status: 503, body: "" })).toBe("faulty");
    // Oadby and Wigston: too many requests at once is not a no.
    expect(readAnswer(true, { status: 429, body: "Request limit exceeded." })).toBe("faulty");
    for (const a of ["no-answer", "faulty", "open"] as const) expect(CLEAR_NO.has(a)).toBe(false);
  });

  it("reads an ordinary reply as open", () => {
    expect(readAnswer(true, { status: 200, body: '<?xml version="1.0"?><committees>' })).toBe("open");
  });
});
