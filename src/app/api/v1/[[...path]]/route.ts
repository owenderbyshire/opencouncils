/**
 * OpenCouncils' open data API. Read-only JSON (or CSV with ?format=csv),
 * free to use under the Open Government Licence. See /data for the guide.
 *
 *   /api/v1                                   what's available
 *   /api/v1/councils                          the 22 councils
 *   /api/v1/councils/{id}/meetings            ?from=&to=&page=
 *   /api/v1/councils/{id}/meetings/{meeting}  agenda, minutes, decisions, papers, attendance, summary
 *   /api/v1/councils/{id}/councillors
 *   /api/v1/councils/{id}/committees
 *   /api/v1/meetings                          ?council=&from=&to=&changedSince=&after=&size=   every meeting in full, for copying the lot
 *   /api/v1/coverage                          what is held for each council: meetings, from when, councillors
 *   /api/v1/decisions                         ?council=&topic=&from=&page=
 *   /api/v1/planning                          ?authority=&from=&page=   applications read from councils' own registers
 *   /api/v1/consultations
 *   /api/v1/cabinets                          ?council=&topic=   who holds what: leaders, Cabinet members, committee chairs
 *   /api/v1/planned-decisions                 ?council=&topic=&from=&executive=1&page=   decisions councils plan to take
 *   /api/v1/council-briefs                    ?council=   the latest AI-written monthly overview of each council
 *   /api/v1/topic-briefs                      ?topic=     the latest AI-written monthly overview of each topic
 *   /api/v1/planned-decisions/coverage        which councils' lists can be read, and when each last was
 *   /api/v1/wards                             ?council=   every ward voting on the next election day: last result, boundaries, census figures
 *   /api/v1/past-results                      ?council=   for each council voting next: the ward map it votes on, the seats and votes each party won at each election held, and each ward's results before its last one
 *   /api/v1/by-elections                      ?council=   every council by-election held, across the UK: who won, party by party, beside the ward's result before it
 *   /api/v1/party-balance                     ?council=   who holds each council now: seats by party, majority, elected mayor, Cabinet
 *   /api/v1/council-census                    ?council=   what the census says about each council's area, beside its nation
 *   /api/v1/council-services                  ?council=   each council's services in official figures, beside what people who live there or use them said (England and Wales)
 *   /api/v1/strategic-authorities             England's 20 strategic authorities, most led by a mayor: which can be read, what is held, and why the rest can't be
 *   /api/v1/strategic-authorities/meetings    ?authority=&from=&to=&changedSince=&after=&size=   their meetings in full, in the same form as /api/v1/meetings
 */
import type { NextRequest } from "next/server";
import { authorityById } from "@data/curated/authorities";
import { apiAuthorities, apiAuthorityMeetings } from "@/data/authorities";
import { apiByElections, BY_ELECTIONS_LICENCE } from "@/data/by-elections";
import { apiCouncilCensus, COUNCIL_CENSUS_LICENCE } from "@/data/council-census";
import { apiCouncilServices, COUNCIL_SERVICES_LICENCE } from "@/data/council-services";
import { apiPartyBalance, PARTY_BALANCE_LICENCE } from "@/data/party-balance";
import { apiPastResults, PAST_RESULTS_LICENCE } from "@/data/past-results";
import { apiWards, WARDS_LICENCE } from "@/data/wards";
import {
  apiCabinets,
  apiCouncilBriefs,
  apiTopicBriefs,
  apiCommittees,
  apiConsultations,
  apiCoverage,
  apiCouncillors,
  apiDecisions,
  apiMeeting,
  apiMeetings,
  apiMeetingsExport,
  apiPlannedCoverage,
  apiPlannedDecisions,
  apiPlanning,
  type ApiList,
} from "@/data/open-data";
import { issueBySlug } from "@data/curated/compare-decisions";
import { apiCompare } from "@/data/compare-decisions";
import { PLANNING_AUTHORITIES } from "@data/curated/planning-authorities";
import { liveCouncil, LIVE_COUNCILS } from "@/lib/councils";
import { badCursor, exportSize } from "@/lib/meetings-export";
import { registerEntry } from "@/lib/register";
import { isId } from "@/lib/route";
import { SITE } from "@/lib/site";
import { TOPIC_BY_SLUG } from "@/lib/topics";

