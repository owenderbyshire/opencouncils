/**
 * This repository is public, so its run logs are too. A job prints counts, councils, dates, record numbers and the
 * addresses of public pages: never a page's words, a title, a row, anyone's name or where someone lives. This reads
 * every line the pipeline can print. `publicLine` (pipeline/lib/public-log.ts) is the last check when a job runs.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const PIPELINE = join(__dirname, "..", "pipeline");

/** What prints, or ends up printed: a job's log and counts, and the reasons it gives for failing. */
const PRINTS = /^(?:ctx\.(?:log|warn|count)|console\.\w+|(?:problems|failed|trouble|errors|notes)\.push)$/;
/** Lists of reasons, whose every line is read where it is added. */
const REASONS = /^(?:problems|failed|trouble|errors|notes)$/;
/** Fields that hold a page's words, someone's name or a place. */
const WORDS =
  /^(?:title|name|description|address|quote|text|proposal|subject|overview|headline|label|note|reason|question|summary)(?:En|Cy)?s?$|^(?:html|candidates|people|person|members|holder|role|party|ward|wards|reply|content|minutes|agenda|decision|email|postcode|phone|body|location|Title|Name)$/;
/** Variables that hold a whole text. */
const TEXTS = /^(?:text|html|body|reply|title|quote|subject|label|address|description|names)$/;
/** These count, mask a line's words, or show only a wording that is used often. */
const SAFE = /^(?:n|safe|maskWords|commonWordings|outcome)$/;

/** What may be printed although its field's name says it could hold words, or although it is a whole object or list. */
const FINE: Record<string, string[]> = {
  "the name of a council, a nation or one of our own tables": [
    "jobs/census-areas.ts n.name",
    "jobs/census-areas.ts t.name",
    "jobs/compositions.ts unmatched.join",
    "jobs/council-services-england.ts gaps.join",
    "jobs/council-services.ts gaps.join",
    "jobs/council-tax.ts r.name",
    "jobs/election-day.ts gone.join",
    "jobs/election-results.ts notFound.join",
    "jobs/performance.ts missing.join",
    "jobs/planning-appeals.ts a.name",
    "jobs/planning-figures.ts gaps.join",
    "jobs/planning-planit.ts spare.join",
    "jobs/planning-planit.ts twice.join",
    "jobs/planning-registers.ts c.name",
    "jobs/planning-sources-report.ts names.join",
    "jobs/read-days.ts late.join",
    "jobs/refusal-report.ts ids.join",
    "jobs/regulators.ts e.name",
    "jobs/regulators.ts n.name",
    "jobs/regulators.ts report.name",
    "jobs/regulators.ts unclear.join",
    "jobs/regulators.ts withdrawn.join",
    "jobs/ward-by-elections.ts unknown.join",
    "lib/each-council.ts skipped.join",
    "lib/unminuted.ts b.name",
    "sources/places.ts a.name",
  ],
  "official figures for a council or a nation": [
    "jobs/census-areas.ts n.figures",
    "jobs/council-services-england.ts next",
    "jobs/council-services.ts next",
    "jobs/planning-appeals.ts next",
    "jobs/planning-appeals.ts next.england",
    "jobs/planning-figures.ts next[nation]",
    "jobs/planning-figures.ts total",
    "jobs/planning-plans.ts next",
    "jobs/ward-profiles.ts scottish[code] ?? null",
  ],
  "counts, ids and dates": [
    "jobs/census-areas.ts g.wards",
    "jobs/checks.ts waiting.join",
    "jobs/cmis.ts [...roles]",
    "jobs/compositions.ts years.join",
    "jobs/council-papers.ts r",
    "jobs/election-day.ts c.wards",
    "jobs/misplaced-records.ts ids.join",
    "jobs/past-results.ts held.wards",
    "jobs/people-stored.ts t.people",
    "jobs/planning-join-report.ts Object.fromEntries([...months].sort())",
    "jobs/planning-join-report.ts same",
    "jobs/records-report.ts e",
    "jobs/records-report.ts h",
    "jobs/records-report.ts s",
    "jobs/records-report.ts t",
    "jobs/summaries.ts misplaced.join",
  ],
  "the names of our own jobs": ["lib/oversee.ts steps.join"],
  "the names of a file's columns": ["jobs/arcus.ts ARCUS_FIELDS.join", "jobs/planning-appeals.ts head.join", "jobs/planning-registers.ts head.join", "sources/results-archive.ts absent.join"],
  "our own words, or the start of a reply that refuses us": [
    "jobs/authorities.ts troubles.join",
    "jobs/arcus.ts act.error",
    "jobs/arcus.ts info.actions?.[0]?.error",
    "jobs/arcus.ts reply",
    "jobs/checks.ts k.reason",
    "jobs/checks.ts text",
    "jobs/executive-posts.ts read.note",
    "jobs/planning-reasons.ts kinds.join",
    "jobs/planning-reasons.ts reply",
    "jobs/refusal-report.ts records.note",
    "jobs/refusal-report.ts robots.note",
    "lib/notify.ts subject",
    "lib/unminuted.ts t.reason",
    "sources/ombudsman-letters.ts label",
    "sources/places.ts label",
  ],
  "a ward, as an official election result names it": ["jobs/ward-results.ts w.ward", "sources/election-results.ts w.ward"],
  "the address of a public site or document": ["jobs/census.ts passedOver.join", "jobs/vale.ts m.minutes"],
  "words already masked": ["jobs/page-outline.ts lines.join"],
};
const fine = new Set(Object.values(FINE).flat());

