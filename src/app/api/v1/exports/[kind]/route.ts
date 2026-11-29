import { NextResponse, type NextRequest } from "next/server";
import { and, asc, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { apiAuth, csvResponse, problem, rangeFromQuery } from "@/lib/api";
import { CATEGORY_FLW, FOOD_WASTE_KG_PER_M3, type Category } from "@/lib/domain";
import { CATEGORY_LABEL, DESTINATION_LABEL, REASON_LABEL, label } from "@/lib/i18n";
import { isoDay } from "@/lib/format";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = ["entries", "flw", "marpol", "finance"] as const;
const MARPOL_METHOD: Record<string, string> = {
  sea_discharge: "Discharged into the sea", incineration: "Incinerated on board"
};

export async function GET(req: NextRequest, { params }: { params: { kind: string } }) {
  const ctx = await apiAuth(req, "read");
  if (ctx instanceof NextResponse) return ctx;
  const kind = params.kind as (typeof KINDS)[number];
  if (!KINDS.includes(kind)) return problem(404, "unknown_export", `Use one of: ${KINDS.join(", ")}.`);
  const q = req.nextUrl.searchParams;
  const range = rangeFromQuery(q);
  if (!range) return problem(400, "bad_range", "from/to must be ISO dates with from before to.");
  const excel = q.get("excel") === "1";
  const vesselId = ctx.vesselScope ?? q.get("vesselId") ?? undefined;
  const w = schema.wasteEntries;
  const d = await db();
  const rows = await d.select({ e: w, vessel: schema.vessels.name, imo: schema.vessels.imo, outlet: schema.outlets.name, product: schema.products.name, voyage: schema.voyages.reference, from: schema.voyages.departurePort, to: schema.voyages.arrivalPort })
    .from(w)
    .innerJoin(schema.vessels, eq(schema.vessels.id, w.vesselId))
    .innerJoin(schema.outlets, eq(schema.outlets.id, w.outletId))
    .leftJoin(schema.products, eq(schema.products.id, w.productId))
    .leftJoin(schema.voyages, eq(schema.voyages.id, w.voyageId))
    .where(and(eq(w.orgId, ctx.orgId), gte(w.occurredAt, range.from), lt(w.occurredAt, range.to), vesselId ? eq(w.vesselId, vesselId) : undefined))
    .orderBy(asc(w.occurredAt)).limit(200_000);
  const tz = ctx.timezone;
  const clock = (dt: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, hour: "2-digit", minute: "2-digit" }).format(dt);
  const stamp = `${isoDay(range.from, tz)}_${isoDay(range.to, tz)}`;

  if (kind === "entries") {
    return csvResponse(`ferrywaste-entries-${stamp}.csv`, rows.map(r => ({
      date: isoDay(r.e.occurredAt, tz), time: clock(r.e.occurredAt), vessel: r.vessel, outlet: r.outlet, voyage: r.voyage,
      category: CATEGORY_LABEL[r.e.category as Category]?.en ?? r.e.category, reason: r.e.reason ? REASON_LABEL[r.e.reason]?.en : "",
      product: r.product, weight_kg: r.e.weightKg, cost: r.e.cost, currency: ctx.org.currency, co2e_kg: r.e.co2eKg,
      destination: label(DESTINATION_LABEL, r.e.destination, "en"), registered_by: r.e.createdByName, source: r.e.source, notes: r.e.notes, id: r.e.id
    })), ["date", "time", "vessel", "outlet", "voyage", "category", "reason", "product", "weight_kg", "cost", "currency", "co2e_kg", "destination", "registered_by", "source", "notes", "id"], excel);
  }

  if (kind === "flw") {
    // Food Loss & Waste Accounting and Reporting Standard: timeframe, material type, destination, boundary.
    return csvResponse(`ferrywaste-flw-${stamp}.csv`, rows.map(r => ({
      timeframe_date: isoDay(r.e.occurredAt, tz), boundary_organisation: ctx.org.name, boundary_vessel: r.vessel, boundary_outlet: r.outlet,
      material_type: CATEGORY_FLW[r.e.category as Category]?.material ?? "Food",
      lifecycle_stage: CATEGORY_FLW[r.e.category as Category]?.stage ?? r.e.category,
      edible: r.e.reason === "trim" ? "Inedible parts" : "Food",
      destination: label(DESTINATION_LABEL, r.e.destination, "en"),
      quantity_kg: r.e.weightKg, quantification_method: r.e.source === "api" ? "Direct weighing (connected scale / system)" : "Direct weighing (manual entry)"
    })), ["timeframe_date", "boundary_organisation", "boundary_vessel", "boundary_outlet", "material_type", "lifecycle_stage", "edible", "destination", "quantity_kg", "quantification_method"], excel);
  }

  if (kind === "marpol") {
    // One line per vessel, day and discharge method: supporting data for Garbage Record Book Part I, category B.
    const agg = new Map<string, { date: string; vessel: string; imo: string | null; voyage: string; method: string; kg: number }>();
    for (const r of rows) {
      if (r.e.category === "beverage") continue; // liquids are not category B garbage
      const date = isoDay(r.e.occurredAt, tz);
      const method = MARPOL_METHOD[r.e.destination] ?? "Discharged to reception facility";
      const key = `${r.e.vesselId}|${date}|${method}`;
      const row = agg.get(key) ?? { date, vessel: r.vessel, imo: r.imo, voyage: r.from && r.to ? `${r.from} - ${r.to}` : "", method, kg: 0 };
      row.kg += r.e.weightKg;
      agg.set(key, row);
    }
    return csvResponse(`ferrywaste-marpol-annex-v-${stamp}.csv`, [...agg.values()].map(r => ({
      date: r.date, vessel: r.vessel, imo_number: r.imo, route: r.voyage, garbage_category: "B (food wastes)", method: r.method,
      estimated_kg: +r.kg.toFixed(1), estimated_m3: +(r.kg / FOOD_WASTE_KG_PER_M3).toFixed(3),
      position_or_port: "", receipt_number: "", officer_signature: ""
    })), ["date", "vessel", "imo_number", "route", "garbage_category", "method", "estimated_kg", "estimated_m3", "position_or_port", "receipt_number", "officer_signature"], excel);
  }

  const agg = new Map<string, { vessel: string; outlet: string; category: string; entries: number; kg: number; cost: number; co2e: number }>();
  for (const r of rows) {
    const key = `${r.e.vesselId}|${r.e.outletId}|${r.e.category}`;
    const row = agg.get(key) ?? { vessel: r.vessel, outlet: r.outlet, category: CATEGORY_LABEL[r.e.category as Category]?.en ?? r.e.category, entries: 0, kg: 0, cost: 0, co2e: 0 };
    row.entries++; row.kg += r.e.weightKg; row.cost += r.e.cost; row.co2e += r.e.co2eKg;
    agg.set(key, row);
  }
  return csvResponse(`ferrywaste-finance-${stamp}.csv`, [...agg.values()].sort((a, b) => b.cost - a.cost).map(r => ({
    vessel: r.vessel, outlet: r.outlet, category: r.category, entries: r.entries,
    weight_kg: +r.kg.toFixed(1), cost: +r.cost.toFixed(2), currency: ctx.org.currency, co2e_kg: +r.co2e.toFixed(1)
  })), ["vessel", "outlet", "category", "entries", "weight_kg", "cost", "currency", "co2e_kg"], excel);
}
