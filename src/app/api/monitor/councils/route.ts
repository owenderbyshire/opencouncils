import { eq } from "drizzle-orm";
import { getMonitor } from "@/data/monitors";
import { getDb } from "@/db";
import { monitors } from "@/db/schema";
import { MONITORS_PAID, monitorLive } from "@/lib/monitors/access";
import { monitorPlan } from "@/lib/monitors/plans";
import { monitorForm } from "../form";

/** Changes which of the councils a reader follows their live monitor covers. */
export async function POST(req: Request) {
  const { reader, back, councils } = await monitorForm(req);
  if (!MONITORS_PAID) return back("payments");
  if (!reader) return back();
  const held = await getMonitor(reader.id);
  const plan = held ? monitorPlan(held.plan) : null;
  if (!held || !plan || !monitorLive(held, new Date())) return back();
  if (!councils.length || councils.length > plan.councils) return back("councils");
  await getDb().update(monitors).set({ councils, updatedAt: new Date() }).where(eq(monitors.subscriberId, reader.id));
  return back("saved");
}