/** Not these two: they print what a job gives them, through `publicLine`. */
const PRINTERS = ["lib/job.ts", "lib/run.ts"];
const files = readdirSync(PIPELINE, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !PRINTERS.includes(f));

/** The list that a `join` prints, without what sorts or cuts it. */
function list(node: ts.Expression): ts.Expression {
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && /^(?:slice|sort|filter)$/.test(node.expression.name.text)) return list(node.expression.expression);
  const [only] = ts.isArrayLiteralExpression(node) ? node.elements : [];
  return only && ts.isSpreadElement(only) ? list(only.expression) : node;
}

/** Every value a printing call would show that could be someone's words, as code. A count, a test or a masked value isn't one. */
function shown(node: ts.Node): string[] {
  if (ts.isPropertyAccessExpression(node) && /^(?:length|size)$/.test(node.name.text)) return [];
  if (ts.isCallExpression(node) && SAFE.test(node.expression.getText())) return [];
  if (ts.isPrefixUnaryExpression(node) || (ts.isBinaryExpression(node) && /^(?:[=!]==?|[<>]=?|instanceof|in|-|\*|\/|%)$/.test(node.operatorToken.getText()))) return [];
  if (ts.isConditionalExpression(node)) return [...shown(node.whenTrue), ...shown(node.whenFalse)];
  if (ts.isCallExpression(node) && node.expression.getText() === "JSON.stringify" && !ts.isObjectLiteralExpression(node.arguments[0])) return [node.arguments[0].getText()];
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "join") {
    const joined = list(node.expression.expression);
    if (ts.isIdentifier(joined)) return REASONS.test(joined.text) ? [] : [`${joined.text}.join`];
  }
  if (ts.isPropertyAccessExpression(node) && WORDS.test(node.name.text)) return [node.getText()];
  if (ts.isShorthandPropertyAssignment(node) && WORDS.test(node.name.text)) return [node.name.text];
  if (ts.isIdentifier(node) && TEXTS.test(node.text) && !ts.isPropertyAccessExpression(node.parent) && !ts.isPropertyAssignment(node.parent)) return [node.text];
  return node.getChildren().flatMap(shown);
}

const calls: Array<{ file: string; line: number; shows: string[] }> = [];
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(join(PIPELINE, file), "utf8"), ts.ScriptTarget.Latest, true);
  const add = (node: ts.Node, printed: readonly ts.Node[]) => calls.push({ file, line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1, shows: printed.flatMap(shown) });
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && PRINTS.test(node.expression.getText())) add(node, node.arguments);
    else if (ts.isNewExpression(node) && /^(?:Error|PartialFailure)$/.test(node.expression.getText())) add(node, node.arguments ?? []);
    else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && /^ctx\.stats\b/.test(node.left.getText())) add(node, [node.right]);
    ts.forEachChild(node, visit);
  };
  visit(source);
}

describe("what the pipeline prints", () => {
  it("is read whole", () => {
    expect(calls.length).toBeGreaterThan(500);
  });

  it("is never someone's words, a name or a row", () => {
    const wrong = calls.flatMap((c) => c.shows.filter((code) => !fine.has(`${c.file} ${code}`)).map((code) => `pipeline/${c.file}:${c.line} prints ${code}`));
    expect(wrong, "print a count, a date or a record number instead").toEqual([]);
  });

  it("has no exception that nothing uses", () => {
    const used = new Set(calls.flatMap((c) => c.shows.map((code) => `${c.file} ${code}`)));
    expect([...fine].filter((k) => !used.has(k))).toEqual([]);
  });
});
