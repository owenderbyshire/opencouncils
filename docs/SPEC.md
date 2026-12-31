# OpenCouncils: scope for a site covering every UK council

13 November 2026 · Owen Derbyshire · Decisions agreed 13 November 2026

## Summary

OpenCouncils (opencouncils.com) does for every principal council in the UK what opencouncil.wales does for the 22 Welsh councils: who runs each council, what it is deciding, how it is performing and what the watchdogs say, all in one consistent place.

Wales has 22 councils. The UK has around 370, and that number is moving because of English reorganisation. Covering every council in full would cost about 17 times as much as the Welsh site to run. The agreed approach:

- **Standalone site**, "Published by Commons&Co, a trading name of Datblygu Cyf" (since 30 December 2026), with Datblygu Cyf the seller, English only. No Edau feed at launch.
- **opencouncil.wales stays standalone.** OpenCouncils reuses its Welsh data.
- **Two levels of coverage.** Structured data for every council from launch. AI summaries only for monitored councils and the largest councils, capped at £60 a month.
- **Launch before the May 2027 elections**, with a reorganisation tracker as the second hook.
- **Same prices as the rest of the suite.**

## Decisions agreed

| # | Decision |
|---|---|
| 1 | Name OpenCouncils, domain opencouncils.com |
| 2 | opencouncil.wales stays standalone; OpenCouncils uses its data for Wales |
| 3 | Standalone, "Published by Commons&Co, a trading name of Datblygu Cyf", no Edau feed at launch |
| 4 | Structured data for every council; AI summaries for monitored and largest councils only |
| 5 | UK summary cap £60 a month |
| 6 | Launch before the May 2027 elections |
| 7 | Combined and strategic authorities in phase two; planning and parish councils out for now. Changed on 27 December 2026: the planning guide moves here, to /planning |
| 8 | No approach to Open Council Data UK. Their free files are used for party balance (agreed 22 November 2026), credited, and the derived figures shared on the same terms |
| 9 | Monitoring and briefing prices match the rest of the suite |
| 10 | Yellow accent colour |
| 11 | Own repo: opencouncils |
| 12 | Start from a copy of the Welsh OpenCouncil code, widened to the UK (not a fresh build or shared engine) |
| 13 | First slice: council register and the platform census together |

## The landscape

**Councils by nation**

| Nation | Principal councils | Notes |
|---|---|---|
| England | about 317 (21 counties, 164 districts, 132 unitaries) | Falls to about 307 when Surrey's 12 councils become East and West Surrey on 1 April 2027 |
| Scotland | 32 | All unitary |
| Wales | 22 | Data from opencouncil.wales |
| Northern Ireland | 11 | Narrower powers (no education or social care) |
| **Total** | **about 382 now, about 372 from April 2027** | |

Above these sit England's combined and strategic authorities, many with elected mayors (phase two). Below them sit more than 10,000 parish, town and community councils (out of scope).

**English reorganisation is unsettled.** In July 2026 the government confirmed reorganisation for 14 more two-tier areas, replacing 134 councils with 38 unitaries from April 2028. On 7 September 2026 it paused the programme for a rapid review after new legal advice, and withdrew four decisions (including Hampshire and Suffolk). Surrey goes ahead. May 2027 elections will be held on existing boundaries.

For the build, the data model treats councils as things that are created, merged and abolished, with a lineage from old councils to new ones.

**Elections in May 2027.** Scheduled council elections take place across Scotland, Wales and Northern Ireland, and in much of England. Spring 2027 is the launch window.

## Product shape

**Brand.** OpenCouncils, one word, in the family style. "Published by Commons&Co, a trading name of Datblygu Cyf" linking to commonsandco.com. Uses the shared Open site design with the pop-out sidebar. Accent colour is yellow (decided 13 November 2026). Yellow text on a light background is hard to read, so bright yellow is used for fills, map shading, chart highlights and the logo, with a deeper amber for links and text accents. Both are checked for contrast in light and dark modes.

**Relationship to opencouncil.wales.** Two separate sites. opencouncil.wales remains the Welsh product: bilingual, Edau-fed, with the five Welsh enrichments. OpenCouncils reads Welsh council data from it, so Wales is never collected twice. Light cross-links between the two.

**Code.** Copied from the Welsh OpenCouncil codebase on 13 November 2026 (decision 12) and widened to the UK. The two codebases are separate from here on; changes are not shared back.

**Name clash.** Open Council Data UK (opencouncildata.co.uk) uses a similar name for council and councillor data. No approach planned. Its free data carries a share-alike licence. Since 22 November 2026 OpenCouncils uses it for party balance and control across every council, credits it on each page and on the open data page, and shares the derived figures on the same terms. Councils' own sites stay the primary source wherever we read them.

## Scope and coverage

**Level 1: every principal council, from launch**

- Council profile: type, area, population, governance model (leader and cabinet, committee system, directly elected mayor)
- Political control and composition, with history
- Councillors by ward and party; leader, cabinet and portfolio holders
- Elections and by-elections, with results
- Meetings calendar and links to agendas, reports and minutes
- Headline finance: council tax, revenue spending by service, reserves
- Watchdog view: ombudsman decisions, audit and inspection reports, intervention status
- Reorganisation status and lineage

