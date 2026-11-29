"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, ne } from "drizzle-orm";
import { db, schema, newId } from "@/lib/db";
import {
  requireSession, requireRole, loginWithPassword, loginWithPin, startSession, endSession,
  hashSecret, registerDevice, getDevice, sha256, randomToken,
  DEVICE_COOKIE, LOCALE_COOKIE, type Session
} from "@/lib/auth";
import { can, ROLES, OUTLET_TYPES, CATEGORIES, DESTINATIONS, WEBHOOK_EVENTS, type Role, type OutletType } from "@/lib/domain";
import { createOrganisation, hasUsers, seedDemo, wipeAll, getDemoOrg } from "@/lib/seed";
import { deleteEntry } from "@/lib/waste";
import { deliver, isSafeWebhookUrl, dispatch } from "@/lib/webhooks";
import { fromLocalInput } from "@/lib/format";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => str(fd, k) || null;
const numOrNull = (fd: FormData, k: string) => {
  const v = str(fd, k).replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
const intOrNull = (fd: FormData, k: string) => { const n = numOrNull(fd, k); return n == null ? null : Math.round(n); };

function done(path: string, params: Record<string, string> = { ok: "1" }): never {
  revalidatePath("/", "layout");
  const q = new URLSearchParams(params).toString();
  redirect(q ? `${path}?${q}` : path);
}
const fail = (path: string, error: string): never => redirect(`${path}?error=${error}`);
/** Only ever redirect back to a path inside the app. */
const safePath = (p: string, fallback: string) => (/^\/(?![\/\\])[\w\-\/#?=&]*$/.test(p) ? p : fallback);

/** Managers act on their own vessel only. */
function vesselAllowed(s: Session, vesselId: string | null) {
  return can.admin(s.user.role) || (!!vesselId && s.vesselScope === vesselId);
}
async function ownVessel(s: Session, vesselId: string) {
  const d = await db();
  const [v] = await d.select().from(schema.vessels).where(and(eq(schema.vessels.id, vesselId), eq(schema.vessels.orgId, s.org.id))).limit(1);
  return v && vesselAllowed(s, v.id) ? v : null;
}

// ───────────────────────── Sign in / out ─────────────────────────

export async function loginAction(fd: FormData) {
  const r = await loginWithPassword(str(fd, "email"), String(fd.get("password") ?? ""));
  if (!r.ok) fail("/login", r.reason);
  redirect("/");
}

export async function pinLoginAction(userId: string, pin: string) {
  if (!/^\d{4}$/.test(pin)) return { ok: false as const, reason: "invalid" as const };
  return loginWithPin(userId, pin);
}

export async function demoLoginAction(fd: FormData) {
  const org = await getDemoOrg();
  if (!org) fail("/login", "invalid");
  const d = await db();
  const [u] = await d.select().from(schema.users).where(and(eq(schema.users.id, str(fd, "userId")), eq(schema.users.orgId, org!.id))).limit(1);
  if (!u) fail("/login", "invalid");
  await startSession(u.id, "demo");
  redirect("/");
}

export async function logoutAction() {
  await endSession();
  redirect("/login");
}

export async function setLocaleAction(fd: FormData) {
  const locale = str(fd, "locale") === "en" ? "en" : "sv";
  cookies().set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  const token = cookies().get("fw_session")?.value;
  if (token) {
    const s = await requireSession();
    const d = await db();
    await d.update(schema.users).set({ locale }).where(eq(schema.users.id, s.user.id));
  }
  revalidatePath("/", "layout");
  redirect(safePath(str(fd, "back"), "/"));
}

// ───────────────────────── First-run setup ─────────────────────────

export async function setupAction(fd: FormData) {
  if (await hasUsers()) redirect("/login");
  const password = String(fd.get("password") ?? "");
  const email = str(fd, "email");
  if (!str(fd, "orgName") || !str(fd, "adminName") || !str(fd, "vesselName")) fail("/setup", "missing");
  if (!/^\S+@\S+\.\S+$/.test(email)) fail("/setup", "email");
  if (password.length < 8) fail("/setup", "password");
  const outletTypes = fd.getAll("outlets").map(String).filter((x): x is OutletType => (OUTLET_TYPES as readonly string[]).includes(x));
  const userId = await createOrganisation({
    orgName: str(fd, "orgName"), adminName: str(fd, "adminName"), email, password,
    vesselName: str(fd, "vesselName"), routeFrom: str(fd, "routeFrom"), routeTo: str(fd, "routeTo"), outletTypes
  });
  await startSession(userId, "password");
  redirect("/");
}

export async function setupDemoAction() {
  if (await hasUsers()) redirect("/login");
  const adminId = await seedDemo();
  await startSession(adminId, "demo");
  redirect("/");
}

/** Leaves the demo: removes all demo data and returns to the setup wizard. */
export async function wipeDemoAction() {
  const s = await requireRole(can.admin);
  if (!s.org.isDemo) fail("/settings", "forbidden");
  await wipeAll();
  cookies().delete("fw_session");
  cookies().delete(DEVICE_COOKIE);
  redirect("/setup");
}

// ───────────────────────── Entries ─────────────────────────

export async function deleteEntryAction(fd: FormData) {
  const s = await requireRole(can.write);
  await deleteEntry({
    orgId: s.org.id, org: s.org, userId: s.user.id, name: s.user.name,
    vesselScope: s.vesselScope, ownOnly: s.user.role === "crew"
  }, str(fd, "id"));
  done(safePath(str(fd, "back"), "/entries").split("?")[0], { ok: "deleted" });
}

export async function updateEntryAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const d = await db();
  const [e] = await d.select().from(schema.wasteEntries).where(and(eq(schema.wasteEntries.id, str(fd, "id")), eq(schema.wasteEntries.orgId, s.org.id))).limit(1);
  if (!e || !vesselAllowed(s, e.vesselId)) fail("/entries", "forbidden");
  const weightKg = numOrNull(fd, "weightKg");
  const category = str(fd, "category");
  const destination = str(fd, "destination");
  if (!weightKg || !(CATEGORIES as readonly string[]).includes(category) || !(DESTINATIONS as readonly string[]).includes(destination)) fail("/entries", "invalid");
  const ratio = weightKg! / e.weightKg;
  await d.update(schema.wasteEntries).set({
    weightKg: weightKg!, quantity: weightKg!, unit: "kg", tareKg: 0, category, destination,
    reason: category === e.category ? e.reason : null,
    cost: +(e.cost * ratio).toFixed(2), co2eKg: +(weightKg! * s.org.emissionFactor).toFixed(3),
    notes: opt(fd, "notes")
  }).where(eq(schema.wasteEntries.id, e.id));
  done("/entries");
}

// ───────────────────────── Voyages ─────────────────────────

export async function saveVoyageAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const vessel = await ownVessel(s, str(fd, "vesselId"));
  if (!vessel) fail("/voyages", "forbidden");
  const departureAt = fromLocalInput(str(fd, "departureAt"), s.org.timezone);
  if (isNaN(departureAt.getTime()) || !str(fd, "departurePort") || !str(fd, "arrivalPort")) fail("/voyages", "missing");
  const d = await db();
  const values = {
    reference: str(fd, "reference") || `${vessel!.name.split(" ").pop()!.slice(0, 3).toUpperCase()}-${str(fd, "departureAt").replace(/[-:T]/g, "").slice(2, 12)}`,
    departurePort: str(fd, "departurePort"), arrivalPort: str(fd, "arrivalPort"), departureAt,
    pax: intOrNull(fd, "pax"), covers: intOrNull(fd, "covers"), revenue: numOrNull(fd, "revenue")
  };
  const id = str(fd, "id");
  try {
    if (id) await d.update(schema.voyages).set(values).where(and(eq(schema.voyages.id, id), eq(schema.voyages.vesselId, vessel!.id)));
    else await d.insert(schema.voyages).values({ id: newId(), orgId: s.org.id, vesselId: vessel!.id, ...values });
  } catch { fail("/voyages", "duplicate"); }
  await dispatch(s.org.id, "voyage.updated", { vesselId: vessel!.id, ...values, departureAt: departureAt.toISOString() });
  done("/voyages");
}

/** The one number managers enter after each sailing. */
export async function setCoversAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const d = await db();
  const [v] = await d.select().from(schema.voyages).where(and(eq(schema.voyages.id, str(fd, "id")), eq(schema.voyages.orgId, s.org.id))).limit(1);
  if (!v || !vesselAllowed(s, v.vesselId)) fail("/voyages", "forbidden");
  const covers = intOrNull(fd, "covers");
  await d.update(schema.voyages).set({ covers }).where(eq(schema.voyages.id, v.id));
  await dispatch(s.org.id, "voyage.updated", { id: v.id, reference: v.reference, covers });
  done("/voyages");
}

