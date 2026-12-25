import { beforeEach, describe, expect, it, vi } from "vitest";

const permission = vi.fn();
const fetchText = vi.fn();
vi.mock("../lib/robots", () => ({ permission: (url: string) => permission(url) }));
vi.mock("../lib/http", () => ({ fetchText: (url: string) => fetchText(url) }));

const { listedTwice, readMeetings, readMembers, setUpAgain, wrongWards } = await import("./cmis");

// The places and addresses below are made up: this repository is public.
const LISTED = ["example-quay", "example-quay-north", "bishop-s-example", "ward-1-example"];
const held = (...names: string[]) => names.map((name) => ({ slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name }));

describe("wrongWards", () => {
  it("finds the wards with an address in their name, and the ward each one is", () => {
    const wrong = wrongWards(held("Example Quay Address: 1 Made Up Street, AB1 2CD", "Example Quay North Address: 2 Made Up Street", "Bishop's Example someone@council.example"), LISTED);
    expect([...wrong.values()]).toEqual(["example-quay", "example-quay-north", "bishop-s-example"]);
  });

  it("finds a name that ends with the first word of a label", () => {
    expect([...wrongWards(held("Example Quay North Work", "Bishop's Example Home"), LISTED)]).toEqual([
      ["example-quay-north-work", "example-quay-north"],
      ["bishop-s-example-home", "bishop-s-example"],
    ]);
  });

  it("leaves the council's own wards alone, and a former one with a proper name", () => {
    expect(wrongWards(held("Example Quay", "Example Quay North", "Ward 1 - Example", "Old Example", "Example Quay South"), LISTED).size).toBe(0);
  });

  it("says when no right ward can be told", () => {
    expect([...wrongWards(held("Old Example Address: 3 Made Up Street"), LISTED).values()]).toEqual([null]);
  });
});

