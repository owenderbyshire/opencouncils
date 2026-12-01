import { eq } from "drizzle-orm";
import { getMonitor } from "@/data/monitors";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import { MONITORS_PAID, monitorLive } from "@/lib/monitors/access";
import { monitorPlan } from "@/lib/monitors/plans";
import { TOPICS } from "@/lib/topics";
import { monitorForm } from "../form";

/** Changes which of the councils a reader follows their live monitor covers, or a topic watch's subject. */
export async function POST(req: Request) {
  const { form, reader, back, councils } = await monitorForm(req);
  if (!MONITORS_PAID) return back("payments");
  if (!reader) return back();
  const held = await getMonitor(reader.id);
  const plan = held ? monitorPlan(held.plan) : null;
  if (!held || !plan || !monitorLive(held, new Date())) return back();
  if (plan.topics) {
    // A topic watch changes its subject instead.
    const topic = String(form.get("topic") ?? "");
    if (!TOPICS.some((t) => t.slug === topic)) return back("topic");
    await getDb().update(monitors).set({ topics: [topic], updatedAt: new Date() }).where(eq(monitors.subscriberId, reader.id));
    return back("saved");
  }
  if (!councils.length || councils.length > plan.councils) return back("councils");
  await getDb().update(monitors).set({ councils, updatedAt: new Date() }).where(eq(monitors.subscriberId, reader.id));
  return back("saved");
}
