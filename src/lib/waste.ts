import "server-only";
import { z } from "zod";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { db, schema, newId } from "./db";
import { CATEGORIES, DESTINATIONS, UNITS, ALL_REASONS, toKg } from "./domain";
import { dispatch } from "./webhooks";

export const EntryInput = z.object({
  outletId: z.string().min(1),
  category: z.enum(CATEGORIES),
  quantity: z.number().positive().max(100000),
  unit: z.enum(UNITS).default("kg"),
  tareKg: z.number().min(0).max(1000).optional(),
  reason: z.enum(ALL_REASONS as [string, ...string[]]).nullish(),
  destination: z.enum(DESTINATIONS).optional(),
  productId: z.string().nullish(),
  notes: z.string().max(500).nullish(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  clientId: z.string().max(80).optional(),
  /** JPEG/PNG/WebP data URL, already downscaled by the client. */
  photo: z.string().max(400_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/).optional()
});
export type EntryInputT = z.infer<typeof EntryInput>;

export class EntryError extends Error {
  constructor(public code: "outlet_not_found" | "forbidden_vessel" | "weight_not_positive" | "product_not_found") { super(code); }
}

export interface Actor {
  orgId: string;
  org: typeof schema.orgs.$inferSelect;
  userId?: string;
  name: string;
  /** when set, the actor may only write to this vessel */
  vesselScope?: string;
}

export async function createEntry(actor: Actor, input: EntryInputT, source: "web" | "api") {
  const d = await db();

  if (input.clientId) {
    const [dup] = await d.select().from(schema.wasteEntries)
      .where(and(eq(schema.wasteEntries.orgId, actor.orgId), eq(schema.wasteEntries.clientId, input.clientId))).limit(1);
    if (dup) return { entry: dup, created: false };
  }

  const [outlet] = await d.select().from(schema.outlets)
    .where(and(eq(schema.outlets.id, input.outletId), eq(schema.outlets.orgId, actor.orgId))).limit(1);
  if (!outlet) throw new EntryError("outlet_not_found");
  if (actor.vesselScope && outlet.vesselId !== actor.vesselScope) throw new EntryError("forbidden_vessel");

  const tareKg = input.tareKg ?? 0;
  const weightKg = +(toKg(input.quantity, input.unit) - tareKg).toFixed(3);
  if (!(weightKg > 0)) throw new EntryError("weight_not_positive");

  let costPerKg = actor.org.costPerKg;
  if (input.productId) {
    const [p] = await d.select().from(schema.products)
      .where(and(eq(schema.products.id, input.productId), eq(schema.products.orgId, actor.orgId))).limit(1);
    if (!p) throw new EntryError("product_not_found");
    if (p.costPerKg != null) costPerKg = p.costPerKg;
  }

  const occurredAt = input.occurredAt ? new Date(input.occurredAt) : new Date();
  // Link to the sailing that was under way: latest departure within the previous 24 h.
  const [voyage] = await d.select({ id: schema.voyages.id }).from(schema.voyages).where(and(
    eq(schema.voyages.vesselId, outlet.vesselId),
    lte(schema.voyages.departureAt, occurredAt),
    gte(schema.voyages.departureAt, new Date(occurredAt.getTime() - 86400_000))
  )).orderBy(desc(schema.voyages.departureAt)).limit(1);

  const entry: typeof schema.wasteEntries.$inferInsert = {
    id: newId(), orgId: actor.orgId, vesselId: outlet.vesselId, outletId: outlet.id,
    voyageId: voyage?.id ?? null, productId: input.productId ?? null,
    category: input.category, reason: input.reason ?? null,
    destination: input.destination ?? actor.org.defaultDestination,
    quantity: input.quantity, unit: input.unit, tareKg, weightKg,
    cost: +(weightKg * costPerKg).toFixed(2),
    co2eKg: +(weightKg * actor.org.emissionFactor).toFixed(3),
    notes: input.notes?.trim() || null, hasPhoto: !!input.photo,
    occurredAt, createdBy: actor.userId ?? null, createdByName: actor.name,
    source, clientId: input.clientId ?? null
  };
  const [saved] = await d.insert(schema.wasteEntries).values(entry).returning();

  if (input.photo) {
    const [head, data] = input.photo.split(",");
    await d.insert(schema.entryPhotos).values({ entryId: saved.id, orgId: actor.orgId, mime: head.slice(5, head.indexOf(";")), data });
  }
  await dispatch(actor.orgId, "waste.created", publicEntry(saved));
  return { entry: saved, created: true };
}

export async function deleteEntry(actor: Actor & { ownOnly?: boolean }, id: string) {
  const d = await db();
  const [row] = await d.select().from(schema.wasteEntries)
    .where(and(eq(schema.wasteEntries.id, id), eq(schema.wasteEntries.orgId, actor.orgId))).limit(1);
  if (!row) return false;
  if (actor.vesselScope && row.vesselId !== actor.vesselScope) return false;
  // Crew can undo their own registrations from the last 24 hours.
  if (actor.ownOnly && (row.createdBy !== actor.userId || row.createdAt.getTime() < Date.now() - 86400_000)) return false;
  await d.delete(schema.wasteEntries).where(eq(schema.wasteEntries.id, id));
  await dispatch(actor.orgId, "waste.deleted", { id });
  return true;
}

export function publicEntry(e: typeof schema.wasteEntries.$inferSelect) {
  return {
    id: e.id, vesselId: e.vesselId, outletId: e.outletId, voyageId: e.voyageId, productId: e.productId,
    category: e.category, reason: e.reason, destination: e.destination,
    quantity: e.quantity, unit: e.unit, tareKg: e.tareKg, weightKg: e.weightKg,
    cost: e.cost, co2eKg: e.co2eKg, notes: e.notes, hasPhoto: e.hasPhoto,
    occurredAt: e.occurredAt.toISOString(), createdAt: e.createdAt.toISOString(),
    createdBy: e.createdByName, source: e.source
  };
}
