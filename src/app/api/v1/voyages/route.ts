import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema, newId } from "@/lib/db";
import { apiAuth, problem, rangeFromQuery } from "@/lib/api";
import { can } from "@/lib/domain";
import { dispatch } from "@/lib/webhooks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VoyageInput = z.object({
  vesselId: z.string().min(1),
  reference: z.string().min(1).max(60),
  departurePort: z.string().min(1).max(80),
  arrivalPort: z.string().min(1).max(80),
  departureAt: z.string().datetime({ offset: true }),
  arrivalAt: z.string().datetime({ offset: true }).nullish(),
  pax: z.number().int().min(0).nullish(),
  covers: z.number().int().min(0).nullish(),
  revenue: z.number().min(0).nullish()
});

const show = (v: typeof schema.voyages.$inferSelect) => ({
  id: v.id, vesselId: v.vesselId, reference: v.reference, departurePort: v.departurePort, arrivalPort: v.arrivalPort,
  departureAt: v.departureAt.toISOString(), arrivalAt: v.arrivalAt?.toISOString() ?? null, pax: v.pax, covers: v.covers, revenue: v.revenue
});

export async function GET(req: NextRequest) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const q = req.nextUrl.searchParams;
  const range = rangeFromQuery(q);
  if (!range) return problem(400, "bad_range", "from/to must be ISO dates with from before to.");
  const vesselId = ctx.vesselScope ?? q.get("vesselId") ?? undefined;
  const v = schema.voyages;
  const d = await db();
  const rows = await d.select().from(v).where(and(eq(v.orgId, ctx.orgId), gte(v.departureAt, range.from), lt(v.departureAt, range.to), vesselId ? eq(v.vesselId, vesselId) : undefined))
    .orderBy(desc(v.departureAt)).limit(1000);
  return NextResponse.json({ data: rows.map(show) });
}

/** Creates a voyage, or updates it when the vessel already has one with the same reference. */
export async function POST(req: NextRequest) {
  const ctx = await apiAuth(req, "write");
  if (ctx instanceof NextResponse) return ctx;
  if (!can.manage(ctx.role)) return problem(403, "forbidden", "Your role cannot change voyages.");
  let body: unknown;
  try { body = await req.json(); } catch { return problem(400, "bad_json", "The request body is not valid JSON."); }
  const p = VoyageInput.safeParse(body);
  if (!p.success) return problem(422, "validation_failed", "The voyage is not valid.", p.error.flatten().fieldErrors);
  const d = await db();
  const [vessel] = await d.select().from(schema.vessels).where(and(eq(schema.vessels.id, p.data.vesselId), eq(schema.vessels.orgId, ctx.orgId))).limit(1);
  if (!vessel) return problem(422, "vessel_not_found", "vesselId does not exist in this organisation.");
  if (ctx.vesselScope && ctx.vesselScope !== vessel.id) return problem(403, "forbidden_vessel", "You may only change voyages on your own vessel.");

  const values = {
    departurePort: p.data.departurePort, arrivalPort: p.data.arrivalPort, departureAt: new Date(p.data.departureAt),
    arrivalAt: p.data.arrivalAt ? new Date(p.data.arrivalAt) : null,
    ...(p.data.pax !== undefined ? { pax: p.data.pax } : {}),
    ...(p.data.covers !== undefined ? { covers: p.data.covers } : {}),
    ...(p.data.revenue !== undefined ? { revenue: p.data.revenue } : {})
  };
  const [saved] = await d.insert(schema.voyages)
    .values({ id: newId(), orgId: ctx.orgId, vesselId: vessel.id, reference: p.data.reference, ...values })
    .onConflictDoUpdate({ target: [schema.voyages.vesselId, schema.voyages.reference], set: values })
    .returning();
  await dispatch(ctx.orgId, "voyage.updated", show(saved));
  return NextResponse.json({ data: show(saved) });
}
