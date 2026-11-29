import { NextResponse, type NextRequest } from "next/server";
import { db, schema } from "@/lib/db";
import { purgeExpiredSessions } from "@/lib/auth";
import { totals, breakdown } from "@/lib/stats";
import { dispatch } from "@/lib/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Nightly (see vercel.json): tidy sessions and send yesterday's summary to webhook subscribers. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  await purgeExpiredSessions();
  const d = await db();
  const orgs = await d.select().from(schema.orgs);
  const to = new Date(), from = new Date(to.getTime() - 86400_000);
  for (const org of orgs) {
    const range = { orgId: org.id, from, to, tz: org.timezone };
    const [summary, byCategory] = await Promise.all([totals(range), breakdown(range, "category")]);
    await dispatch(org.id, "summary.daily", { from: from.toISOString(), to: to.toISOString(), summary, byCategory });
  }
  return NextResponse.json({ ok: true, organisations: orgs.length });
}
