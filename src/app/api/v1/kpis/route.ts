import { NextResponse, type NextRequest } from "next/server";
import { apiAuth, problem, rangeFromQuery } from "@/lib/api";
import { breakdown, byVessel, comparison, daily, sustainability } from "@/lib/stats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const q = req.nextUrl.searchParams;
  const period = rangeFromQuery(q);
  if (!period) return problem(400, "bad_range", "from/to must be ISO dates with from before to.");
  const range = { orgId: ctx.orgId, vesselId: ctx.vesselScope ?? q.get("vesselId") ?? undefined, ...period, tz: ctx.timezone };
  const [cmp, series, category, reason, outlet, product, vessels, sus] = await Promise.all([
    comparison(range), daily(range), breakdown(range, "category"), breakdown(range, "reason"),
    breakdown(range, "outletId"), breakdown(range, "productId"), byVessel(range), sustainability(range)
  ]);
  return NextResponse.json({
    period: { from: period.from.toISOString(), to: period.to.toISOString(), timezone: ctx.timezone },
    currency: ctx.org.currency,
    targets: { baselineGramsPerCover: ctx.org.baselineG, targetGramsPerCover: ctx.org.targetG },
    summary: cmp.now, previousPeriod: cmp.before,
    diversionRate: sus.diversionRate, avoidableShare: sus.avoidableShare,
    daily: series, byCategory: category, byReason: reason, byOutlet: outlet, byProduct: product, byVessel: vessels, byDestination: sus.destinations
  });
}
