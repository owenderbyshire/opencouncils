/**
 * Read-only: what each Arcus register shows visitors about why an application was refused. Prints the record's field
 * names, its related lists and whether visitors may open each. Stores nothing.
 *
 *   pnpm pipeline planning-reasons-probe --council ashford,epping-forest,reading
 */
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { ARCUS_OBJECT, auraContext } from "../sources/arcus";
import { ARCUS_AUTHORITIES, arcusPermission, aura } from "./arcus";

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
      const main = await info(ARCUS_OBJECT);
      if (typeof main === "string") {
        ctx.log(`${id}: ${main}`);
        continue;
      }
      ctx.log(`${id}: FIELDS ${Object.entries(main.fields ?? {}).map(([k, f]) => `${k.replace("arcusbuiltenv__", "")}(${f.dataType})`).join(" ")}`);
      const kids = main.childRelationships ?? [];
      ctx.log(`${id}: RELATED ${kids.map((k) => `${k.childObjectApiName}.${k.fieldName}`).join(" ")}`);
      const wanted = [...new Set([...kids.map((k) => k.childObjectApiName).filter((n) => /condition|reason|decision|file|document|notice|report/i.test(n)), "ContentDocumentLink", "ContentVersion"])].slice(0, 14);
      for (const n of wanted) {
        const i = await info(n);
        ctx.log(`${id}: OBJECT ${n}: ${typeof i === "string" ? i : Object.keys(i.fields ?? {}).join(" ")}`);
      }
      // The scripts a record page asks for name the component that lists its documents.
      const scripts = [...new Set([...page.text.matchAll(/markup:\/\/([a-zA-Z0-9_]+:[a-zA-Z0-9_]+)/g)].map((m) => m[1]))].filter((s) => /arcus|file|doc/i.test(s));
      ctx.log(`${id}: COMPONENTS ${scripts.join(" ").slice(0, 1500)}`);
    }
  },
};
