import "server-only";
import { count } from "drizzle-orm";
import { db, schema, newId } from "./db";
import { hashSecret } from "./auth";
import { REASONS, type Category, type OutletType } from "./domain";
import { OUTLET_LABEL } from "./i18n";

export async function hasUsers() {
  const d = await db();
  const [r] = await d.select({ n: count() }).from(schema.users);
  return r.n > 0;
}

export async function getDemoOrg() {
  const d = await db();
  const rows = await d.select().from(schema.orgs).limit(1);
  return rows[0]?.isDemo ? rows[0] : null;
}

/** Removes every organisation and everything that belongs to it. */
export async function wipeAll() {
  const d = await db();
  await d.delete(schema.orgs); // cascades
}

export interface SetupInput {
  orgName: string; adminName: string; email: string; password: string;
  vesselName: string; routeFrom?: string; routeTo?: string; outletTypes: OutletType[];
}

export async function createOrganisation(i: SetupInput) {
  const d = await db();
  const orgId = newId(), vesselId = newId(), userId = newId();
  await d.insert(schema.orgs).values({ id: orgId, name: i.orgName });
  await d.insert(schema.vessels).values({ id: vesselId, orgId, name: i.vesselName, routeFrom: i.routeFrom || null, routeTo: i.routeTo || null });
  const types = i.outletTypes.length ? i.outletTypes : (["galley"] as OutletType[]);
  await d.insert(schema.outlets).values(types.map((type, sort) => ({ id: newId(), orgId, vesselId, name: OUTLET_LABEL[type].sv, type, sort })));
  await d.insert(schema.containers).values([
    { id: newId(), orgId, name: "GN 1/1 65 mm", tareKg: 1.3 },
    { id: newId(), orgId, name: "Hink 10 l", tareKg: 0.5 }
  ]);
  await d.insert(schema.users).values({
    id: userId, orgId, name: i.adminName, email: i.email.trim().toLowerCase(), role: "admin", passwordHash: await hashSecret(i.password)
  });
  return userId;
}

function prng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
}

const DEMO_VESSELS = [
  { name: "Stena Germanica", from: "Göteborg", to: "Kiel", pax: 1300 },
  { name: "Stena Danica", from: "Göteborg", to: "Frederikshavn", pax: 2274 },
  { name: "Stena Vision", from: "Karlskrona", to: "Gdynia", pax: 1700 }
];
const DEMO_OUTLETS: Array<[string, OutletType]> = [
  ["Byssan", "galley"], ["Taste Buffé", "buffet"], ["Metropolitan", "a_la_carte"],
  ["Barista Bar", "cafe"], ["C-View Bar", "bar"], ["Personalmässen", "crew_mess"]
];
const DEMO_PRODUCTS: Array<[string, number]> = [
  ["Potatis", 14], ["Lax", 189], ["Bröd", 38], ["Sallad", 46], ["Kyckling", 92], ["Ris & pasta", 22],
  ["Köttbullar", 98], ["Räkor", 210], ["Desserter", 120], ["Kaffe", 24], ["Fatöl", 32]
];
/** [share of entries, typical kg, outlet types] */
const MIX: Record<Category, [number, number, OutletType[]]> = {
  buffet: [0.30, 7.5, ["buffet"]],
  kitchen: [0.22, 6.0, ["galley"]],
  plate: [0.22, 6.5, ["buffet", "a_la_carte"]],
  beverage: [0.10, 3.0, ["bar", "cafe"]],
  storage: [0.09, 4.5, ["galley"]],
  crew: [0.07, 2.5, ["crew_mess"]]
};
const DEMO_DAYS = 75;

