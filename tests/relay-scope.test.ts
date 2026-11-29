import { describe, expect, it } from "vitest";
import { PIPELINE_RELAY_HOSTS, RELAY_HOSTS, RELAY_NEVER } from "../src/lib/relay-hosts";

describe("relay scope", () => {
  it("never relays a host marked as bot-check, robots-closed, firewalled or misconfigured", () => {
    for (const host of Object.keys(RELAY_NEVER)) expect(RELAY_HOSTS.has(host), host).toBe(false);
  });
  it("lists the reasons in words", () => {
    for (const [host, why] of Object.entries(RELAY_NEVER)) expect(why.length, host).toBeGreaterThan(20);
  });
  it("relays the councils whose networks drop cloud machines", () => {
    for (const host of ["democracy.caerphilly.gov.uk", "moderngov.denbighshire.gov.uk", "committeemeetings.flintshire.gov.uk", "moderngov.wrexham.gov.uk", "democracy.brighton-hove.gov.uk"])
      expect(PIPELINE_RELAY_HOSTS.has(host), host).toBe(true);
  });
});