**Level 2: monitored and largest councils**

- AI summaries of cabinet and full council decisions
- Forward plans of upcoming key decisions
- Commissioned briefings and paid monitoring

**Phase two**

- Combined and strategic authorities, including mayors

**Out of scope for now**

- Parish, town and community councils
- Pages for single planning applications (link out instead). The planning guide at /planning shows what councils decide, how long they take and why they refuse
- Fire, police and national park authorities

## Data sources

| Need | Main sources |
|---|---|
| Councils and boundaries | ONS geography codes, OS Boundary-Line, the four nations' boundary commissions |
| Composition and councillors | Councils' own committee systems and websites |
| Elections and candidates | Democracy Club (free CSVs and API, all UK council elections) |
| Meetings, decisions, forward plans | Council committee systems. Civica's Modern.Gov is the market leader and has a web service; CMIS and a handful of others cover most of the rest. One adapter per platform, not per council |
| Finance | England: government revenue outturn and council tax statistics. Scotland: local financial returns. Wales: via opencouncil.wales. Northern Ireland: Department for Communities |
| Watchdogs | England: Local Government and Social Care Ombudsman, external audit, Ofsted, CQC, government intervention notices. Scotland: Accounts Commission and Audit Scotland, SPSO. Northern Ireland: NI Audit Office, NIPSO. Wales: via opencouncil.wales |
| Reorganisation | MHCLG decisions and statutory instruments, council announcements |

The first engineering job is a census of which committee platform each council uses and whether its feed works. That decides how quickly meetings and councillor data reach full coverage.

Accuracy rules carry over from the Welsh site: every figure sourced and dated, third-party data cited and never presented as our own, automated safeguards rather than manual sign-off of everything. Composition is checked against two independent sources (council sites and Democracy Club results plus by-elections) before publishing.

## Features

**At launch**

- Council pages
- UK map of political control, filterable by nation and council type
- Compare: one issue across councils (for example, council tax rises or reserves), with tables and charts
- Who holds what: every cabinet member for a given portfolio across the UK, such as all adult social care leads
- Elections hub for May 2027, with by-elections tracked year round
- Reorganisation tracker: which councils are going, what replaces them, timetable and status since the September pause
- Free alerts and a free weekly email

**After launch**

- Decision summaries and forward plans for more councils as demand grows
- Combined and strategic authorities
- Topic pages that follow one issue across councils

## Business model

The English market is much larger than Wales: national public affairs agencies, suppliers bidding for council contracts, trade bodies, charities, and journalists covering local government.

- Core site free and open
- Paid monitors at £25 a month per council or topic, weekly or monthly briefings
- Commissioned briefings at £10, or £50 for six
- Later: a data feed or API for agencies

A council gets AI decision summaries once someone is monitoring it, which ties running cost to revenue.

## Costs, phasing and risks

**Running costs.** Level 1 is scheduled data collection on Hetzner, at low cost. AI summaries are capped at £60 a month, spent on monitored councils first, then the largest councils by population.

**Phasing**

1. Prove the Welsh OpenCouncil on the engine (Cardiff pilot, then all 22)
2. Council register, lineage, composition, councillors, elections and finance for every UK council
3. Committee platform census and adapters; meetings data for all councils
4. Paid monitors, summaries on demand, briefings
5. Launch ahead of May 2027 elections
6. Combined and strategic authorities, forward plans at scale, topic pages

**Risks**

- **Accuracy at scale.** Around 370 sources, all changing. Two-source checks and adapter health alerts from the start.
- **Reorganisation churn.** Decisions may change again after the review. The lineage model handles this; the tracker needs regular checking.
- **Scraping fragility.** Council sites change without notice.
- **Cost creep.** Held by the £60 cap and demand-led coverage.

## Still open

- **Domain.** opencouncils.com is available to buy; attach it to the Vercel project once bought.
- **Infrastructure (done 13 November 2026):** repo owenderbyshire/opencouncils; Vercel project opencouncils in the Datblygu team, production branch main; Neon database connected as DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED (direct, for migrations and Hetzner jobs).

## Build status

**13 November 2026: first slice pushed.**
- Welsh code copied, rebranded (OpenCouncils, yellow, English only, Published by DC Group); Welsh-only sections unrouted and out of the nightly run.
- UK council register: 382 principal councils (England 317, Scotland 32, Wales 22, Northern Ireland 11) from mySociety's register, plus 15 combined authorities held for phase two. Lineage for Surrey's April 2027 reorganisation.
- Pages: home, all UK councils (filter by nation and type), a register page for every council, reorganisation tracker.
- Platform census job and weekly workflow, waiting on GitHub secrets to run.
- The 22 Welsh councils use the addresses already checked on opencouncil.wales; their records load once the pipeline runs.

**Next:** run the census, switch on the first councils outside Wales, UK control map (needs composition data and UK boundaries), Democracy Club elections.