/** A realistic demo fleet with ten weeks of history and a visible downward trend. */
export async function seedDemo() {
  const d = await db();
  const rand = prng(20261129);
  const orgId = newId();
  await d.insert(schema.orgs).values({ id: orgId, name: "Demo Rederi", isDemo: true, defaultDestination: "biogas" });

  const vessels = DEMO_VESSELS.map(v => ({ id: newId(), orgId, name: v.name, routeFrom: v.from, routeTo: v.to, paxCapacity: v.pax }));
  await d.insert(schema.vessels).values(vessels);
  const outlets = vessels.flatMap(v => DEMO_OUTLETS.map(([name, type], sort) => ({ id: newId(), orgId, vesselId: v.id, name, type, sort })));
  await d.insert(schema.outlets).values(outlets);
  const products = DEMO_PRODUCTS.map(([name, costPerKg]) => ({ id: newId(), orgId, name, costPerKg }));
  await d.insert(schema.products).values(products);
  await d.insert(schema.containers).values([
    { id: newId(), orgId, name: "GN 1/1 65 mm", tareKg: 1.3 },
    { id: newId(), orgId, name: "Hink 10 l", tareKg: 0.5 },
    { id: newId(), orgId, name: "Sopsäck", tareKg: 0.1 }
  ]);

  const passwordHash = await hashSecret("demo1234");
  const pinHash = await hashSecret("1234");
  const adminId = newId();
  const crewNames = [["Erik", "Sara", "Johan", "Lina"], ["Maja", "Oskar", "Elin"], ["Nils", "Freja", "Adam"]];
  const users: Array<typeof schema.users.$inferInsert> = [
    { id: adminId, orgId, name: "Maria Lind", email: "admin@demo.example", role: "admin", passwordHash },
    { id: newId(), orgId, name: "Henrik Berg", email: "hallbarhet@demo.example", role: "viewer", passwordHash },
    ...vessels.map((v, i) => ({
      id: newId(), orgId, name: ["Anna Svensson", "Peter Holm", "Karin Öberg"][i],
      email: `servicechef${i + 1}@demo.example`, role: "manager", vesselId: v.id, passwordHash, pinHash
    })),
    ...vessels.flatMap((v, i) => crewNames[i].map(name => ({ id: newId(), orgId, name, role: "crew", vesselId: v.id, pinHash })))
  ];
  await d.insert(schema.users).values(users);

  const now = Date.now();
  const midnight = new Date(now); midnight.setUTCHours(0, 0, 0, 0);
  const voyages: Array<typeof schema.voyages.$inferInsert> = [];
  const entries: Array<typeof schema.wasteEntries.$inferInsert> = [];
  const cats = Object.keys(MIX) as Category[];

  vessels.forEach((vessel, vi) => {
    const spec = DEMO_VESSELS[vi];
    const crew = users.filter(u => u.vesselId === vessel.id);
    const vOutlets = outlets.filter(o => o.vesselId === vessel.id);
    // Each vessel improves at its own pace so the league table is interesting.
    const startLevel = [1.5, 1.25, 1.7][vi], endLevel = [0.78, 0.95, 1.2][vi];

    for (let back = DEMO_DAYS; back >= 0; back--) {
      const dayStart = midnight.getTime() - back * 86400_000;
      const weekday = new Date(dayStart).getUTCDay();
      const weekend = weekday === 5 || weekday === 6 || weekday === 0;
      const level = startLevel + (endLevel - startLevel) * (1 - back / DEMO_DAYS);

      for (const [n, hour] of [[1, 8], [2, 17.75]] as const) {
        const departureAt = new Date(dayStart + hour * 3600_000);
        if (departureAt.getTime() > now) continue;
        const pax = Math.round(spec.pax * (weekend ? 0.72 : 0.5) * (0.85 + rand() * 0.3));
        const covers = Math.round(pax * (0.5 + rand() * 0.15));
        // The two most recent sailings are left without guest counts to show the reminder.
        const reported = now - departureAt.getTime() > 20 * 3600_000 || vi !== 0;
        const voyageId = newId();
        voyages.push({
          id: voyageId, orgId, vesselId: vessel.id,
          reference: `${spec.name.split(" ")[1].slice(0, 3).toUpperCase()}-${new Date(dayStart).toISOString().slice(2, 10).replaceAll("-", "")}-${n}`,
          departurePort: n === 1 ? spec.from : spec.to, arrivalPort: n === 1 ? spec.to : spec.from,
          departureAt, arrivalAt: new Date(departureAt.getTime() + 7 * 3600_000),
          pax: reported ? pax : null, covers: reported ? covers : null,
          revenue: reported ? Math.round(covers * (145 + rand() * 60)) : null
        });

        const wasteKg = covers * 0.085 * level * (0.85 + rand() * 0.3);
        const count = 6 + Math.floor(rand() * 4);
        for (let k = 0; k < count; k++) {
          let pick = rand(), category: Category = "buffet";
          for (const c of cats) { if ((pick -= MIX[c][0]) <= 0) { category = c; break; } }
          const [, typical, types] = MIX[category];
          const outlet = vOutlets.filter(o => types.includes(o.type as OutletType));
          const occurredAt = new Date(departureAt.getTime() + (0.5 + rand() * 6.5) * 3600_000);
          if (occurredAt.getTime() > now) continue;
          const weightKg = +Math.max(0.2, (wasteKg / count) * (typical / 6) * (0.5 + rand())).toFixed(2);
          const product = category === "beverage"
            ? products[9 + Math.floor(rand() * 2)]
            : rand() < 0.55 ? products[Math.floor(rand() * 9)] : undefined;
          const reasons = REASONS[category];
          const who = crew[Math.floor(rand() * crew.length)];
          entries.push({
            id: newId(), orgId, vesselId: vessel.id, voyageId,
            outletId: outlet[Math.floor(rand() * outlet.length)].id,
            productId: product?.id ?? null, category,
            reason: rand() < 0.8 ? reasons[Math.floor(rand() * reasons.length)] : null,
            destination: rand() < 0.7 ? "biogas" : rand() < 0.6 ? "port_reception" : "incineration",
            quantity: weightKg, unit: category === "beverage" ? "l" : "kg", tareKg: 0, weightKg,
            cost: +(weightKg * (product?.costPerKg ?? 60)).toFixed(2), co2eKg: +(weightKg * 2.5).toFixed(3),
            occurredAt, createdAt: occurredAt, createdBy: who.id, createdByName: who.name, source: "web"
          });
        }
      }
    }
  });

  for (let i = 0; i < voyages.length; i += 400) await d.insert(schema.voyages).values(voyages.slice(i, i + 400));
  for (let i = 0; i < entries.length; i += 400) await d.insert(schema.wasteEntries).values(entries.slice(i, i + 400));
  return adminId;
}
