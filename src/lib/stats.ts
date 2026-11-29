import "server-only";
import { and, eq, gte, lt, sql, desc, isNull } from "drizzle-orm";
import { db, schema } from "./db";
import { BENCHMARK_G_PER_COVER, DIVERTED, UNAVOIDABLE_REASONS } from "./domain";

const w = schema.wasteEntries;
const v = schema.voyages;

export interface Range { orgId: string; vesselId?: string; from: Date; to: Date; tz: string }

const sum = (col: typeof w.weightKg | typeof w.cost | typeof w.co2eKg) => sql<number>`coalesce(sum(${col}), 0)::float8`.mapWith(Number);
const count = sql<number>`count(*)::int`.mapWith(Number);

function wasteWhere(r: Range) {
  return and(eq(w.orgId, r.orgId), gte(w.occurredAt, r.from), lt(w.occurredAt, r.to), r.vesselId ? eq(w.vesselId, r.vesselId) : undefined);
}
function voyageWhere(r: Range) {
  return and(eq(v.orgId, r.orgId), gte(v.departureAt, r.from), lt(v.departureAt, r.to), r.vesselId ? eq(v.vesselId, r.vesselId) : undefined);
}

export async function totals(r: Range) {
  const d = await db();
  const [[t], [g]] = await Promise.all([
    d.select({ kg: sum(w.weightKg), cost: sum(w.cost), co2e: sum(w.co2eKg), entries: count }).from(w).where(wasteWhere(r)),
    d.select({
      covers: sql<number>`coalesce(sum(${v.covers}), 0)::int`.mapWith(Number),
      pax: sql<number>`coalesce(sum(${v.pax}), 0)::int`.mapWith(Number),
      revenue: sql<number>`coalesce(sum(${v.revenue}), 0)::float8`.mapWith(Number),
      voyages: count,
      missing: sql<number>`count(*) filter (where ${v.covers} is null)::int`.mapWith(Number)
    }).from(v).where(voyageWhere(r))
  ]);
  return {
    ...t, ...g,
    /** grams of waste per guest served; null until guest counts are reported */
    gPerCover: g.covers > 0 ? (t.kg * 1000) / g.covers : null,
    costPerCover: g.covers > 0 ? t.cost / g.covers : null
  };
}
export type Totals = Awaited<ReturnType<typeof totals>>;

/** Current period next to the equally long period before it. */
export async function comparison(r: Range) {
  const span = r.to.getTime() - r.from.getTime();
  const [now, before] = await Promise.all([
    totals(r),
    totals({ ...r, from: new Date(r.from.getTime() - span), to: r.from })
  ]);
  return { now, before };
}

/** One row per calendar day (org time zone), zero-filled. */
export async function daily(r: Range) {
  const d = await db();
  const wDay = sql<string>`to_char(${w.occurredAt} AT TIME ZONE ${r.tz}, 'YYYY-MM-DD')`;
  const vDay = sql<string>`to_char(${v.departureAt} AT TIME ZONE ${r.tz}, 'YYYY-MM-DD')`;
  const [waste, guests] = await Promise.all([
    d.select({ day: wDay, kg: sum(w.weightKg) }).from(w).where(wasteWhere(r)).groupBy(sql`1`),
    d.select({ day: vDay, covers: sql<number>`coalesce(sum(${v.covers}), 0)::int`.mapWith(Number) }).from(v).where(voyageWhere(r)).groupBy(sql`1`)
  ]);
  const kgBy = new Map(waste.map(x => [x.day, x.kg]));
  const coversBy = new Map(guests.map(x => [x.day, x.covers]));
  const fmt = new Intl.DateTimeFormat("sv-SE", { timeZone: r.tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const out: Array<{ day: string; kg: number; covers: number; g: number | null }> = [];
  const seen = new Set<string>();
  for (let t = r.from.getTime(); t < r.to.getTime(); t += 86400_000 / 2) {
    const day = fmt.format(new Date(t));
    if (seen.has(day)) continue;
    seen.add(day);
    const kg = kgBy.get(day) ?? 0;
    const covers = coversBy.get(day) ?? 0;
    out.push({ day, kg, covers, g: covers > 0 ? (kg * 1000) / covers : null });
  }
  return out;
}

type Dim = "category" | "reason" | "destination" | "outletId" | "productId" | "vesselId";

export async function breakdown(r: Range, dim: Dim) {
  const d = await db();
  const col = w[dim];
  const rows = await d.select({ key: col, kg: sum(w.weightKg), cost: sum(w.cost), entries: count })
    .from(w).where(wasteWhere(r)).groupBy(col).orderBy(desc(sum(w.weightKg)));
  return rows.map(x => ({ ...x, key: x.key as string | null }));
}

export async function byWeekday(r: Range) {
  const d = await db();
  const dow = sql<number>`extract(isodow from ${w.occurredAt} AT TIME ZONE ${r.tz})::int`.mapWith(Number);
  const rows = await d.select({ dow, kg: sum(w.weightKg) }).from(w).where(wasteWhere(r)).groupBy(sql`1`);
  return [1, 2, 3, 4, 5, 6, 7].map(n => ({ dow: n, kg: rows.find(x => x.dow === n)?.kg ?? 0 }));
}

/** Per-vessel league table for fleet views. */
export async function byVessel(r: Range) {
  const d = await db();
  const [waste, guests, vessels] = await Promise.all([
    breakdown(r, "vesselId"),
    d.select({ key: v.vesselId, covers: sql<number>`coalesce(sum(${v.covers}), 0)::int`.mapWith(Number) }).from(v).where(voyageWhere(r)).groupBy(v.vesselId),
    d.select().from(schema.vessels).where(and(eq(schema.vessels.orgId, r.orgId), eq(schema.vessels.active, true)))
  ]);
  return vessels.filter(x => !r.vesselId || x.id === r.vesselId).map(x => {
    const kg = waste.find(y => y.key === x.id)?.kg ?? 0;
    const cost = waste.find(y => y.key === x.id)?.cost ?? 0;
    const covers = guests.find(y => y.key === x.id)?.covers ?? 0;
    return { id: x.id, name: x.name, kg, cost, covers, gPerCover: covers > 0 ? (kg * 1000) / covers : null };
  }).sort((a, b) => (a.gPerCover ?? 1e9) - (b.gPerCover ?? 1e9));
}

/** Share diverted from disposal, and share that was avoidable. */
export async function sustainability(r: Range) {
  const [dest, reasons, t] = await Promise.all([breakdown(r, "destination"), breakdown(r, "reason"), totals(r)]);
  const diverted = dest.filter(x => DIVERTED.includes(x.key as never)).reduce((s, x) => s + x.kg, 0);
  const unavoidable = reasons.filter(x => UNAVOIDABLE_REASONS.includes(x.key ?? "")).reduce((s, x) => s + x.kg, 0);
  return {
    totals: t, destinations: dest,
    diversionRate: t.kg > 0 ? diverted / t.kg : null,
    avoidableShare: t.kg > 0 ? (t.kg - unavoidable) / t.kg : null
  };
}

export async function voyagesMissingCovers(orgId: string, vesselId: string | undefined, since: Date) {
  const d = await db();
  const [row] = await d.select({ n: count }).from(v).where(and(
    eq(v.orgId, orgId), isNull(v.covers), gte(v.departureAt, since), lt(v.departureAt, new Date()),
    vesselId ? eq(v.vesselId, vesselId) : undefined));
  return row.n;
}

export function pctChange(now: number | null, before: number | null) {
  if (now == null || before == null || before === 0) return null;
  return (now - before) / before;
}

export { BENCHMARK_G_PER_COVER };