export async function deleteVoyageAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const d = await db();
  const [v] = await d.select().from(schema.voyages).where(and(eq(schema.voyages.id, str(fd, "id")), eq(schema.voyages.orgId, s.org.id))).limit(1);
  if (!v || !vesselAllowed(s, v.vesselId)) fail("/voyages", "forbidden");
  await d.delete(schema.voyages).where(eq(schema.voyages.id, v.id));
  done("/voyages", { ok: "deleted" });
}

// ───────────────────────── Fleet: vessels & outlets ─────────────────────────

export async function saveVesselAction(fd: FormData) {
  const s = await requireRole(can.admin);
  if (!str(fd, "name")) fail("/fleet", "missing");
  const d = await db();
  const values = {
    name: str(fd, "name"), imo: opt(fd, "imo"), routeFrom: opt(fd, "routeFrom"), routeTo: opt(fd, "routeTo"),
    paxCapacity: intOrNull(fd, "paxCapacity"), active: fd.get("active") !== "off"
  };
  const id = str(fd, "id");
  if (id) await d.update(schema.vessels).set(values).where(and(eq(schema.vessels.id, id), eq(schema.vessels.orgId, s.org.id)));
  else {
    const vesselId = newId();
    await d.insert(schema.vessels).values({ id: vesselId, orgId: s.org.id, ...values });
    await d.insert(schema.outlets).values({ id: newId(), orgId: s.org.id, vesselId, name: "Byssan", type: "galley" });
  }
  done("/fleet");
}

