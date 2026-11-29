import "server-only";
import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "./db";
import type { Session } from "./auth";

/** Active vessels the user may see, each with its active outlets. */
export async function vesselsWithOutlets(s: Session, opts: { includeInactive?: boolean } = {}) {
  const d = await db();
  const vessels = await d.select().from(schema.vessels).where(and(
    eq(schema.vessels.orgId, s.org.id),
    s.vesselScope ? eq(schema.vessels.id, s.vesselScope) : undefined,
    opts.includeInactive ? undefined : eq(schema.vessels.active, true)
  )).orderBy(asc(schema.vessels.name));
  if (!vessels.length) return [];
  const outlets = await d.select().from(schema.outlets).where(and(
    inArray(schema.outlets.vesselId, vessels.map(v => v.id)),
    opts.includeInactive ? undefined : eq(schema.outlets.active, true)
  )).orderBy(asc(schema.outlets.sort), asc(schema.outlets.name));
  return vessels.map(v => ({ ...v, outlets: outlets.filter(o => o.vesselId === v.id) }));
}

export async function recentEntries(s: Session, opts: { since: Date; mineOnly?: boolean; limit?: number }) {
  const d = await db();
  const w = schema.wasteEntries;
  return d.select({ entry: w, outlet: schema.outlets.name, product: schema.products.name })
    .from(w)
    .innerJoin(schema.outlets, eq(schema.outlets.id, w.outletId))
    .leftJoin(schema.products, eq(schema.products.id, w.productId))
    .where(and(
      eq(w.orgId, s.org.id), gte(w.occurredAt, opts.since),
      s.vesselScope ? eq(w.vesselId, s.vesselScope) : undefined,
      opts.mineOnly ? eq(w.createdBy, s.user.id) : undefined
    )).orderBy(desc(w.occurredAt)).limit(opts.limit ?? 20);
}

/** Start of today in the organisation's time zone. */
export function startOfToday(timeZone: string) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? 0);
  return new Date(now.getTime() - (get("hour") * 3600 + get("minute") * 60 + get("second")) * 1000 - now.getMilliseconds());
}
