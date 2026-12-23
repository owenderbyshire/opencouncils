<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# OpenCouncils: working on this codebase

OpenCouncils covers every principal council in the UK (382 in November 2026): who runs each council, what it is deciding and what the watchdogs say. English only. Published by DC Group. The brief is `docs/SPEC.md`: check work against it and bring any change of direction to Owen first.

The code was copied from opencouncil.wales (repo owenderbyshire/localrecord) on 13 November 2026 and is now separate: changes here never go back there. The Welsh site stays standalone; OpenCouncils may reuse its data for Wales. Much of what follows describes the inherited Welsh codebase. Differences:

- The council list is UK-wide: `data/curated/register.json` (built by `scripts/build-register.mjs` from mySociety's register in `data/sources/`) plus `data/curated/reorganisation.json` for changes the register doesn't hold yet. `data/curated/councils.ts` merges the register, the Welsh councils' checked addresses and `data/curated/platforms.json` (the platform census).
- The census (`pnpm pipeline census`, weekly in `.github/workflows/census.yml`) finds each council's committee system and checks its ModernGov data service; `scripts/export-platforms.mjs` writes the result to platforms.json. Councils outside Wales are switched on for full pages by adding their id to `active` in platforms.json.
- Councils without full pages have a register page at `/councils/<id>`. `src/lib/register.ts` holds the helpers; `src/i18n/messages/uk.ts` the strings.
- Welsh-only sections (planning, LDPs, consultations, StatsWales performance, the postcode finder, Welsh elections, cabinets, issues) stay in the code but are unrouted (`WALES_ONLY` in `src/proxy.ts`) and out of the nightly run (`pipeline/sequences.ts`). `/cy` addresses redirect to English.
- Council sites that refuse us (Owen, 22 December 2026): every site is asked directly, under our own name, and never another way. A firewall, a bot check or a robots file that shuts us out is a no: we keep what we hold, say on the page when it was last read, and ask the council for access. Slow, faulty or silent is not a no: keep asking gently. `pnpm pipeline refusal-report` says which is which, with the evidence. One exception, by Owen's choice: the 19 councils whose robots files close everything but which we already read daily carry on while access is asked for. If one of them refuses, stop reading it.
- A councillor list much shorter than the one held never replaces it (`looksPartial` in `pipeline/jobs/councillors.ts`).
- Summaries cap: £60 a month (`SUMMARY_MONTHLY_BUDGET_GBP`).
- Written overviews (each topic's "This month", each council's "At a glance"): the `topic-briefs` and `council-briefs` jobs, rewritten for the four nations and English only, a few each night. One cap for the two together, £25 a month, set in code only (`pipeline/lib/brief-budget.ts`); ask Owen before raising it.
- What the inspectors say (England only so far): the `regulators` job reads the Care Quality Commission's adult social care ratings, Ofsted's children's services judgements (a yearly spreadsheet: change `OFSTED_PAGE` when the next is out), the Government's Best Value Notices in force and its statutory interventions and inspections, each from the publisher's own page (`pipeline/sources/regulators.ts`), and keeps them in `pipeline_state` under `regulators`. Shown on each council's page and on `/inspections`, in the publisher's words with a link. A name that does not match exactly one council is left out (`pipeline/lib/council-names.ts`). Councils within a group are listed alphabetically, never ranked.
- Complaints to the ombudsman (England only): 141 of 317 councils' figures for 2025-26, read on 22 December 2026 from the Local Government and Social Care Ombudsman's page about each council and kept in `pipeline_state` under `ombudsman`. Its site then turned our reader away with a bot check. Owen chose to publish the 141 and not go back until the ombudsman agrees, so the `ombudsman` job is out of the nightly run: don't run it before then. Its spreadsheets sit under `/assets/attach/`, which its robots file closes: never read them. Figures that do not add up, or a page headed with another council's name, are left out. Councils are never ranked. Scotland's ombudsman has a bot check too, so Scotland is a gap. Northern Ireland's map counts complaints by where the person complaining lives, not by council, so Northern Ireland is a gap.
- Complaints to the ombudsman in Wales: the `ombudsman-wales` job reads the Public Services Ombudsman for Wales's yearly letter to each of the 22 councils (Open Government Licence), at most once a month and ten seconds apart, into `pipeline_state` under `ombudsman-wales`. The rules that read the tables (`pipeline/sources/ombudsman-letters.ts`) come from Edau. A table that does not add up is left out. England and Wales count different things: never set their figures side by side.
- Council tax this year: the `council-tax` job reads England's Band D figures from the Government's yearly spreadsheet and Wales's from the Welsh Government's (change `ENGLAND_PAGE` and `WALES_PAGE` in `pipeline/sources/council-tax.ts` when the next year's is out) and Northern Ireland's district and regional rates from the Department of Finance's table, once a week, into `pipeline_state` under `council-tax`. Shown on each council's page as published (`src/components/council-tax.tsx`): the whole area bill where the council sends the bills, a county's own part otherwise. Rates are a different measure and are never set beside Band D. Scotland is not read: the Scottish Government's spreadsheets sit behind a bot check, which the pipeline never goes round.
- Ward results: the `ward-results` job reads Democracy Club's open results export (CC BY, credit it and link the council's own result) for every ordinary council election day since 2022, and keeps each ward voting on the next election day with its last result in `pipeline_state` under `ward-results:<council>` (`pipeline/sources/dc-results.ts`). Wards with no result under the same id (boundary changes) are listed, never guessed. Scottish results there carry no votes, so first preferences come from Gerry Mulvenna's open file for IndyLive (CC BY-SA, credit him; `pipeline/sources/scottish-votes.ts`), joined by candidate id. Scotland and Northern Ireland use the single transferable vote (`voting: "stv"`): never work out how close a seat was from first preferences, use `decidingStage`. Results are by area: never join them to anything about individual voters.
- Ward profiles: the `ward-profiles` job (by hand) reads Census 2021 counts for every 2022 ward in England and Wales from Nomis and keeps shares worked out from them in `pipeline_state` under `ward-profiles`, by GSS code (`pipeline/sources/nomis-census.ts`), and Census 2022 for Scotland's 355 wards by adding up its output areas (`scotland-census.ts`; it has no deprivation table to match). Never add tables about who people are (ethnic group, religion, country of birth): these pages are read by campaigners.
- Accent: yellow, for fills only; `--accent-strong` (amber) for the few accent marks that sit like text.

## Layout

- `data/curated/councils.ts` lists the 22 councils, their ModernGov addresses and rollout phase. A council goes live by setting `moderngovBase` (after checking its `mgWebService.asmx` answers) and `active: true`.
- `pipeline/` fetches each council's ModernGov web service into Postgres. Jobs are idempotent and take `--council <id>`; see `pipeline/cli.ts` and `pipeline/sequences.ts`. `pipeline/sources/moderngov.ts` holds the parsers.
- StatsWales figures (`council-data`, `performance`) come through Edau's feed when `EDAU_FEED_URL` and `EDAU_FEED_KEY` are set (`pipeline/sources/edau.ts`), otherwise from StatsWales directly. Edau keeps each read under a slice key worked out from the labels here; if you change a measure's labels, change its slice in Edau's `data/curated/statistics.ts` too, or the read finds no rows and the previous figures stay.
- `src/db/schema.ts` is the schema (Drizzle). Every council table is keyed by `(council_id, upstream id)`, so all councils share one database and, later, one search index. Migrations live in `drizzle/`.
- `src/data/*.ts` is the website's data layer: server-only functions with `"use cache"`, `cacheLife(...)` and `cacheTag(...)`. Pages never query the database directly.
- `src/app/[lang]/[council]/...` holds a council's pages. `lang` is `en` or `cy`. English is served at `/`, Welsh at `/cy` (see `src/proxy.ts`).
- `src/i18n/` has locale helpers; `src/i18n/messages/<area>.ts` holds each area's strings in both languages.

## Conventions

- Data functions: `"use cache"` first line, then `cacheLife("pipeline")` for data only the pipeline changes (a week, refreshed by tag) or `"days"` / `"hours"` for anything that depends on today's date, then `cacheTag(...)` with the tags the pipeline sends: `meetings`, `meeting:<council>:<id>`, `councillors`, `committees`, `reference`. Compute today with `ukToday()` inside the cached function. Write SQL with `rows<T>(sql`...`)` from `src/data/db.ts`, cast counts `::int`, numerics `::float8` and dates `::text`. Arguments and return values must be serialisable.
- Pages: get the locale with `await getLocale()`. Anything that reads `params` or `searchParams` must sit inside `<Suspense>` with a skeleton fallback; resolve the council with `councilFrom(params)` from `src/lib/route.ts`. Unknown IDs call `notFound()`. Give dynamic routes a small `generateStaticParams` wrapped in `atLeastOne`.
- Metadata: `generateMetadata` returns `pageMetadata({ locale, path, title, description })` from `src/lib/metadata.ts`.
- Strings: never hard-code user-facing text in a page; add it to the area's messages module with `defineMessages({ en: {...}, cy: {...} })`. Use `<Rich>` for sentences with emphasis or links, and `pickText` / `<Bi>` for bilingual database fields. Council agenda titles and minutes are usually English only: mark them `lang="en"` on Welsh pages.
- Formatting: `formatDate`, `formatNumber`, `formatPercent`, `formatList` from `src/i18n/format.ts`. Never format calendar dates with `new Date()` directly.
- Links: internal links go through `href(locale, path)`. Links to council sites come from `src/lib/official-urls.ts`.
- Parties: `partyColour(id)` and `partyName(locale, id, label)` from `src/lib/parties.ts`. Local groups keep the council's own label. Party colours are for data marks only.

## Writing and design

- Plain language is the rule for the whole site. Write for someone who knows nothing about councils. Explain any term where it appears (Cabinet, scrutiny, call-in, prejudicial interest), say what something means and what happens next.
- British English. Plain, direct sentences. No em dashes, no "not X but Y" constructions, no rhetorical signposting, no marketing tone.
- Welsh strings are written for Welsh readers, not word-for-word translations. Use the terms councils use: Cyngor llawn, Cabinet, craffu, cynllunio, cynghorydd, datganiad o fuddiant. Mind mutations when joining text (`softMutate` in `src/i18n/welsh.ts`).
- The design is the Open family's (docs/family-design.md), taken from OpenSenedd: colourless chrome (`--ink`, `--rule`, `--surface`), Newsreader headings, IBM Plex Sans for interface and data, `.prose-read` for long reading text, `.rows` for lists, `.data-table` for tables, `.chip` filter links so every view has a URL.
- Avoid: all-caps labels, eyebrow labels, middle-dot metadata, arrows on links, decorative gradients or shadows, identical card grids.
- Accessibility: one `h1` per page; colour is never the only signal; everything reachable by keyboard.

## Checking your work

- `pnpm typecheck`, `pnpm test`, `pnpm lint`.
- Parser tests use ModernGov fixtures in `pipeline/fixtures/moderngov/` (currently the Senedd's, which share the format). Add a council's real replies there when you touch its parsing.
- With the site running: `CHROMIUM_PATH=... node scripts/screenshot.mjs http://localhost:3000 <out-dir> /cardiff /cy/cardiff [--mobile] [--dark] [--full]` and look at the images, in both languages and at phone width.
