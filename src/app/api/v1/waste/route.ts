import { NextResponse, type NextRequest } from "next/server";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { apiAuth, problem, rangeFromQuery } from "@/lib/api";
import { createEntry, EntryError, EntryInput, publicEntry } from "@/lib/waste";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const q = req.nextUrl.searchParams;
  const range = rangeFromQuery(q);
  if (!range) return problem(400, "bad_range", "from/to must be ISO dates with from before to.");
  const limit = Math.min(Math.max(Number(q.get("limit") ?? 200) || 200, 1), 1000);
  const vesselId = ctx.vesselScope ?? q.get("vesselId") ?? undefined;
  const w = schema.wasteEntries;
  const d = await db();
  const rows = await d.select().from(w).where(and(
    eq(w.orgId, ctx.orgId), gte(w.occurredAt, range.from), lt(w.occurredAt, range.to),
    vesselId ? eq(w.vesselId, vesselId) : undefined
  )).orderBy(desc(w.occurredAt)).limit(limit + 1);
  const page = rows.slice(0, limit);
  return NextResponse.json({
    data: page.map(publicEntry),
    /** pass as `to` to fetch the next (older) page */
    next: rows.length > limit ? page[page.length - 1].occurredAt.toISOString() : null
  });
}

export async function POST(req: NextRequest) {
  const ctx = await apiAuth(req, "write");
  if (ctx instanceof NextResponse) return ctx;
  let body: unknown;
  try { body = await req.json(); } catch { return problem(400, "bad_json", "The request body is not valid JSON."); }
  const parsed = EntryInput.safeParse(body);
  if (!parsed.success) return problem(422, "validation_failed", "The entry is not valid.", parsed.error.flatten().fieldErrors);
  try {
    const { entry, created } = await createEntry(ctx, parsed.data, ctx.via === "key" ? "api" : "web");
    return NextResponse.json({ data: publicEntry(entry) }, { status: created ? 201 : 200 });
  } catch (e) {
    if (e instanceof EntryError) {
      const status = e.code === "forbidden_vessel" ? 403 : 422;
      return problem(status, e.code, {
        outlet_not_found: "outletId does not exist in this organisation.",
        forbidden_vessel: "You may only register waste on your own vessel.",
        weight_not_positive: "The net weight must be greater than zero.",
        product_not_found: "productId does not exist in this organisation."
      }[e.code]);
    }
    throw e;
  }
}
