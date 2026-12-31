import { afterEach, expect, it, vi } from "vitest";
import { counted } from "./page-views";

afterEach(() => vi.unstubAllGlobals());

it("counts a reader's page, without what is private in its address", () => {
  vi.stubGlobal("navigator", { webdriver: false });
  expect(counted({ type: "pageview", url: "https://www.opencouncils.com/follow?u=7&t=made-up&lang=en" })).toEqual({
    type: "pageview",
    url: "https://www.opencouncils.com/follow?lang=en",
  });
  for (const typed of ["postcode=ZZ1+1ZZ", "name=ann+example"]) expect(counted({ url: `https://www.opencouncils.com/find?${typed}` })?.url, typed).toBe("https://www.opencouncils.com/find");
});

it("counts nothing where a program drives the browser", () => {
  vi.stubGlobal("navigator", { webdriver: true });
  expect(counted({ url: "https://www.opencouncils.com/manchester" })).toBeNull();
});