describe("listedTwice", () => {
  const person = (id: number, name: string, ward: string | null, read = true) => ({ id, name, ward, read });

  it("finds one person under two numbers, and keeps the entry with a ward", () => {
    expect([...listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann example", null), person(3, "Bob Example", null)])]).toEqual([[2, 1]]);
  });

  it("keeps two people who share a name, and anyone whose page could not be read", () => {
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", "Example North")]).size).toBe(0);
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", null, false)]).size).toBe(0);
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", "Example North"), person(3, "Ann Example", null)]).size).toBe(0);
  });
});

describe("setUpAgain", () => {
  const committee = (id: number, name: string, first: string, last: string) => ({ id, name, first, last });

  it("finds last year's committees beside this year's", () => {
    const list = [committee(137, "Cabinet", "2025-06-18", "2026-04-22"), committee(148, "Cabinet", "2026-06-17", "2027-03-10"), committee(121, "cabinet ", "2024-06-19", "2025-04-16"), committee(149, "Audit Committee", "2026-07-21", "2027-04-14")];
    expect([...setUpAgain(list)].sort()).toEqual([121, 137]);
  });

  it("leaves two of one name that meet side by side", () => {
    expect(setUpAgain([committee(1, "Appeals Panel", "2026-01-10", "2026-09-01"), committee(2, "Appeals Panel", "2026-05-01", "2027-01-10")]).size).toBe(0);
    expect(setUpAgain([committee(1, "Appeals Panel", "2026-01-10", "2026-05-01"), committee(2, "Appeals Panel", "2026-05-01", "2027-01-10")]).size).toBe(0);
  });
});

describe("readMembers", () => {
  const url = "https://council.example/cmis/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/1/Default.aspx";
  /** A committee's page with its table of members, and links to the other pages of that table. */
  const page = (ids: number[], others: number[] = []) => {
    const rows = ids.map((id) => `<tr class="rgRow"><td><a href="/cmis/Councillors/tabid/63/ctl/ViewCMIS_Person/mid/383/id/${id}/ScreenMode/Alphabetical/Default.aspx">Ann Example</a></td><td class="RoleColumn">Member</td><td class="DatesColumn">20/05/2026 - current</td></tr>`);
    const links = others.map((n) => `<a href="Default.aspx?gridMembersElectedChangePage=${n}">${n}</a>`);
    return { ok: true, url, text: `<table id="dnn_ctr381_gridMembersElected_ctl00">${rows.join("")}<tr class="rgPager"><td>${links.join("")}</td></tr></table>` };
  };
  beforeEach(() => {
    permission.mockReset().mockResolvedValue("allowed");
    fetchText.mockReset().mockResolvedValue(page([3, 4], [1, 2]));
  });

  it("goes through every page of a long table", async () => {
    expect((await readMembers(page([1, 2], [2])))?.map((m) => m.id)).toEqual([1, 2, 3, 4]);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("asks a site whose robots file closes it for no second page, and keeps no part of the list", async () => {
    permission.mockResolvedValue("closed");
    expect(await readMembers(page([1, 2], [2]))).toBeNull();
    expect(fetchText).not.toHaveBeenCalled();
  });

  it("still reads a table that fits on the page already read", async () => {
    permission.mockResolvedValue("closed");
    expect((await readMembers(page([1, 2])))?.map((m) => m.id)).toEqual([1, 2]);
  });
});

describe("readMeetings", () => {
  const url = "https://council.example/cmis/Committees/tabid/62/ctl/ViewCMIS_CommitteeDetails/mid/381/id/9/Default.aspx";
  /** Twelve pages of a committee that meets each month: page 1 starts in January 2018, and its ten meetings are the first of each month. */
  const LAST = 12;
  const day = (n: number) => `1 ${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][n % 12]} ${2018 + Math.floor(n / 12)}`;
  /** A page as the site gives it: ten meetings, and links to the others of its set of five and to the one either side of the set. */
  const page = (at: number, says = true) => {
    const rows = Array.from({ length: 10 }, (_, i) => (at - 1) * 10 + i).map((n) => `<tr class="rgRow"><td><a href="/cmis/Meetings/tabid/70/ctl/ViewMeetingPublic/mid/397/Meeting/${n + 1}/Committee/9/Default.aspx">${day(n)} - 10:00 : TBC</a></td><td>Scheduled</td></tr>`);
    const start = Math.floor((at - 1) / 5) * 5 + 1;
    const links = Array.from({ length: 7 }, (_, i) => start - 1 + i).filter((n) => n >= 1 && n <= LAST).map((n) => (n === at ? (says ? `<a class="rgCurrentPage" href="javascript:__doPostBack('x','')"><span>${n}</span></a>` : "") : `<a href="${url}?gridMeetingsChangePage=${n}"><span>${n < start || n > start + 4 ? "..." : n}</span></a>`));
    return { ok: true, url, text: `<table id="gridMembersElected_ctl00"><tr class="rgPager"><td><a class="rgCurrentPage" href="#"><span>1</span></a></td></tr></table><table id="gridMeetings_ctl00">${rows.join("")}<tr class="rgPager"><td>${links.join("")}</td></tr></table>` };
  };
  const asked = () => fetchText.mock.calls.map(([u]) => Number(String(u).match(/ChangePage=(\d+)/)?.[1]));
  beforeEach(() => {
    fetchText.mockReset().mockImplementation(async (u: string) => page(Number(u.match(/ChangePage=(\d+)/)?.[1])));
  });

  it("reads the meetings to come, and none before the page the table opens at", async () => {
    // Page 10 runs from July 2025 to April 2026.
    const read = await readMeetings(page(10), { from: "2022-05-01", back: "2026-02-15" });
    expect(asked()).toEqual([11, 12]);
    expect(read).toMatchObject({ pages: 3, error: null });
    expect(read.meetings.map((m) => m.id)).toEqual(Array.from({ length: 30 }, (_, i) => 91 + i));
  });

  it("turns back a page while the past fortnight may be on it", async () => {
    // The table has just moved on to page 11, which starts in May 2026: April's meeting is on the page before.
    await readMeetings(page(11), { from: "2022-05-01", back: "2026-04-20" });
    expect(asked()).toEqual([12, 10]);
  });

  it("goes back to the start of the record on the committee's own night, and no further", async () => {
    const read = await readMeetings(page(10), { from: "2022-05-01", back: "2022-05-01" });
    // Page 6 starts in March 2022, before the record does.
    expect(asked()).toEqual([11, 12, 9, 8, 7, 6]);
    expect(read.meetings.map((m) => m.date).sort()[0]).toBe("2022-05-01");
    expect(read.meetings).toHaveLength(68);
  });

  it("reads every page where the table doesn't say which one this is", async () => {
    await readMeetings(page(10, false), { from: "2022-05-01", back: "2026-02-15" });
    expect([...asked()].sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
  });

  it("keeps what was read when a page fails", async () => {
    fetchText.mockResolvedValue({ ok: false, error: "HTTP 500" });
    const read = await readMeetings(page(10), { from: "2022-05-01", back: "2026-02-15" });
    expect([read.meetings.length, read.error]).toEqual([10, "HTTP 500"]);
  });

  it("asks for no more where all the meetings are on one page", async () => {
    const one = { url, text: page(1).text.replace(/<tr class="rgPager">[\s\S]*?<\/tr>/g, "") };
    expect(await readMeetings(one, { from: "2018-01-01", back: "2018-01-01" })).toMatchObject({ pages: 1, error: null });
    expect(fetchText).not.toHaveBeenCalled();
  });
});
