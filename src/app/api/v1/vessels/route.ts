import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { apiAuth } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const d = await db();
  const [vessels, outlets] = await Promise.all([
    d.select().from(schema.vessels).where(and(eq(schema.vessels.orgId, ctx.orgId), ctx.vesselScope ? eq(schema.vessels.id, ctx.vesselScope) : undefined)).orderBy(asc(schema.vessels.name)),
    d.select().from(schema.outlets).where(eq(schema.outlets.orgId, ctx.orgId)).orderBy(asc(schema.outlets.sort))
  ]);
  return NextResponse.json({
    data: vessels.map(v => ({
      id: v.id, name: v.name, imo: v.imo, routeFrom: v.routeFrom, routeTo: v.routeTo, paxCapacity: v.paxCapacity, active: v.active,
      outlets: outlets.filter(o => o.vesselId === v.id).map(o => ({ id: o.id, name: o.name, type: o.type, active: o.active }))
    }))
  });
}
