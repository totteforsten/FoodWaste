import { pgTable, text, boolean, integer, doublePrecision, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const orgs = pgTable("orgs", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  currency: text("currency").notNull().default("SEK"),
  timezone: text("timezone").notNull().default("Europe/Stockholm"),
  emissionFactor: doublePrecision("emission_factor").notNull().default(2.5),
  costPerKg: doublePrecision("cost_per_kg").notNull().default(60),
  baselineG: doublePrecision("baseline_g").notNull().default(115),
  targetG: doublePrecision("target_g").notNull().default(60),
  defaultDestination: text("default_destination").notNull().default("port_reception"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow()
});

export const vessels = pgTable("vessels", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  imo: text("imo"),
  routeFrom: text("route_from"),
  routeTo: text("route_to"),
  paxCapacity: integer("pax_capacity"),
  active: boolean("active").notNull().default(true)
});

export const outlets = pgTable("outlets", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  vesselId: text("vessel_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  sort: integer("sort").notNull().default(0),
  active: boolean("active").notNull().default(true)
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  email: text("email"),
  role: text("role").notNull(),
  vesselId: text("vessel_id"),
  passwordHash: text("password_hash"),
  pinHash: text("pin_hash"),
  locale: text("locale").notNull().default("sv"),
  active: boolean("active").notNull().default(true),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: ts("locked_until"),
  createdAt: ts("created_at").notNull().defaultNow()
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  via: text("via").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow()
});

export const devices = pgTable("devices", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  vesselId: text("vessel_id").notNull(),
  label: text("label").notNull(),
  createdAt: ts("created_at").notNull().defaultNow()
});

export const voyages = pgTable("voyages", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  vesselId: text("vessel_id").notNull(),
  reference: text("reference").notNull(),
  departurePort: text("departure_port").notNull(),
  arrivalPort: text("arrival_port").notNull(),
  departureAt: ts("departure_at").notNull(),
  arrivalAt: ts("arrival_at"),
  pax: integer("pax"),
  covers: integer("covers"),
  revenue: doublePrecision("revenue")
}, t => ({
  ref: uniqueIndex("voyages_vessel_ref").on(t.vesselId, t.reference),
  dep: index("voyages_org_dep").on(t.orgId, t.departureAt)
}));

export const products = pgTable("products", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  costPerKg: doublePrecision("cost_per_kg"),
  active: boolean("active").notNull().default(true)
});

export const containers = pgTable("containers", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  tareKg: doublePrecision("tare_kg").notNull()
});

export const wasteEntries = pgTable("waste_entries", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  vesselId: text("vessel_id").notNull(),
  outletId: text("outlet_id").notNull(),
  voyageId: text("voyage_id"),
  productId: text("product_id"),
  category: text("category").notNull(),
  reason: text("reason"),
  destination: text("destination").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(),
  tareKg: doublePrecision("tare_kg").notNull().default(0),
  weightKg: doublePrecision("weight_kg").notNull(),
  cost: doublePrecision("cost").notNull().default(0),
  co2eKg: doublePrecision("co2e_kg").notNull().default(0),
  notes: text("notes"),
  hasPhoto: boolean("has_photo").notNull().default(false),
  occurredAt: ts("occurred_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  createdBy: text("created_by"),
  createdByName: text("created_by_name"),
  source: text("source").notNull().default("web"),
  clientId: text("client_id")
}, t => ({
  orgTime: index("waste_org_time").on(t.orgId, t.occurredAt),
  vesselTime: index("waste_vessel_time").on(t.vesselId, t.occurredAt),
  client: uniqueIndex("waste_client_id").on(t.orgId, t.clientId)
}));

export const entryPhotos = pgTable("entry_photos", {
  entryId: text("entry_id").primaryKey(),
  orgId: text("org_id").notNull(),
  mime: text("mime").notNull(),
  data: text("data").notNull()
});

export const apiKeys = pgTable("api_keys", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  label: text("label").notNull(),
  keyHash: text("key_hash").notNull(),
  prefix: text("prefix").notNull(),
  canWrite: boolean("can_write").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at")
});

export const webhooks = pgTable("webhooks", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  url: text("url").notNull(),
  events: text("events").notNull(),
  secret: text("secret").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastStatus: integer("last_status"),
  lastDeliveryAt: ts("last_delivery_at")
});