export async function saveOutletAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const vessel = await ownVessel(s, str(fd, "vesselId"));
  const type = str(fd, "type");
  if (!vessel) fail("/fleet", "forbidden");
  if (!str(fd, "name") || !(OUTLET_TYPES as readonly string[]).includes(type)) fail("/fleet", "missing");
  const d = await db();
  const id = str(fd, "id");
  const values = { name: str(fd, "name"), type, active: fd.get("active") !== "off" };
  if (id) await d.update(schema.outlets).set(values).where(and(eq(schema.outlets.id, id), eq(schema.outlets.vesselId, vessel!.id)));
  else await d.insert(schema.outlets).values({ id: newId(), orgId: s.org.id, vesselId: vessel!.id, sort: 99, ...values });
  done("/fleet");
}

// ───────────────────────── People ─────────────────────────

export async function saveUserAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const d = await db();
  const id = str(fd, "id");
  const isAdmin = can.admin(s.user.role);
  const role = (isAdmin ? str(fd, "role") : "crew") as Role;
  const vesselId = isAdmin ? opt(fd, "vesselId") : s.vesselScope ?? null;
  const email = opt(fd, "email")?.toLowerCase() ?? null;
  const password = String(fd.get("password") ?? "");
  const pin = str(fd, "pin");
  if (!str(fd, "name") || !ROLES.includes(role)) fail("/people", "missing");
  if (email && !/^\S+@\S+\.\S+$/.test(email)) fail("/people", "email");
  if (password && password.length < 8) fail("/people", "password");
  if (pin && !/^\d{4}$/.test(pin)) fail("/people", "pin");
  if ((role === "manager" || role === "crew") && !vesselId) fail("/people", "vessel");
  if (vesselId && !(await ownVessel(s, vesselId))) fail("/people", "forbidden");

  let existing: typeof schema.users.$inferSelect | undefined;
  if (id) {
    [existing] = await d.select().from(schema.users).where(and(eq(schema.users.id, id), eq(schema.users.orgId, s.org.id))).limit(1);
    if (!existing) fail("/people", "forbidden");
    if (!isAdmin && (existing!.role !== "crew" || existing!.vesselId !== s.vesselScope)) fail("/people", "forbidden");
  }
  const hasPassword = !!password || !!existing?.passwordHash;
  const hasPin = !!pin || !!existing?.pinHash;
  if (!((email && hasPassword) || hasPin)) fail("/people", "credentials");
  if (email) {
    const [clash] = await d.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.email, email), ne(schema.users.id, id || "-"))).limit(1);
    if (clash) fail("/people", "duplicate");
  }
  const active = fd.get("active") !== "off";
  // An organisation must always keep at least one active administrator.
  if (existing?.role === "admin" && (role !== "admin" || !active)) {
    const admins = await d.select({ id: schema.users.id }).from(schema.users)
      .where(and(eq(schema.users.orgId, s.org.id), eq(schema.users.role, "admin"), eq(schema.users.active, true)));
    if (admins.length <= 1) fail("/people", "last_admin");
  }
  const values = {
    name: str(fd, "name"), email, role, vesselId: role === "admin" || role === "viewer" ? null : vesselId, active,
    ...(password ? { passwordHash: await hashSecret(password) } : {}),
    ...(pin ? { pinHash: await hashSecret(pin) } : {})
  };
  if (id) {
    await d.update(schema.users).set(values).where(eq(schema.users.id, id));
    if (!active) await d.delete(schema.sessions).where(eq(schema.sessions.userId, id));
  } else await d.insert(schema.users).values({ id: newId(), orgId: s.org.id, locale: s.locale, ...values });
  done("/people");
}