**14 November 2026: first councils outside Wales live.**
- Census: 194 of the 360 councils outside Wales have a working ModernGov feed (189 England, 4 Scotland, Belfast). Two-tier mix-up (districts given their county's site) fixed; addresses shared by more than one council are ignored as a safeguard.
- Pilot switched on: Manchester, Sheffield, Cornwall, Edinburgh, Aberdeenshire, Belfast. Councillors, committees, meetings, Cabinet and forward plans loaded; meeting summaries started.
- Welsh data: 16 of 22 councils loaded. Bridgend, Caerphilly, Denbighshire, Flintshire, Anglesey and Wrexham block GitHub's servers and wait on the relay (needs the domain plus REVALIDATE_SECRET and SITE_URL).
- Fixes: Welsh-only blocks removed from council pages; Scottish and Northern Irish parties added, with SDLP no longer read as Labour.

**15 November 2026: second batch switched on.**
- 20 more councils, largest first: Hampshire, Lancashire, Hertfordshire, West Sussex, Derbyshire, Lincolnshire, Gloucestershire, Worcestershire, Warwickshire, Somerset, Buckinghamshire, Bradford, Liverpool, Bristol, Kirklees, Barnet, Croydon, Leicester, Wakefield, Ealing. 26 councils outside Wales now live.
- Summaries for councils outside Wales are written in English only, so the £60 cap isn't spent on Welsh nobody reads there.
- Census: council names now match as whole words. Stafford had been given Staffordshire County Council's site; fixed, which also frees Staffordshire to be switched on.
- The batch loaded (1,358 meetings, 2,763 councillors across the run). Summaries stopped: the Anthropic API organisation reached its monthly spend limit (lifts 1 December, or raise it in the Console). OpenCouncils' own cap had spent under £1. The job now stops at that error and notifies the owner.

**21 to 22 November 2026: third batch switched on.**
- 20 more councils: Staffordshire, Enfield, Tower Hamlets, Wigan, Wandsworth, Sandwell, Brent, Shropshire, Wirral, Northumberland, Southwark, Doncaster, Hillingdon, Redbridge, Lewisham, Brighton and Hove, Greenwich, Bolton, Hackney, Camden. 46 councils outside Wales now live; 130 more ready.
- The run hit its time limit before summaries: committees, councillors and meetings read one council at a time took over four hours. They now read six councils at once (each site still gets at most two requests at a time).
- 29 councils' Cabinet and forward-plan pages answer GitHub with a Cloudflare challenge (Manchester among them). They wait on the relay, which needs the domain plus REVALIDATE_SECRET and SITE_URL.
- Checks no longer flag empty Cabinet pages at councils run by committees (Belfast, Sheffield).

**22 November 2026: data from other open sources.** Agreed with Owen: take what helps from mySociety and Open Council Data UK, including features first planned for later.
- Party balance and who has the most seats for every council (Open Council Data UK), on register pages and as a chart by nation on the home page. Worked out from seat counts, so "majority" means more than half the seats.
- Climate emergency, net zero date and latest action plan for every council (CAPE, mySociety and Climate Emergency UK).
- Freedom of information: each council's WhatDoTheyKnow page.
- /find takes a postcode in England, Scotland or Wales (postcodes.io, free; Northern Ireland's need a licence, so a reader there chooses the council from a list, 29 December 2026): both councils in two-tier areas, and the ward's councillors where we hold them. No MapIt subscription needed.
- All three refresh weekly with the census; each refuses to store a file that matches fewer than 300 councils.
- Safeguard: the 16 November census lost Liverpool's and Belfast's meetings sites and switched both off. The census now keeps any address that worked, and a switched-on council stays on through a bad week. Both restored.

**22 November 2026: fourth batch, and the speed fix.**
- 20 more councils: Waltham Forest, Cumberland, Westminster, Rotherham, Wolverhampton, Salford, Stoke-on-Trent, Southampton, Harrow, Bexley, Islington, Oldham, Tameside, Westmorland and Furness, Rochdale, Portsmouth, Calderdale, North Tyneside, Sutton, Merton.
- The run took 2h55m for 66 councils (batch three: over four hours for 46). Committees 8m (was 37m), councillors 20m (was 2h22m), meetings 31m (was 1h31m). Meeting details took 85m; it, Cabinet posts and forward plans now also read six councils at once.
- Camden, Brighton and Hove and Wandsworth block GitHub's servers, so nothing could be read and their pages were empty. Switched off and listed under "waitingForRelay" in platforms.json, to switch back on when the relay works. 63 councils outside Wales now live.

**22 to 24 November 2026: every usable council switched on.**
- The remaining 110 councils went on at once, reading ten councils at a time. The first full load took 1h45m; daily runs since take about 1h35m.
- 172 councils outside Wales live. Bolsover joined Camden, Brighton and Hove and Wandsworth under "waitingForRelay": it blocks GitHub entirely.
- 85 councils' Cabinet and forward-plan pages answer GitHub with a Cloudflare challenge. Their meetings, councillors and decisions load; the Cabinet list and upcoming decisions wait on the relay.
- Summaries: 227 written in the first full run, then about 60 a day. £57.74 of November's £60 left on 23 November.
