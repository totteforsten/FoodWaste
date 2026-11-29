import { NextResponse, type NextRequest } from "next/server";
import { apiAuth, problem } from "@/lib/api";
import { deleteEntry } from "@/lib/waste";

export const runtime = "nodejs";

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const ctx = await apiAuth(req, "write");
  if (ctx instanceof NextResponse) return ctx;
  const ok = await deleteEntry({ ...ctx, ownOnly: ctx.role === "crew" }, params.id);
  return ok ? new NextResponse(null, { status: 204 }) : problem(404, "not_found", "No such entry, or it can no longer be removed.");
}