/** The lists the campaigns tool on Edau UK reads, about council elections and services, each under its own sources' licences. */
const ELECTION_LISTS = {
  wards: { read: apiWards, licence: WARDS_LICENCE },
  "past-results": { read: apiPastResults, licence: PAST_RESULTS_LICENCE },
  "by-elections": { read: apiByElections, licence: BY_ELECTIONS_LICENCE },
  "party-balance": { read: apiPartyBalance, licence: PARTY_BALANCE_LICENCE },
  "council-census": { read: apiCouncilCensus, licence: COUNCIL_CENSUS_LICENCE },
  "council-services": { read: apiCouncilServices, licence: COUNCIL_SERVICES_LICENCE },
};

const LICENCE =
  "Open Government Licence v3.0 (council records); summaries by OpenCouncils, free to reuse with attribution; planning applications: no licence stated. These records come from councils' own planning registers. Check the original register before reusing them.";

/** None of the 13 states a licence for its meetings that we have read, so none is claimed. */
const AUTHORITIES_LICENCE = "Summaries by OpenCouncils, free to reuse with attribution. Agendas, minutes and decisions are each authority's own: no licence stated. Check with the authority before reusing them.";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body, null, 1), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=900, s-maxage=900",
      "access-control-allow-origin": "*",
    },
  });
}

