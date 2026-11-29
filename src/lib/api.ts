import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "./db";
import { getSession, sha256 } from "./auth";
import { can, type Role } from "./domain";
import type { Actor } from "./waste";

export interface ApiContext extends Actor {
  via: "key" | "session";
  role: Role;
  timezone: string;
}

export const problem = (status: number, code: string, message: string, details?: unknown) =>
  NextResponse.json({ error: { code, message, ...(details ? { details } : {}) } }, { status });

/**
 * Authenticates an API request with an API key (X-API-Key or Bearer) or the
 * signed-in user's session cookie. Returns a NextResponse on failure.
 */
export async function apiAuth(req: NextRequest, need: "read" | "write"): Promise<ApiContext | NextResponse> {
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const key = req.headers.get("x-api-key") ?? bearer;
  const d = await db();

  if (key) {
    const [row] = await d.select({ key: schema.apiKeys, org: schema.orgs }).from(schema.apiKeys)
      .innerJoin(schema.orgs, eq(schema.orgs.id, schema.apiKeys.orgId))
      .where(and(eq(schema.apiKeys.keyHash, sha256(key)), isNull(schema.apiKeys.revokedAt))).limit(1);
    if (!row) return problem(401, "invalid_key", "The API key is unknown or has been revoked.");
    if (need === "write" && !row.key.canWrite) return problem(403, "read_only_key", "This API key is read-only.");
    await d.update(schema.apiKeys).set({ lastUsedAt: new Date() }).where(eq(schema.apiKeys.id, row.key.id));
    return { via: "key", role: "admin", orgId: row.org.id, org: row.org, name: `API: ${row.key.label}`, timezone: row.org.timezone };
  }

  const s = await getSession();
  if (!s) return problem(401, "unauthenticated", "Send an API key in the X-API-Key header.");
  if (need === "write") {
    if (!can.write(s.user.role)) return problem(403, "forbidden", "Your role cannot change data.");
    // Cookie-authenticated writes must come from our own pages.
    const origin = req.headers.get("origin");
    if (!origin || new URL(origin).host !== (req.headers.get("x-forwarded-host") ?? req.headers.get("host"))) {
      return problem(403, "bad_origin", "Cross-site requests are not allowed.");
    }
  }
  return {
    via: "session", role: s.user.role, orgId: s.org.id, org: s.org, userId: s.user.id, name: s.user.name,
    vesselScope: s.vesselScope, timezone: s.org.timezone
  };
}

/** from/to/days query parameters → a time range (default: last 30 days). */
export function rangeFromQuery(q: URLSearchParams) {
  const to = q.get("to") ? new Date(q.get("to")!) : new Date();
  const days = Math.min(Math.max(Number(q.get("days") ?? 30) || 30, 1), 730);
  const from = q.get("from") ? new Date(q.get("from")!) : new Date(to.getTime() - days * 86400_000);
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || from >= to) return null;
  return { from, to };
}

type Cell = string | number | null | undefined;

/** CSV. With excel=true: semicolons, decimal commas and a BOM, as Swedish Excel expects. */
export function csvResponse(filename: string, rows: Array<Record<string, Cell>>, headers: string[], excel: boolean) {
  const sep = excel ? ";" : ",";
  const cell = (v: Cell) => {
    if (v == null) return "";
    let s = typeof v === "number" && excel ? String(v).replace(".", ",") : String(v);
    if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = `'${s}`; // no formula injection
    return (s.includes(sep) || /["\n\r]/.test(s)) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = [headers.join(sep), ...rows.map(r => headers.map(h => cell(r[h])).join(sep))].join("\r\n");
  return new NextResponse((excel ? "﻿" : "") + body, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "no-store" }
  });
}
