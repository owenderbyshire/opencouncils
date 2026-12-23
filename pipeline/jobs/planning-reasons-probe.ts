/**
 * Read-only: what each Arcus register shows visitors about why an application was refused. Prints the record's field
 * names, its related lists and whether visitors may open each. Stores nothing.
 *
 *   pnpm pipeline planning-reasons-probe --council ashford,epping-forest,reading
 */
import { sql } from "drizzle-orm";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { permission } from "../lib/robots";
import { argString } from "../lib/util";
import { ARCUS_OBJECT, auraContext } from "../sources/arcus";
import { ARCUS_AUTHORITIES, arcusPermission, aura } from "./arcus";

/** The log is public: no house numbers or postcodes. */
const mask = (t: string) => t.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g, "#").replace(/\b\d{1,3}[a-zA-Z]?(?= [A-Z][a-z])/g, "#");

type Info = { fields?: Record<string, { label?: string; dataType?: string }>; childRelationships?: Array<{ childObjectApiName: string; relationshipName: string; fieldName: string }> };

export const planningReasonsProbeJob: Job = {
  name: "planning-reasons-probe",
  description: "Read-only: what planning registers show visitors about refusals",
  async run(ctx) {
    for (const id of (argString(ctx.args, "council") ?? "ashford,epping-forest,reading").split(",")) {
      const a = ARCUS_AUTHORITIES.find((x) => x.id === id);
      if (!a || (await arcusPermission(a)) !== "allowed") {
        ctx.log(`${id}: not open to us`);
        continue;
      }
      const page = await fetchText(`${a.site}${a.page}`, { fresh: true });
      const actx = page.ok ? auraContext(page.text) : null;
      if (!page.ok || !actx) {
        ctx.log(`${id}: no framework version`);
        continue;
      }
      const info = async (name: string): Promise<Info | string> => {
        const r = await aura(a, actx, [{ descriptor: "aura://RecordUiController/ACTION$getObjectInfo", params: { objectApiName: name } }]);
        if (typeof r === "string") return r;
        const act = r.actions?.[0];
        return act?.state === "SUCCESS" ? (act.returnValue as Info) : JSON.stringify(act?.error).slice(0, 120);
      };
      if (ctx.args.fields === true) {
        const main = await info(ARCUS_OBJECT);
        if (typeof main !== "string") ctx.log(`${id}: FIELDS ${Object.keys(main.fields ?? {}).join(" ")} RELATED ${(main.childRelationships ?? []).map((k) => k.childObjectApiName).join(" ")}`);
      }
      const refused = await ctx.db.transaction(
        async (tx) => [...(await tx.execute<{ reference: string; url: string }>(sql`
          select reference, url from planning_applications
          where authority = ${id} and decision ~* 'refus' and decided_date is not null and url is not null order by decided_date desc limit 3`))],
        { accessMode: "read only" },
      );
      for (const r of refused) {
        const record = r.url.split("/").pop() ?? "";
        const gql = `query docs { uiapi { query { ContentDocumentLink(where: { LinkedEntityId: { eq: "${record}" } }, first: 100) { edges { node { Id ContentDocumentId { value } ContentDocument { Title { value } FileExtension { value } LatestPublishedVersionId { value } } } } } } } }`;
        const reply = await aura(a, actx, [{ descriptor: "aura://RecordUiController/ACTION$executeGraphQL", params: { queryInput: { operationName: "docs", query: gql, variables: {} } } }]);
        ctx.log(`${id}: DOCS ${r.reference} ${record} ${mask(JSON.stringify(typeof reply === "string" ? reply : (reply.actions?.[0]?.returnValue ?? reply.actions?.[0]?.error))).slice(0, 1800)}`);
      }
      for (const path of ["/sfc/servlet.shepherd/version/download/0", "/sfc/servlet.shepherd/document/download/0", "/s/contentdocument/0"]) ctx.log(`${id}: ROBOTS ${path} ${await permission(`${a.site}${path}`)}`);
    }
  },
};
