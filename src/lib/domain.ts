/** Domain vocabulary shared by UI, API and exports. */

export const ROLES = ["admin", "manager", "crew", "viewer"] as const;
export type Role = (typeof ROLES)[number];

/** User-facing waste categories. Kept few on purpose: one tap in the galley. */
export const CATEGORIES = ["kitchen", "storage", "buffet", "plate", "crew", "beverage"] as const;
export type Category = (typeof CATEGORIES)[number];

/** FLW Protocol / WRAP mapping used in exports. */
export const CATEGORY_FLW: Record<Category, { stage: string; material: string }> = {
  kitchen: { stage: "Pre-consumer: preparation", material: "Food" },
  storage: { stage: "Pre-consumer: storage / spoilage", material: "Food" },
  buffet: { stage: "Pre-consumer: overproduction / service", material: "Food" },
  plate: { stage: "Post-consumer: plate waste", material: "Food" },
  crew: { stage: "Staff catering", material: "Food" },
  beverage: { stage: "Service: beverage", material: "Beverage" }
};

export const REASONS: Record<Category, readonly string[]> = {
  kitchen: ["trim", "prep_error", "over_prep"],
  storage: ["expired", "spoiled", "temperature", "damaged"],
  buffet: ["end_of_service", "overproduction", "display"],
  plate: ["portion", "disliked", "sides"],
  crew: ["leftovers", "overproduction"],
  beverage: ["spill", "line_purge", "expired", "wrong_order"]
};
/** Reasons that count as unavoidable (inedible parts) in the avoidable/unavoidable split. */
export const UNAVOIDABLE_REASONS = ["trim"];
export const ALL_REASONS = [...new Set(Object.values(REASONS).flat())];

export const DESTINATIONS = [
  "port_reception", "biogas", "compost", "animal_feed", "donation", "incineration", "landfill", "sea_discharge"
] as const;
export type Destination = (typeof DESTINATIONS)[number];
/** Destinations that count as diverted from disposal. */
export const DIVERTED: Destination[] = ["biogas", "compost", "animal_feed", "donation"];

export const OUTLET_TYPES = ["buffet", "a_la_carte", "quick_service", "cafe", "bar", "crew_mess", "galley", "shop"] as const;
export type OutletType = (typeof OUTLET_TYPES)[number];

/** Which outlet type a category most naturally belongs to (used for smart defaults). */
export const CATEGORY_OUTLET_HINT: Partial<Record<Category, OutletType[]>> = {
  kitchen: ["galley"],
  storage: ["galley"],
  buffet: ["buffet"],
  plate: ["buffet", "a_la_carte"],
  crew: ["crew_mess"],
  beverage: ["bar", "cafe"]
};

export const UNITS = ["kg", "g", "l", "ml"] as const;
export type Unit = (typeof UNITS)[number];

/** Normalise to kilograms. Beverages are approximated at 1 l = 1 kg. */
export function toKg(quantity: number, unit: Unit): number {
  return unit === "g" || unit === "ml" ? quantity / 1000 : quantity;
}

/** Hospitality & food service average, International Food Waste Coalition 2021. */
export const BENCHMARK_G_PER_COVER = 115;
/** Bulk density used to convert food waste kg to m3 for the Garbage Record Book. */
export const FOOD_WASTE_KG_PER_M3 = 600;

export const WEBHOOK_EVENTS = ["waste.created", "waste.deleted", "voyage.updated", "summary.daily"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const can = {
  seeFleet: (r: Role) => r === "admin" || r === "viewer",
  write: (r: Role) => r !== "viewer",
  manage: (r: Role) => r === "admin" || r === "manager",
  admin: (r: Role) => r === "admin",
  analyze: (r: Role) => r !== "crew"
};