export async function saveProfileAction(fd: FormData) {
  const s = await requireSession();
  const password = String(fd.get("password") ?? "");
  const pin = str(fd, "pin");
  if (!str(fd, "name")) fail("/settings", "missing");
  if (password && password.length < 8) fail("/settings", "password");
  if (pin && !/^\d{4}$/.test(pin)) fail("/settings", "pin");
  const d = await db();
  await d.update(schema.users).set({
    name: str(fd, "name"),
    ...(password ? { passwordHash: await hashSecret(password) } : {}),
    ...(pin ? { pinHash: await hashSecret(pin) } : {})
  }).where(eq(schema.users.id, s.user.id));
  done("/settings");
}

// ───────────────────────── Products & containers ─────────────────────────

export async function saveProductAction(fd: FormData) {
  const s = await requireRole(can.admin);
  if (!str(fd, "name")) fail("/products", "missing");
  const d = await db();
  const id = str(fd, "id");
  const values = { name: str(fd, "name"), costPerKg: numOrNull(fd, "costPerKg"), active: fd.get("active") !== "off" };
  if (id) await d.update(schema.products).set(values).where(and(eq(schema.products.id, id), eq(schema.products.orgId, s.org.id)));
  else await d.insert(schema.products).values({ id: newId(), orgId: s.org.id, ...values });
  done("/products");
}

export async function saveContainerAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const tareKg = numOrNull(fd, "tareKg");
  if (!str(fd, "name") || tareKg == null) fail("/products", "missing");
  const d = await db();
  const id = str(fd, "id");
  if (id) await d.update(schema.containers).set({ name: str(fd, "name"), tareKg: tareKg! }).where(and(eq(schema.containers.id, id), eq(schema.containers.orgId, s.org.id)));
  else await d.insert(schema.containers).values({ id: newId(), orgId: s.org.id, name: str(fd, "name"), tareKg: tareKg! });
  done("/products");
}

export async function deleteContainerAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const d = await db();
  await d.delete(schema.containers).where(and(eq(schema.containers.id, str(fd, "id")), eq(schema.containers.orgId, s.org.id)));
  done("/products", { ok: "deleted" });
}

// ───────────────────────── Organisation ─────────────────────────

