import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { apiAuth, problem } from "@/lib/api";

export const runtime = "nodejs";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const d = await db();
  const [row] = await d.select({ photo: schema.entryPhotos, vesselId: schema.wasteEntries.vesselId }).from(schema.entryPhotos)
    .innerJoin(schema.wasteEntries, eq(schema.wasteEntries.id, schema.entryPhotos.entryId))
    .where(and(eq(schema.entryPhotos.entryId, params.id), eq(schema.entryPhotos.orgId, ctx.orgId))).limit(1);
  if (!row || (ctx.vesselScope && row.vesselId !== ctx.vesselScope)) return problem(404, "not_found", "No photo.");
  return new NextResponse(Buffer.from(row.photo.data, "base64"), {
    headers: { "Content-Type": row.photo.mime, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" }
  });
}
