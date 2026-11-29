import { NextResponse, type NextRequest } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { apiAuth } from "@/lib/api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const d = await db();
  const rows = await d.select().from(schema.products).where(eq(schema.products.orgId, ctx.orgId)).orderBy(asc(schema.products.name));
  return NextResponse.json({ data: rows.map(p => ({ id: p.id, name: p.name, costPerKg: p.costPerKg, active: p.active })) });
}