export async function saveOrgAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const currency = str(fd, "currency").toUpperCase();
  const timezone = str(fd, "timezone");
  const destination = str(fd, "defaultDestination");
  try { new Intl.NumberFormat("en", { style: "currency", currency }); new Intl.DateTimeFormat("en", { timeZone: timezone }); }
  catch { fail("/settings", "invalid"); }
  if (!str(fd, "name") || !(DESTINATIONS as readonly string[]).includes(destination)) fail("/settings", "missing");
  const d = await db();
  await d.update(schema.orgs).set({
    name: str(fd, "name"), currency, timezone, defaultDestination: destination,
    emissionFactor: numOrNull(fd, "emissionFactor") ?? s.org.emissionFactor,
    costPerKg: numOrNull(fd, "costPerKg") ?? s.org.costPerKg,
    baselineG: numOrNull(fd, "baselineG") || s.org.baselineG,
    targetG: numOrNull(fd, "targetG") || s.org.targetG
  }).where(eq(schema.orgs.id, s.org.id));
  done("/settings");
}

// ───────────────────────── Stations (shared tablets) ─────────────────────────

export async function registerStationAction(fd: FormData) {
  const s = await requireRole(can.manage);
  const vessel = await ownVessel(s, str(fd, "vesselId"));
  if (!vessel) fail("/settings", "forbidden");
  await registerDevice(s.org.id, vessel!.id, str(fd, "label") || vessel!.name);
  done("/settings");
}

export async function removeStationAction() {
  await requireRole(can.manage);
  const device = await getDevice();
  if (device) {
    const d = await db();
    await d.delete(schema.devices).where(eq(schema.devices.id, device.id));
  }
  cookies().delete(DEVICE_COOKIE);
  done("/settings");
}

// ───────────────────────── Integrations ─────────────────────────

export type KeyState = { key?: string; error?: string };

export async function createApiKeyAction(_prev: KeyState, fd: FormData): Promise<KeyState> {
  const s = await requireRole(can.admin);
  const label = str(fd, "label");
  if (!label) return { error: "missing" };
  const key = `fw_${randomToken(24)}`;
  const d = await db();
  await d.insert(schema.apiKeys).values({
    id: newId(), orgId: s.org.id, label, keyHash: sha256(key), prefix: key.slice(0, 9), canWrite: fd.get("canWrite") === "on"
  });
  revalidatePath("/integrations");
  return { key };
}

export async function revokeApiKeyAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const d = await db();
  await d.update(schema.apiKeys).set({ revokedAt: new Date() }).where(and(eq(schema.apiKeys.id, str(fd, "id")), eq(schema.apiKeys.orgId, s.org.id)));
  done("/integrations");
}

export async function createWebhookAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const url = str(fd, "url");
  const events = fd.getAll("events").map(String).filter(e => (WEBHOOK_EVENTS as readonly string[]).includes(e));
  if (!isSafeWebhookUrl(url)) fail("/integrations", "url");
  if (!events.length) fail("/integrations", "missing");
  const d = await db();
  await d.insert(schema.webhooks).values({ id: newId(), orgId: s.org.id, url, events: events.join(","), secret: `whsec_${randomToken(24)}` });
  done("/integrations");
}

export async function deleteWebhookAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const d = await db();
  await d.delete(schema.webhooks).where(and(eq(schema.webhooks.id, str(fd, "id")), eq(schema.webhooks.orgId, s.org.id)));
  done("/integrations", { ok: "deleted" });
}

export async function testWebhookAction(fd: FormData) {
  const s = await requireRole(can.admin);
  const d = await db();
  const [hook] = await d.select().from(schema.webhooks).where(and(eq(schema.webhooks.id, str(fd, "id")), eq(schema.webhooks.orgId, s.org.id))).limit(1);
  if (!hook) fail("/integrations", "forbidden");
  const status = await deliver(hook, "ping", s.org.id, { message: "Test from FerryWaste" });
  done("/integrations", status >= 200 && status < 300 ? { ok: "delivered" } : { error: "delivery" });
}