function csv(list: ApiList, name: string): Response {
  const cols = [...new Set(list.rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    if (v === null || v === undefined) return "";
    // A list of plain values reads "a; b". Anything with fields of its own, such as a ward's candidates, stays as JSON.
    const plain = Array.isArray(v) && v.every((x) => typeof x !== "object");
    const raw = plain ? v.join("; ") : typeof v === "object" ? JSON.stringify(v) : String(v);
    // Stop spreadsheets treating text such as "=HYPERLINK(...)" as a formula.
    const s = typeof v === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [cols.join(","), ...list.rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
  return new Response(`﻿${body}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}.csv"`,
      "cache-control": "public, max-age=900, s-maxage=900",
      "access-control-allow-origin": "*",
    },
  });
}

const notFound = (what: string) => json({ error: `Not found: ${what}` }, 404);

export async function GET(req: NextRequest, { params }: { params: Promise<{ path?: string[] }> }) {
  const path = (await params).path ?? [];
  const q = req.nextUrl.searchParams;
  const page = Math.min(10_000, Math.max(1, Number.parseInt(q.get("page") ?? "1", 10) || 1));
  const asCsv = q.get("format") === "csv";
  // Up to 1,000 rows a page when asked; 100 by default.
  const size = Math.min(1000, Math.max(1, Number.parseInt(q.get("size") ?? "100", 10) || 100));
  const list = (data: ApiList, name: string, licence = LICENCE) =>
    asCsv
      ? csv(data, name)
      : json({
          licence,
          source: SITE.url,
          total: data.total,
          page: data.page,
          pageSize: data.pageSize,
          next: data.page * data.pageSize < data.total ? `${req.nextUrl.pathname}?${new URLSearchParams({ ...Object.fromEntries(q), page: String(data.page + 1) })}` : null,
          ...(data.coverage ? { coverage: data.coverage } : {}),
          rows: data.rows,
        });

  const [a, b, c, d] = path;
  if (!a)
    return json({
      name: `${SITE.name} open data API`,
      licence: LICENCE,
      guide: `${SITE.url}/data`,
      endpoints: [
        "/api/v1/councils",
        "/api/v1/councils/{id}/meetings?from=YYYY-MM-DD&to=YYYY-MM-DD&page=1",
        "/api/v1/councils/{id}/meetings/{meetingId}",
        "/api/v1/councils/{id}/councillors",
        "/api/v1/councils/{id}/committees",
        "/api/v1/meetings?council={id}&from=YYYY-MM-DD&to=YYYY-MM-DD&changedSince=YYYY-MM-DDTHH:MM:SSZ&after={cursor}&size=100",
        "/api/v1/coverage",
        "/api/v1/decisions?council={id}&topic={topic}&from=YYYY-MM-DD&page=1",
        "/api/v1/planning?authority={id}&from=YYYY-MM-DD&page=1",
        "/api/v1/consultations",
        "/api/v1/cabinets?council={id}&topic={topic}",
        "/api/v1/planned-decisions?council={id}&topic={topic}&from=YYYY-MM-DD&executive=1&page=1",
        "/api/v1/planned-decisions/coverage",
        "/api/v1/council-briefs?council={id}",
        "/api/v1/topic-briefs?topic={topic}",
        "/api/v1/wards?council={id}&page=1",
        "/api/v1/past-results?council={id}&page=1",
        "/api/v1/by-elections?council={id}&page=1",
        "/api/v1/party-balance?council={id}&page=1",
        "/api/v1/council-census?council={id}&page=1",
        "/api/v1/council-services?council={id}&page=1",
        "/api/v1/strategic-authorities",
        "/api/v1/strategic-authorities/meetings?authority={id}&from=YYYY-MM-DD&to=YYYY-MM-DD&changedSince=YYYY-MM-DDTHH:MM:SSZ&after={cursor}&size=100",
        "/api/v1/compare/council-tax-2026-27",
        "/api/v1/compare/visitor-levy",
      ],
      formats: "JSON by default; add ?format=csv to any list. Lists give 100 rows a page; ask for up to 1,000 with ?size=1000.",
    });

  if (a === "councils") {
    if (!b) {
      const data: ApiList = {
        total: LIVE_COUNCILS.length,
        page: 1,
        pageSize: LIVE_COUNCILS.length,
        rows: LIVE_COUNCILS.map((x) => ({ id: x.id, name: x.nameEn, nameCy: x.nameCy, nation: x.nation, gss: x.gss, website: x.website, records: x.recordsUrl, page: `${SITE.url}/${x.id}` })),
      };
      return list(data, "councils");
    }
    const council = liveCouncil(b);
    if (!council) return notFound(`council ${b}`);
    if (c === "meetings" && !d) return list(await apiMeetings(council.id, q.get("from"), q.get("to"), page, size), `${council.id}-meetings`);
    if (c === "meetings" && d) {
      if (!isId(d)) return notFound(`meeting ${d}`);
      const m = await apiMeeting(council.id, Number(d));
      return m ? json({ licence: LICENCE, page: `${SITE.url}/${council.id}/meetings/${d}`, meeting: m }) : notFound(`meeting ${d}`);
    }
    if (c === "councillors") return list(await apiCouncillors(council.id), `${council.id}-councillors`);
    if (c === "committees") return list(await apiCommittees(council.id), `${council.id}-committees`);
    return notFound(path.join("/"));
  }
  if (a === "meetings") {
    if (b) return notFound(path.join("/"));
    const council = q.get("council");
    if (council && !liveCouncil(council)) return notFound(`council ${council}`);
    // An `after` that is not a cursor is an error, never the first page again (a copy job would go round for ever).
    if (badCursor(q.get("after"))) return json({ error: "Bad request: `after` is not a cursor from this list. Follow `next` as it was sent." }, 400);
    const data = await apiMeetingsExport(council, q.get("from"), q.get("to"), q.get("after"), exportSize(q.get("size")), q.get("changedSince"));
    return json({
      licence: LICENCE,
      source: SITE.url,
      total: data.total,
      pageSize: data.pageSize,
      // The next page starts after the last meeting on this one. Null on the last page.
      next: data.after ? `${req.nextUrl.pathname}?${new URLSearchParams({ ...Object.fromEntries(q), after: data.after })}` : null,
      rows: data.rows,
    });
  }
  if (a === "strategic-authorities") {
    if (!b) return list(await apiAuthorities(), "strategic-authorities", AUTHORITIES_LICENCE);
    if (b !== "meetings" || c) return notFound(path.join("/"));
    const authority = q.get("authority");
    if (authority && !authorityById(authority)?.sources.length) return notFound(`strategic authority ${authority}`);
    if (badCursor(q.get("after"))) return json({ error: "Bad request: `after` is not a cursor from this list. Follow `next` as it was sent." }, 400);
    const data = await apiAuthorityMeetings(authority, q.get("from"), q.get("to"), q.get("after"), exportSize(q.get("size")), q.get("changedSince"));
    return json({
      licence: AUTHORITIES_LICENCE,
      source: SITE.url,
      total: data.total,
      pageSize: data.pageSize,
      next: data.after ? `${req.nextUrl.pathname}?${new URLSearchParams({ ...Object.fromEntries(q), after: data.after })}` : null,
      rows: data.rows,
    });
  }
  if (Object.hasOwn(ELECTION_LISTS, a)) {
    if (b) return notFound(path.join("/"));
    const { read, licence } = ELECTION_LISTS[a as keyof typeof ELECTION_LISTS];
    const data = await read(q.get("council"), page, size);
    if (asCsv) return csv(data, a);
    return json({
      licence,
      source: SITE.url,
      total: data.total,
      page: data.page,
      pageSize: data.pageSize,
      next: data.page * data.pageSize < data.total ? `${req.nextUrl.pathname}?${new URLSearchParams({ ...Object.fromEntries(q), page: String(data.page + 1) })}` : null,
      ...(data.coverage ? { coverage: data.coverage } : {}),
      rows: data.rows,
    });
  }
  if (a === "coverage") {
    if (b) return notFound(path.join("/"));
    return list(await apiCoverage(), "coverage");
  }
  if (a === "compare") {
    const issue = b ? issueBySlug(b) : undefined;
    if (!issue || c) return notFound(path.join("/"));
    const all = await apiCompare(issue);
    return list({ total: all.length, page: 1, pageSize: all.length, rows: all }, `opencouncil-${issue.slug}`);
  }
  if (a === "decisions") {
    const council = q.get("council");
    const topic = q.get("topic");
    if (council && !liveCouncil(council)) return notFound(`council ${council}`);
    if (topic && !TOPIC_BY_SLUG.has(topic)) return notFound(`topic ${topic}`);
    return list(await apiDecisions(council, topic, q.get("from"), page, size), "decisions");
  }
  if (a === "planning") {
    const authority = q.get("authority");
    if (authority && !registerEntry(authority) && !PLANNING_AUTHORITIES.some((x) => x.id === authority)) return notFound(`planning authority ${authority}`);
    return list(await apiPlanning(authority, q.get("from"), page, size), "planning-applications");
  }
  if (a === "consultations") return list(await apiConsultations(), "consultations");
  if (a === "planned-decisions") {
    if (b === "coverage") return list(await apiPlannedCoverage(), "planned-decisions-coverage");
    if (b) return notFound(path.join("/"));
    const council = q.get("council");
    const topic = q.get("topic");
    if (council && !liveCouncil(council)) return notFound(`council ${council}`);
    if (topic && !TOPIC_BY_SLUG.has(topic)) return notFound(`topic ${topic}`);
    return list(await apiPlannedDecisions(council, topic, q.get("from"), q.get("executive") === "1", page, size), "planned-decisions");
  }
  if (a === "council-briefs" || a === "topic-briefs") {
    if (b) return notFound(path.join("/"));
    const council = a === "council-briefs" ? q.get("council") : null;
    const topic = a === "topic-briefs" ? q.get("topic") : null;
    if (council && !liveCouncil(council)) return notFound(`council ${council}`);
    if (topic && !TOPIC_BY_SLUG.has(topic)) return notFound(`topic ${topic}`);
    const rows = a === "council-briefs" ? await apiCouncilBriefs(council) : await apiTopicBriefs(topic);
    return json({ licence: LICENCE, source: SITE.url, total: rows.length, rows });
  }
  if (a === "cabinets") {
    const council = q.get("council");
    const topic = q.get("topic");
    if (council && !liveCouncil(council)) return notFound(`council ${council}`);
    if (topic && !TOPIC_BY_SLUG.has(topic)) return notFound(`topic ${topic}`);
    return list(await apiCabinets(council, topic), "who-holds-what");
  }
  return notFound(path.join("/"));
}
